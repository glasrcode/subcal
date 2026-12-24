"""SQLite storage, recurrence and catalog shared by the web UI API, the AI REST API and the MCP server."""
import calendar, json, os, pathlib, re, secrets, sqlite3, threading, time, uuid
from datetime import date, timedelta
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parent
DATA_DIR = pathlib.Path(os.environ.get("SUBCAL_DATA", ROOT.parent / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "subcal.db"
CATALOG = json.loads((ROOT / "catalog.json").read_text())
CYCLES = ("monthly", "yearly", "weekly")
FIELDS = ("name", "plan", "price", "cycle", "start", "url", "category", "notes")

_lock = threading.Lock()
_conn = sqlite3.connect(DB_PATH, check_same_thread=False)
_conn.row_factory = sqlite3.Row
_conn.executescript("""
CREATE TABLE IF NOT EXISTS subs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, plan TEXT DEFAULT '', price REAL NOT NULL,
  cycle TEXT NOT NULL DEFAULT 'monthly', start TEXT NOT NULL, url TEXT DEFAULT '',
  category TEXT DEFAULT '', notes TEXT DEFAULT '', added_by TEXT DEFAULT 'You',
  reviewed INTEGER DEFAULT 1, created_at REAL, updated_at REAL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
""")


class StoreError(ValueError):
    pass


# ---------- meta ----------
def _meta(key, default=None):
    row = _conn.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def _set_meta(key, value):
    _conn.execute("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, str(value)))
    _conn.commit()


def version():
    return int(_meta("version", "0"))


def _bump():
    _set_meta("version", version() + 1)


def api_key():
    key = _meta("api_key")
    if not key:
        key = "sk_sub_" + secrets.token_urlsafe(24)
        _set_meta("api_key", key)
    return key


def rotate_key():
    with _lock:
        key = "sk_sub_" + secrets.token_urlsafe(24)
        _set_meta("api_key", key)
        return key


def check_key(candidate):
    return bool(candidate) and secrets.compare_digest(candidate, api_key())


def public_url():
    env = os.environ.get("PUBLIC_URL")
    if env:
        return env.rstrip("/")
    f = DATA_DIR / "public_url"
    return f.read_text().strip().rstrip("/") if f.exists() else ""


# ---------- helpers ----------
def host(url):
    try:
        return (urlparse(url).hostname or "").removeprefix("www.")
    except ValueError:
        return ""


def norm(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def norm_url(u):
    u = (u or "").strip()
    if not u:
        return ""
    return u if re.match(r"^https?://", u, re.I) else "https://" + u


def catalog_match(name, url=""):
    n, h = norm(name), host(norm_url(url))
    for c in CATALOG:
        if norm(c["name"]) == n:
            return c
    if h:
        for c in CATALOG:
            if host(c["url"]) == h:
                return c
    for c in CATALOG:
        if n and len(n) > 3 and (n in norm(c["name"]) or norm(c["name"]) in n):
            return c
    return None


def search_catalog(query="", category="", limit=20):
    q = norm(query)
    out = []
    for c in CATALOG:
        if category and c["category"].lower() != category.lower():
            continue
        hay = norm(c["name"] + c["plan"] + c["category"] + host(c["url"]))
        if not q or q in hay:
            rank = 0 if norm(c["name"]).startswith(q) else 1
            out.append((rank, c))
    out.sort(key=lambda x: x[0])
    return [c for _, c in out[:limit]]


def _occurrences(sub, y, m):
    s = date.fromisoformat(sub["start"])
    dim = calendar.monthrange(y, m)[1]
    if sub["cycle"] == "weekly":
        first, last = date(y, m, 1), date(y, m, dim)
        d = s
        if d < first:
            d = s + timedelta(days=-(-(first - s).days // 7) * 7)
        res = []
        while d <= last:
            res.append(d)
            d += timedelta(days=7)
        return res
    if (y, m) < (s.year, s.month):
        return []
    if sub["cycle"] == "yearly" and m != s.month:
        return []
    return [date(y, m, min(s.day, dim))]


def next_due(sub, frm=None):
    frm = frm or date.today()
    y, m = frm.year, frm.month
    for _ in range(400):
        for d in _occurrences(sub, y, m):
            if d >= frm:
                return d
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return None


def to_public(row):
    s = dict(row)
    nd = next_due(s)
    s["reviewed"] = bool(s["reviewed"])
    s["next_billing_date"] = nd.isoformat() if nd else None
    s["monthly_cost"] = round(s["price"] / 12 if s["cycle"] == "yearly" else s["price"] * 52 / 12 if s["cycle"] == "weekly" else s["price"], 2)
    return s


# ---------- CRUD ----------
def list_subs():
    rows = _conn.execute("SELECT * FROM subs ORDER BY created_at").fetchall()
    return [to_public(r) for r in rows]


def get_sub(sid):
    r = _conn.execute("SELECT * FROM subs WHERE id=?", (sid,)).fetchone()
    return to_public(r) if r else None


def find_duplicate(name, url="", plan=""):
    n, h, p = norm(name), host(norm_url(url)), norm(plan)
    for s in list_subs():
        if norm(s["name"]) == n:
            return s
        if h and host(s["url"]) == h and norm(s["plan"]) == p and p:
            return s
    return None


def _clean(data, partial=False):
    out = {}
    for k in FIELDS:
        if k in data and data[k] is not None:
            out[k] = data[k]
    if "name" in out:
        out["name"] = str(out["name"]).strip()[:80]
        if not out["name"]:
            raise StoreError("name is required")
    if "price" in out:
        try:
            out["price"] = round(float(out["price"]), 2)
        except (TypeError, ValueError):
            raise StoreError("price must be a number")
        if out["price"] < 0 or out["price"] > 100000:
            raise StoreError("price must be between 0 and 100000")
    if "cycle" in out:
        c = str(out["cycle"]).strip().lower()
        out["cycle"] = {"annual": "yearly", "annually": "yearly", "year": "yearly", "month": "monthly", "week": "weekly"}.get(c, c)
        if out["cycle"] not in CYCLES:
            raise StoreError("billing_cycle must be one of monthly, yearly, weekly")
    if "start" in out:
        try:
            out["start"] = date.fromisoformat(str(out["start"])[:10]).isoformat()
        except ValueError:
            raise StoreError("next_billing_date must be YYYY-MM-DD")
    if "url" in out:
        out["url"] = norm_url(out["url"])[:300]
    for k in ("plan", "category", "notes"):
        if k in out:
            out[k] = str(out[k]).strip()[:500 if k == "notes" else 80]
    return out


def add_sub(data, added_by="You", dedupe=True):
    """Returns (subscription, created: bool)."""
    with _lock:
        d = _clean(data)
        if "name" not in d:
            raise StoreError("name is required")
        cat = catalog_match(d["name"], d.get("url", ""))
        if cat:
            d.setdefault("url", cat["url"])
            d.setdefault("category", cat["category"])
            if "price" not in d:
                d["price"] = cat["price"]
                d.setdefault("plan", cat["plan"])
                d.setdefault("cycle", cat["cycle"])
        if "price" not in d:
            raise StoreError(f"price is required ('{d['name']}' is not in the catalog)")
        d.setdefault("cycle", "monthly")
        d.setdefault("start", date.today().isoformat())
        if dedupe:
            dup = find_duplicate(d["name"], d.get("url", ""), d.get("plan", ""))
            if dup:
                return dup, False
        now = time.time()
        rec = {"id": uuid.uuid4().hex[:10], "plan": "", "url": "", "category": "", "notes": "", **d,
               "added_by": (added_by or "You")[:40], "reviewed": 1 if (added_by or "You") == "You" else 0,
               "created_at": now, "updated_at": now}
        cols = ",".join(rec)
        _conn.execute(f"INSERT INTO subs({cols}) VALUES({','.join('?' * len(rec))})", tuple(rec.values()))
        _conn.commit()
        _bump()
        return get_sub(rec["id"]), True


def update_sub(sid, data):
    with _lock:
        if not get_sub(sid):
            raise StoreError(f"no subscription with id {sid}")
        d = _clean(data, partial=True)
        if "reviewed" in data:
            d["reviewed"] = 1 if data["reviewed"] else 0
        if d:
            d["updated_at"] = time.time()
            _conn.execute(f"UPDATE subs SET {','.join(k + '=?' for k in d)} WHERE id=?", (*d.values(), sid))
            _conn.commit()
            _bump()
        return get_sub(sid)


def delete_sub(sid):
    with _lock:
        s = get_sub(sid)
        if not s:
            raise StoreError(f"no subscription with id {sid}")
        _conn.execute("DELETE FROM subs WHERE id=?", (sid,))
        _conn.commit()
        _bump()
        return s


def upcoming(days=30):
    today = date.today()
    end = today + timedelta(days=days)
    out = []
    for s in list_subs():
        y, m = today.year, today.month
        while (y, m) <= (end.year, end.month):
            for d in _occurrences(s, y, m):
                if today <= d <= end:
                    out.append({"date": d.isoformat(), "id": s["id"], "name": s["name"], "price": s["price"], "cycle": s["cycle"], "url": s["url"]})
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    out.sort(key=lambda x: x["date"])
    return {"from": today.isoformat(), "to": end.isoformat(), "total": round(sum(x["price"] for x in out), 2), "charges": out}


def seed_demo(force=False):
    with _lock:
        if not force and _meta("seeded"):
            return
        _conn.execute("DELETE FROM subs")
        _conn.commit()
        _set_meta("seeded", "1")
    t = date.today()
    y, m = (t.year, t.month - 2) if t.month > 2 else (t.year - 1, t.month + 10)
    for name, day in [("ChatGPT", 3), ("Claude", 9), ("Gemini", 14), ("Cursor", 14), ("Spotify", 18), ("Figma", 21), ("Netflix", 28), ("Perplexity", 25)]:
        add_sub({"name": name, "start": date(y, m, day).isoformat()})
    ny, nm = (t.year + 1, 1) if t.month == 12 else (t.year, t.month + 1)
    add_sub({"name": "Notion", "price": 96, "cycle": "yearly", "start": date(ny, nm, 2).isoformat()})


api_key()
seed_demo()
