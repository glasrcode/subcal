"""Two servers in one process:
- UI server (UI_PORT, default 8080): the web app + its private /api. Meant to sit behind an authenticating proxy.
- AI server (AI_PORT, default 8090): MCP endpoint + REST API for ChatGPT / Claude / Gemini, protected by an API key.
"""
import asyncio, os, pathlib, re
from contextlib import asynccontextmanager
from typing import Literal, Optional

import uvicorn
from fastapi import Body, FastAPI, HTTPException, Header, Query
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, Field

import store
from store import StoreError

PUBLIC_DIR = pathlib.Path(__file__).resolve().parent.parent / "public"


def connect_info():
    base = store.public_url()
    key = store.api_key()
    return {
        "public_url": base,
        "api_key": key,
        "mcp_url": f"{base}/mcp/{key}" if base else "",
        "openapi_url": f"{base}/openapi.json" if base else "",
        "rest_base": f"{base}/v1" if base else "",
    }


# ======================= UI server =======================
ui = FastAPI(title="Subscriptions UI", docs_url=None, redoc_url=None, openapi_url=None)


@ui.exception_handler(StoreError)
async def _store_err(_, exc):
    return JSONResponse({"error": str(exc)}, status_code=400)


@ui.get("/api/state")
def ui_state(since: int = -1):
    v = store.version()
    if since == v:
        return {"version": v, "changed": False}
    return {"version": v, "changed": True, "subs": store.list_subs(), "connect": connect_info()}


@ui.get("/api/catalog")
def ui_catalog():
    return store.CATALOG


@ui.post("/api/subs")
def ui_add(data: dict = Body(...)):
    sub, _ = store.add_sub(data, added_by="You", dedupe=False)
    return sub


@ui.put("/api/subs/{sid}")
def ui_update(sid: str, data: dict = Body(...)):
    return store.update_sub(sid, data)


@ui.delete("/api/subs/{sid}")
def ui_delete(sid: str):
    return store.delete_sub(sid)


@ui.post("/api/rotate-key")
def ui_rotate():
    store.rotate_key()
    return connect_info()


@ui.post("/api/reset")
def ui_reset():
    store.seed_demo(force=True)
    return {"ok": True}


ui.mount("/", StaticFiles(directory=PUBLIC_DIR, html=True), name="static")


# ======================= MCP =======================
INSTRUCTIONS = """This server is the user's subscription calendar: every recurring charge they pay (AI tools, streaming, apps, memberships, utilities...).
Use it to keep the calendar complete. When you learn about a subscription the user pays for (from the conversation, emails, receipts,
bank statements, app stores) call list_subscriptions first, then add_subscription for anything missing. search_catalog returns typical
prices, plans and websites for ~280 well-known services, but any custom subscription can be added with its own name, price and URL.
Always pass added_by with your own product name (e.g. "ChatGPT", "Claude", "Gemini") so the user can review what you added."""

mcp = FastMCP(
    "Subscriptions calendar",
    instructions=INSTRUCTIONS,
    stateless_http=True,
    json_response=True,
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)
mcp.settings.streamable_http_path = "/mcp"


@mcp.tool()
def list_subscriptions() -> list[dict]:
    """List every subscription on the user's calendar with price, billing cycle, next billing date, website and who added it."""
    return store.list_subs()


@mcp.tool()
def search_catalog(query: str = "", category: str = "", limit: int = 20) -> list[dict]:
    """Search ~280 well-known online subscriptions (AI, streaming, music, software, cloud, gaming, news, fitness, food, phone/internet...)
    for typical US price, plan, billing cycle, category and website. Empty query lists everything (filter with category)."""
    return store.search_catalog(query, category, max(1, min(limit, 300)))


@mcp.tool()
def add_subscription(
    name: str,
    price: Optional[float] = None,
    billing_cycle: Literal["monthly", "yearly", "weekly"] = "monthly",
    next_billing_date: Optional[str] = None,
    url: Optional[str] = None,
    plan: Optional[str] = None,
    category: Optional[str] = None,
    notes: Optional[str] = None,
    added_by: str = "AI assistant",
) -> dict:
    """Add a subscription to the user's calendar. Works for catalog services and custom ones.
    - name: service name, e.g. "ChatGPT" or "Local gym".
    - price: amount charged each billing cycle in USD. Optional only when the name is in the catalog (typical price is used).
    - next_billing_date: YYYY-MM-DD of the next (or a recent) charge; defaults to today if unknown.
    - url: website or app link the user can open to manage it.
    - added_by: your product name (ChatGPT, Claude, Gemini...).
    Duplicates are not created: if it already exists, the existing entry is returned with status "already_exists"."""
    data = {"name": name, "price": price, "cycle": billing_cycle, "start": next_billing_date, "url": url,
            "plan": plan, "category": category, "notes": notes}
    try:
        sub, created = store.add_sub(data, added_by=added_by or "AI assistant")
    except StoreError as e:
        return {"status": "error", "error": str(e)}
    return {"status": "added" if created else "already_exists", "subscription": sub}


@mcp.tool()
def update_subscription(
    id: str,
    name: Optional[str] = None,
    price: Optional[float] = None,
    billing_cycle: Optional[Literal["monthly", "yearly", "weekly"]] = None,
    next_billing_date: Optional[str] = None,
    url: Optional[str] = None,
    plan: Optional[str] = None,
    category: Optional[str] = None,
    notes: Optional[str] = None,
) -> dict:
    """Update fields of an existing subscription (use the id from list_subscriptions). Only the fields you pass change."""
    data = {"name": name, "price": price, "cycle": billing_cycle, "start": next_billing_date, "url": url,
            "plan": plan, "category": category, "notes": notes}
    try:
        return {"status": "updated", "subscription": store.update_sub(id, data)}
    except StoreError as e:
        return {"status": "error", "error": str(e)}


@mcp.tool()
def remove_subscription(id: str) -> dict:
    """Remove a subscription the user has cancelled (use the id from list_subscriptions)."""
    try:
        return {"status": "removed", "subscription": store.delete_sub(id)}
    except StoreError as e:
        return {"status": "error", "error": str(e)}


@mcp.tool()
def upcoming_charges(days: int = 30) -> dict:
    """Charges due in the next `days` days (default 30), in date order, with the total."""
    return store.upcoming(max(1, min(days, 366)))


# ======================= AI server (REST + MCP) =======================
class SubIn(BaseModel):
    name: str = Field(..., examples=["ChatGPT"])
    price: Optional[float] = Field(None, description="Amount per billing cycle in USD. Optional for catalog services.")
    billing_cycle: Literal["monthly", "yearly", "weekly"] = "monthly"
    next_billing_date: Optional[str] = Field(None, description="YYYY-MM-DD; defaults to today")
    url: Optional[str] = None
    plan: Optional[str] = None
    category: Optional[str] = None
    notes: Optional[str] = None
    added_by: str = Field("AI assistant", description="Your product name, e.g. ChatGPT, Claude, Gemini")


class SubPatch(BaseModel):
    name: Optional[str] = None
    price: Optional[float] = None
    billing_cycle: Optional[Literal["monthly", "yearly", "weekly"]] = None
    next_billing_date: Optional[str] = None
    url: Optional[str] = None
    plan: Optional[str] = None
    category: Optional[str] = None
    notes: Optional[str] = None


def _to_store(m: BaseModel):
    d = m.model_dump(exclude_none=True)
    if "billing_cycle" in d:
        d["cycle"] = d.pop("billing_cycle")
    if "next_billing_date" in d:
        d["start"] = d.pop("next_billing_date")
    d.pop("added_by", None)
    return d


mcp_asgi = mcp.streamable_http_app()


@asynccontextmanager
async def ai_lifespan(_app):
    async with mcp.session_manager.run():
        yield


ai = FastAPI(
    title="Subscriptions calendar API",
    version="1.0.0",
    description="Read and add to the user's subscription calendar. Authenticate with `Authorization: Bearer <API key>`. "
                "Before adding, list existing subscriptions to avoid duplicates (the API also refuses exact duplicates).",
    lifespan=ai_lifespan,
    docs_url="/docs",
    redoc_url=None,
)


@ai.exception_handler(StoreError)
async def _ai_store_err(_, exc):
    return JSONResponse({"error": str(exc)}, status_code=400)


@ai.get("/", include_in_schema=False)
def ai_root():
    return {"name": "Subscriptions calendar", "mcp": "/mcp/<api-key>", "openapi": "/openapi.json", "docs": "/docs"}


@ai.get("/v1/subscriptions", operation_id="listSubscriptions", summary="List all subscriptions")
def rest_list():
    return store.list_subs()


@ai.post("/v1/subscriptions", operation_id="addSubscription", summary="Add a subscription (catalog or custom)")
def rest_add(body: SubIn):
    sub, created = store.add_sub(_to_store(body), added_by=body.added_by or "AI assistant")
    return {"status": "added" if created else "already_exists", "subscription": sub}


@ai.patch("/v1/subscriptions/{sid}", operation_id="updateSubscription", summary="Update a subscription")
def rest_update(sid: str, body: SubPatch):
    return {"status": "updated", "subscription": store.update_sub(sid, _to_store(body))}


@ai.delete("/v1/subscriptions/{sid}", operation_id="removeSubscription", summary="Remove a cancelled subscription")
def rest_delete(sid: str):
    return {"status": "removed", "subscription": store.delete_sub(sid)}


@ai.get("/v1/catalog", operation_id="searchCatalog", summary="Search ~280 known services for typical prices and websites")
def rest_catalog(q: str = Query("", description="Search text, e.g. 'netflix' or 'vpn'"), category: str = "", limit: int = 20):
    return store.search_catalog(q, category, max(1, min(limit, 300)))


@ai.get("/v1/upcoming", operation_id="upcomingCharges", summary="Charges due in the next N days")
def rest_upcoming(days: int = 30):
    return store.upcoming(max(1, min(days, 366)))


_orig_openapi = ai.openapi


def _openapi():
    schema = _orig_openapi()
    base = store.public_url()
    if base:
        schema["servers"] = [{"url": base}]
    schema.setdefault("components", {})["securitySchemes"] = {"bearer": {"type": "http", "scheme": "bearer"}}
    schema["security"] = [{"bearer": []}]
    return schema


ai.openapi = _openapi
ai.openapi_schema = None


@ai.get("/openapi.json", include_in_schema=False)
def openapi_json():
    ai.openapi_schema = None
    return ai.openapi()


ai.mount("/", mcp_asgi)

OPEN_PATHS = {"/", "/openapi.json", "/docs", "/health"}
TOKEN_PATH = re.compile(r"^/mcp/([^/]+)/?$")


class KeyAuth:
    """Accepts the key as Bearer token, ?key=, or as the last path segment of /mcp/<key> (for clients that only take a URL)."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] in OPEN_PATHS:
            return await self.app(scope, receive, send)
        token = None
        m = TOKEN_PATH.match(scope["path"])
        if m:
            token = m.group(1)
            scope = dict(scope, path="/mcp", raw_path=b"/mcp")
        if not token:
            auth = dict(scope["headers"]).get(b"authorization", b"").decode()
            if auth.lower().startswith("bearer "):
                token = auth[7:].strip()
        if not token:
            qs = scope.get("query_string", b"").decode()
            mm = re.search(r"(?:^|&)key=([^&]+)", qs)
            token = mm.group(1) if mm else None
        if scope["path"].rstrip("/") == "/mcp" and scope["path"] != "/mcp":
            scope = dict(scope, path="/mcp", raw_path=b"/mcp")
        if not store.check_key(token):
            resp = JSONResponse({"error": "Missing or invalid API key. Copy the URL/key from the app's Connect AI screen."}, status_code=401)
            return await resp(scope, receive, send)
        return await self.app(scope, receive, send)


ai_app = KeyAuth(ai)


async def main():
    ui_port = int(os.environ.get("UI_PORT", 8080))
    ai_port = int(os.environ.get("AI_PORT", 8090))
    servers = [
        uvicorn.Server(uvicorn.Config(ui, host="0.0.0.0", port=ui_port, log_level="warning")),
        uvicorn.Server(uvicorn.Config(ai_app, host="0.0.0.0", port=ai_port, log_level="warning", proxy_headers=True, forwarded_allow_ips="*")),
    ]
    print(f"UI on :{ui_port}  AI (MCP + REST) on :{ai_port}", flush=True)
    await asyncio.gather(*(s.serve() for s in servers))


if __name__ == "__main__":
    asyncio.run(main())
