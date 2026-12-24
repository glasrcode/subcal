(() => {
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const DOW = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

  const AI_PRESETS = ["ChatGPT", "Claude", "Gemini", "Perplexity", "Grok", "Microsoft Copilot", "Cursor", "GitHub Copilot", "Midjourney"];
  let CATALOG = [];

  // ---------- utils ----------
  const $ = (s, el = document) => el.querySelector(s);
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const dim = (y, m) => new Date(y, m + 1, 0).getDate();
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const money = n => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const uid = () => Math.random().toString(36).slice(2, 10);
  function host(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } }
  function normUrl(u) { u = (u || "").trim(); if (!u) return ""; return /^https?:\/\//i.test(u) ? u : "https://" + u; }
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
  const cycleLabel = c => ({ monthly: "Monthly", yearly: "Yearly", weekly: "Weekly" }[c]);
  const perMonth = s => s.cycle === "yearly" ? s.price / 12 : s.cycle === "weekly" ? s.price * 52 / 12 : s.price;

  // ---------- state ----------
  const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();
  let subs = [], version = -1, connect = {}, seenIds = null, loaded = false;
  async function api(method, path, body) {
    const r = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && j.error === "auth") { showAuth(false); throw new Error("Please log in"); }
    if (!r.ok) throw new Error(j.error || j.detail || `Request failed (${r.status})`);
    return j;
  }
  async function refresh(force) {
    let st;
    try { st = await api("GET", `/api/state?since=${force ? -1 : version}&tz=${encodeURIComponent(TZ)}`); } catch { return; }
    if (!st.changed) return;
    version = st.version; connect = st.connect || {}; loaded = true;
    const fresh = seenIds ? st.subs.filter(x => !seenIds.has(x.id) && x.added_by !== "You") : [];
    subs = st.subs; seenIds = new Set(subs.map(x => x.id));
    render();
    if (fresh.length) toast(fresh.length === 1 ? `${fresh[0].added_by} added ${fresh[0].name}` : `${fresh[0].added_by} added ${fresh.length} subscriptions`);
    if (!sheet.hidden && sheet.dataset.kind === "connect") openConnect();
  }

  const T = today();
  let view = { y: T.getFullYear(), m: T.getMonth() };
  let selected = null;
  let sortMode = "date";

  // ---------- recurrence ----------
  function occurrences(sub, y, m) {
    const s = parseISO(sub.start), out = [];
    if (sub.cycle === "weekly") {
      const first = new Date(y, m, 1), last = new Date(y, m, dim(y, m));
      let d = new Date(s);
      if (d < first) { const k = Math.ceil((first - d) / 864e5 / 7); d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + k * 7); }
      while (d <= last) { if (d >= s) out.push(new Date(d)); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7); }
      return out;
    }
    if (y * 12 + m < s.getFullYear() * 12 + s.getMonth()) return out;
    if (sub.cycle === "yearly" && m !== s.getMonth()) return out;
    out.push(new Date(y, m, Math.min(s.getDate(), dim(y, m))));
    return out;
  }
  function monthItems(y, m) {
    const items = [];
    for (const s of subs) for (const d of occurrences(s, y, m)) items.push({ sub: s, date: d });
    return items.sort((a, b) => a.date - b.date || b.sub.price - a.sub.price);
  }
  function nextDue(sub, from = T) {
    for (let i = 0; i < 400; i++) {
      const y = from.getFullYear(), m = from.getMonth() + i;
      const d = occurrences(sub, new Date(y, m, 1).getFullYear(), new Date(y, m, 1).getMonth()).find(x => x >= from);
      if (d) return d;
    }
    return null;
  }

  // ---------- logos ----------
  function hue(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  function logo(sub, size = "") {
    const h = host(sub.url);
    const letter = esc((sub.name || "?").trim().charAt(0).toUpperCase());
    const bg = `hsl(${hue(sub.name || "")} 55% 45%)`;
    if (!h) return `<span class="logo ${size}" style="background:${bg}">${letter}</span>`;
    return `<span class="logo ${size}" data-bg="${bg}" data-letter="${letter}"><img alt="" loading="lazy" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(h)}&sz=128" onerror="this.parentNode.style.background=this.parentNode.dataset.bg;this.parentNode.textContent=this.parentNode.dataset.letter"></span>`;
  }

  // ---------- amount (rolling digits) ----------
  const amountEl = $("#amount");
  let lastAmount = "";
  function setAmount(str) {
    const chars = [...str];
    const rebuild = chars.length !== lastAmount.length || chars.some((c, i) => /\d/.test(c) !== /\d/.test(lastAmount[i]));
    if (rebuild) {
      amountEl.innerHTML = chars.map(c => /\d/.test(c)
        ? `<span class="digit"><span class="strip">${"0123456789".split("").map(n => `<span>${n}</span>`).join("")}</span></span>`
        : `<span class="ch">${c}</span>`).join("");
    }
    const strips = [...amountEl.children];
    requestAnimationFrame(() => {
      chars.forEach((c, i) => {
        if (!/\d/.test(c)) { strips[i].textContent = c; return; }
        strips[i].firstChild.style.transform = `translateY(${-Number(c) * 1.15}em)`;
      });
    });
    if (lastAmount && lastAmount !== str) { amountEl.classList.add("rolling"); setTimeout(() => amountEl.classList.remove("rolling"), 350); }
    amountEl.setAttribute("aria-label", str);
    lastAmount = str;
  }

  // ---------- render ----------
  const calendar = $("#calendar"), stack = $("#pageStack");
  $(".rings").innerHTML = "<i></i>".repeat(12);

  function renderPage(y, m) {
    const items = monthItems(y, m);
    const byDay = {};
    for (const it of items) (byDay[it.date.getDate()] ||= []).push(it);
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7;
    const cells = [];
    const total = Math.ceil((lead + dim(y, m)) / 7) * 7;
    for (let i = 0; i < total; i++) {
      const d = new Date(y, m, 1 - lead + i);
      const inMonth = d.getMonth() === m;
      const isToday = sameDay(d, T);
      const dayItems = inMonth ? byDay[d.getDate()] || [] : [];
      const sel = selected && sameDay(selected, d);
      const cls = ["cell", inMonth ? "" : "out", isToday ? "today" : "", sel ? "selected" : ""].join(" ");
      const label = `${MONTHS[d.getMonth()]} ${d.getDate()}${dayItems.length ? ", " + dayItems.map(x => x.sub.name).join(", ") + " due" : ""}`;
      let inner;
      if (dayItems.length) {
        inner = `<span class="icons">${dayItems.slice(0, 2).map(x => logo(x.sub)).join("")}
          ${dayItems.length > 1 ? `<span class="count">${dayItems.length}</span>` : ""}
          <span class="badge ${isToday ? "today" : ""}">${d.getDate()}</span></span>`;
      } else inner = `<span class="num">${d.getDate()}</span>`;
      cells.push(`<button class="${cls}" data-date="${iso(d)}" aria-label="${esc(label)}">${inner}</button>`);
    }
    return `<div class="page">${cells.join("")}</div>`;
  }

  function renderHeader() {
    $("#calTitle").innerHTML = `${MONTHS[view.m]} <span>${view.y}</span>`;
    const items = monthItems(view.y, view.m);
    const cur = view.y === T.getFullYear() && view.m === T.getMonth();
    const past = view.y * 12 + view.m < T.getFullYear() * 12 + T.getMonth();
    const sum = items.filter(x => !cur || x.date >= T).reduce((a, x) => a + x.sub.price, 0);
    setAmount(money(sum));
    $("#amountLabel").textContent = cur ? "Remaining this month" : past ? `Paid in ${MONTHS[view.m]}` : `Due in ${MONTHS[view.m]}`;
  }

  function relDay(d) {
    const diff = Math.round((d - T) / 864e5);
    const md = `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
    if (diff === 0) return `Today, ${md}`;
    if (diff === 1) return `Tomorrow, ${md}`;
    return `${DOW[d.getDay()]}, ${md}`;
  }

  function renderList() {
    const cur = view.y === T.getFullYear() && view.m === T.getMonth();
    let items = monthItems(view.y, view.m).filter(x => !cur || x.date >= T);
    if (sortMode === "price") items.sort((a, b) => b.sub.price - a.sub.price);
    if (sortMode === "name") items.sort((a, b) => a.sub.name.localeCompare(b.sub.name));
    $("#sortBtn").firstChild.textContent = { date: "By date ", price: "By price ", name: "By name " }[sortMode];
    $("#upList").innerHTML = items.length ? items.map(x => `
      <li class="row" data-date="${iso(x.date)}" tabindex="0">
        ${logo(x.sub, "lg")}
        <div><div class="name">${esc(x.sub.name)}${aiChip(x.sub)}</div><div class="sub">${relDay(x.date)}</div></div>
        <div class="price">${money(x.sub.price)}${x.sub.cycle !== "monthly" ? `<small>${x.sub.cycle === "yearly" ? "per year" : "per week"}</small>` : ""}</div>
      </li>`).join("") : `<li class="empty">Nothing else due this month</li>`;
  }

  function aiChip(sub) {
    return sub.added_by && sub.added_by !== "You" ? ` <span class="chip" title="Added by ${esc(sub.added_by)}">${sparkle}${esc(sub.added_by)}</span>` : "";
  }
  const sparkle = `<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9z"/></svg>`;

  function renderReview() {
    const pending = subs.filter(x => !x.reviewed);
    const el = $("#review");
    if (!subs.length && loaded) {
      el.hidden = false;
      el.innerHTML = `<div class="review-head"><div><b>Your calendar is empty</b>
        <span>Connect ChatGPT, Claude or Gemini and they'll find your subscriptions, or add them yourself.</span></div></div>
        <div class="empty-actions"><button class="btn primary" data-connect>Connect your AI</button><button class="btn ghost" data-addnew>Add one</button></div>`;
      return;
    }
    if (!pending.length) { el.hidden = true; el.innerHTML = ""; return; }
    const who = [...new Set(pending.map(x => x.added_by))];
    el.hidden = false;
    el.innerHTML = `<div class="review-head"><div><b>${esc(who.join(", "))} found ${pending.length} subscription${pending.length > 1 ? "s" : ""}</b>
        <span>Keep the ones you pay for</span></div>
        ${pending.length > 1 ? `<button class="pill" data-keepall>Keep all</button>` : ""}</div>
      ${pending.map(x => `<div class="review-row">
        ${logo(x, "lg")}
        <div class="rv-text"><div class="name">${esc(x.name)}${aiChip(x)}</div><div class="sub">${money(x.price)} ${x.cycle === "monthly" ? "/mo" : x.cycle === "yearly" ? "/yr" : "/wk"} · next ${x.next_billing_date ? relDay(parseISO(x.next_billing_date)) : "—"}</div></div>
        <div class="rv-actions"><button class="icon-btn small" data-reject="${x.id}" aria-label="Remove ${esc(x.name)}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <button class="icon-btn small keep" data-keep="${x.id}" aria-label="Keep ${esc(x.name)}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg></button></div>
      </div>`).join("")}`;
  }

  function render() {
    stack.innerHTML = renderPage(view.y, view.m);
    renderHeader();
    renderReview();
    renderList();
  }

  // ---------- month flip ----------
  let flipping = false;
  function ghost(node) {
    const g = node.cloneNode(true);
    g.removeAttribute("id"); g.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
    g.classList.add("cal-ghost");
    g.setAttribute("aria-hidden", "true");
    return g;
  }
  function go(delta) {
    if (flipping) { return; }
    const wrap = calendar.parentNode;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const old = reduce ? null : ghost(calendar);
    const d = new Date(view.y, view.m + delta, 1);
    view = { y: d.getFullYear(), m: d.getMonth() };
    selected = null;
    render();
    if (reduce) return;
    flipping = true;
    const done = (...els) => { els.forEach(e => e.remove()); flipping = false; };
    if (delta > 0) {
      old.classList.add("flip-up");
      wrap.appendChild(old);
      old.addEventListener("animationend", () => done(old), { once: true });
    } else {
      const fresh = ghost(calendar);
      old.classList.add("under");
      fresh.classList.add("flip-down");
      wrap.append(old, fresh);
      fresh.addEventListener("animationend", () => done(old, fresh), { once: true });
    }
  }
  $("#prevBtn").onclick = () => go(-1);
  $("#nextBtn").onclick = () => go(1);
  let touchX = null;
  calendar.addEventListener("touchstart", e => { touchX = e.touches[0].clientX; }, { passive: true });
  calendar.addEventListener("touchend", e => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX; touchX = null;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeSheet();
    if (sheet.hidden && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    }
  });

  // ---------- sheet ----------
  const sheet = $("#sheet"), scrim = $("#scrim"), body = $("#sheetBody");
  function openSheet(html, kind = "") {
    sheet.dataset.kind = kind;
    body.innerHTML = html;
    sheet.hidden = false; scrim.hidden = false;
    requestAnimationFrame(() => { sheet.classList.add("show"); scrim.classList.add("show"); });
  }
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.classList.remove("show"); scrim.classList.remove("show");
    setTimeout(() => { if (!sheet.classList.contains("show")) { sheet.hidden = true; scrim.hidden = true; } }, 320);
    if (selected) { selected = null; stack.querySelectorAll(".cell.selected").forEach(c => c.classList.remove("selected")); }
  }
  scrim.onclick = closeSheet;

  function openDay(dateStr) {
    const d = parseISO(dateStr);
    if (d.getMonth() !== view.m || d.getFullYear() !== view.y) { view = { y: d.getFullYear(), m: d.getMonth() }; render(); }
    selected = d;
    stack.querySelectorAll(".cell").forEach(c => c.classList.toggle("selected", c.dataset.date === dateStr));
    const items = monthItems(d.getFullYear(), d.getMonth()).filter(x => sameDay(x.date, d));
    const total = items.reduce((a, x) => a + x.sub.price, 0);
    const when = d < T ? "Charged" : sameDay(d, T) ? "Due today" : "Due";
    const cards = items.map(x => {
      const h = host(x.sub.url);
      return `<div class="due-card">
        <div class="due-top">
          ${logo(x.sub, "xl")}
          <div><div class="name">${esc(x.sub.name)}${aiChip(x.sub)}</div><div class="sub">${esc([x.sub.plan, cycleLabel(x.sub.cycle)].filter(Boolean).join(" · "))}${h ? ` · ${esc(h)}` : ""}</div></div>
          <div class="price">${money(x.sub.price)}<small>${x.sub.cycle === "yearly" ? "per year" : x.sub.cycle === "weekly" ? "per week" : "per month"}</small></div>
        </div>
        ${x.sub.notes ? `<div class="due-notes">${esc(x.sub.notes)}</div>` : ""}
        <div class="due-actions">
          ${x.sub.url ? `<a class="btn primary" href="${esc(x.sub.url)}" target="_blank" rel="noopener noreferrer">Open ${esc(x.sub.name)}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 17L17 7M8 7h9v9"/></svg></a>` : ""}
          <button class="btn ghost" data-edit="${x.sub.id}">Edit</button>
        </div>
      </div>`;
    }).join("");
    openSheet(`
      <div class="sheet-head">
        <div><h3>${DOW[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}</h3>
        <div class="meta">${items.length ? `${when} · ${items.length} subscription${items.length > 1 ? "s" : ""}` : "Nothing due this day"}</div></div>
        ${items.length ? `<div class="sheet-total">${money(total)}</div>` : ""}
      </div>
      ${cards}
      <button class="btn ghost block" data-add="${dateStr}">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
        Add subscription on this day</button>`);
  }

  function catalogHits(q) {
    const n = q.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!n) return [];
    const hits = CATALOG.filter(c => (c.name + c.plan + c.category + host(c.url)).toLowerCase().replace(/[^a-z0-9]/g, "").includes(n));
    return hits.sort((a, b) => (b.name.toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(n)) - (a.name.toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(n))).slice(0, 8);
  }

  function openForm(sub, dateStr) {
    const isNew = !sub;
    const s = sub || { name: "", plan: "", price: "", cycle: "monthly", start: dateStr || iso(T), url: "", category: "", notes: "" };
    const presets = AI_PRESETS.map(n => CATALOG.find(c => c.name === n)).filter(Boolean);
    const cats = [...new Set(CATALOG.map(c => c.category))].sort();
    openSheet(`
      <div class="sheet-head"><div><h3>${isNew ? "Add subscription" : "Edit subscription"}</h3>
      <div class="meta">${isNew ? `Search ${CATALOG.length} services or add your own` : `Added by ${esc(s.added_by || "You")}`}</div></div></div>
      ${isNew ? `<div class="search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <input id="catSearch" placeholder="Netflix, Xbox, NordVPN, gym…" autocomplete="off" aria-label="Search services">
        <div class="results" id="catResults" hidden></div></div>
      <div class="presets-label">AI assistants</div>
      <div class="presets">${presets.map(p => `<button type="button" class="preset" data-pick="${esc(p.name)}">${logo(p, "lg")}<span>${esc(p.name.replace("Microsoft ", ""))}</span></button>`).join("")}</div>` : ""}
      <form class="form" id="subForm" autocomplete="off">
        <div class="field"><label for="f-name">Name</label><input id="f-name" name="name" required value="${esc(s.name)}" placeholder="Any service, e.g. Local gym"></div>
        <div class="grid2">
          <div class="field"><label for="f-price">Price (USD)</label><input id="f-price" name="price" type="number" step="0.01" min="0" required value="${esc(s.price)}" placeholder="20.00" inputmode="decimal"></div>
          <div class="field"><label for="f-cycle">Billing</label><select id="f-cycle" name="cycle">
            ${["monthly", "yearly", "weekly"].map(c => `<option value="${c}" ${s.cycle === c ? "selected" : ""}>${cycleLabel(c)}</option>`).join("")}</select></div>
        </div>
        <div class="grid2">
          <div class="field"><label for="f-start">Billing date</label><input id="f-start" name="start" type="date" required value="${esc(s.start)}"></div>
          <div class="field"><label for="f-plan">Plan</label><input id="f-plan" name="plan" value="${esc(s.plan)}" placeholder="e.g. Pro"></div>
        </div>
        <div class="grid2">
          <div class="field"><label for="f-url">Website or app link</label><input id="f-url" name="url" value="${esc(s.url)}" placeholder="example.com" inputmode="url"></div>
          <div class="field"><label for="f-cat">Category</label><select id="f-cat" name="category"><option value="">Other</option>
            ${cats.map(c => `<option ${s.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
        </div>
        <div class="field"><label for="f-notes">Notes</label><input id="f-notes" name="notes" value="${esc(s.notes)}" placeholder="Optional"></div>
        <div class="form-actions">
          ${isNew ? `<button type="button" class="btn ghost" data-close>Cancel</button>` : `<button type="button" class="btn danger" data-delete="${s.id}">Delete</button>`}
          <button type="submit" class="btn primary">${isNew ? "Add" : "Save"}</button>
        </div>
      </form>`, "form");
    const form = $("#subForm");
    const fill = p => {
      form.name.value = p.name; form.price.value = p.price; form.plan.value = p.plan; form.url.value = p.url; form.cycle.value = p.cycle;
      form.category.value = p.category;
      body.querySelectorAll(".preset").forEach(x => x.classList.toggle("on", x.dataset.pick === p.name));
    };
    body.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => fill(CATALOG.find(c => c.name === b.dataset.pick)));
    const search = $("#catSearch"), results = $("#catResults");
    if (search) {
      const show = () => {
        const q = search.value.trim();
        const hits = catalogHits(q);
        results.hidden = !q;
        results.innerHTML = hits.map(c => `<button type="button" class="result" data-hit="${esc(c.name)}">${logo(c)}<span><b>${esc(c.name)}</b><small>${esc(c.plan)} · ${esc(c.category)}</small></span><em>${money(c.price)}</em></button>`).join("")
          + `<button type="button" class="result custom" data-custom><span class="logo" style="background:#f1f1f3;color:#55555b">+</span><span><b>Add "${esc(q)}" as custom</b><small>Set your own price and link</small></span></button>`;
      };
      search.oninput = show;
      search.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); results.querySelector(".result")?.click(); } };
      results.onclick = e => {
        const r = e.target.closest(".result"); if (!r) return;
        if (r.dataset.hit) fill(CATALOG.find(c => c.name === r.dataset.hit));
        else { form.reset(); form.start.value = s.start; form.name.value = search.value.trim(); form.price.focus(); }
        results.hidden = true; search.value = "";
        if (r.dataset.hit) form.start.focus();
      };
      setTimeout(() => search.focus(), 320);
    }
    form.onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      f.url = normUrl(f.url);
      try {
        const rec = isNew ? await api("POST", "/api/subs", f) : await api("PUT", `/api/subs/${s.id}`, { ...f, reviewed: true });
        await refresh(true);
        const nd = rec.next_billing_date ? parseISO(rec.next_billing_date) : parseISO(rec.start);
        view = { y: nd.getFullYear(), m: nd.getMonth() };
        render();
        closeSheet();
        toast(`${rec.name} ${isNew ? "added" : "saved"} · next charge ${MONTHS[nd.getMonth()].slice(0, 3)} ${nd.getDate()}`);
      } catch (err) { toast(err.message); }
    };
  }

  function openInfo() {
    const monthly = subs.reduce((a, s) => a + perMonth(s), 0);
    const ai = subs.filter(s => s.category === "AI");
    const aiMonthly = ai.reduce((a, s) => a + perMonth(s), 0);
    const priciest = [...subs].sort((a, b) => perMonth(b) - perMonth(a))[0];
    const byAI = subs.filter(s => s.added_by !== "You").length;
    openSheet(`
      <div class="sheet-head"><div><h3>Summary</h3><div class="meta">${subs.length} subscription${subs.length === 1 ? "" : "s"}${byAI ? ` · ${byAI} found by AI` : ""}</div></div></div>
      <div class="stats">
        <div class="stat"><b>${money(monthly)}</b><span>Per month</span></div>
        <div class="stat"><b>${money(monthly * 12)}</b><span>Per year</span></div>
        <div class="stat"><b>${money(aiMonthly)}</b><span>AI tools / month (${ai.length})</span></div>
        <div class="stat"><b>${priciest ? esc(priciest.name) : "—"}</b><span>Most expensive</span></div>
      </div>
      <div class="stack-actions">
        <button class="btn primary block" id="icsBtn">Add all to my calendar (.ics)</button>
        <button class="btn ghost block" id="logoutBtn">Log out</button>
        <button class="btn danger block" id="clearBtn">Delete all subscriptions</button>
      </div>
      <p class="footnote">The .ics file adds recurring billing reminders to Google, Apple or Outlook Calendar.</p>`, "info");
    $("#icsBtn").onclick = exportICS;
    $("#clearBtn").onclick = async () => {
      if (!confirm("Delete every subscription on your calendar?")) return;
      try { await api("POST", "/api/clear"); seenIds = null; await refresh(true); closeSheet(); toast("All subscriptions deleted"); } catch (err) { toast(err.message); }
    };
    $("#logoutBtn").onclick = async () => { await api("POST", "/api/auth/logout").catch(() => {}); closeSheet(); showAuth(false); };
  }

  function copyBtn(value, label = "Copy") {
    return `<button class="btn ghost copy" data-copy="${esc(value)}">${label}</button>`;
  }

  let connectTab = "claude";
  function openConnect() {
    const c = connect, live = !!c.public_url;
    const url = c.mcp_url || "(not available yet)";
    const prompt = "Find every subscription I pay for (check my emails, receipts and our past chats if you can) and add any that are missing to my Subscriptions calendar. Use search_catalog for typical prices and set added_by to your name.";
    const tabs = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini", other: "Other / API" };
    const step = (n, html) => `<li><span class="n">${n}</span><div>${html}</div></li>`;
    const guides = {
      claude: [
        step(1, "Open <b>claude.ai</b> or the Claude app → <b>Settings → Connectors</b>."),
        step(2, "Click <b>Add custom connector</b>, name it <b>Subscriptions</b> and paste the connector URL above."),
        step(3, "In a chat, turn on the connector from the tools menu, then send the prompt below."),
      ],
      chatgpt: [
        step(1, "In ChatGPT open <b>Settings → Apps &amp; Connectors → Advanced settings</b> and turn on <b>Developer mode</b>."),
        step(2, "Click <b>Create</b>, name it <b>Subscriptions</b>, paste the connector URL above as the MCP server URL and choose <b>No authentication</b>."),
        step(3, "Start a chat, pick the Subscriptions connector under <b>+ → Developer mode</b>, then send the prompt below."),
        `<li class="alt"><div><b>Custom GPT instead?</b> In the GPT editor go to <b>Configure → Actions → Import from URL</b> and paste
          <div class="code">${esc(c.openapi_url || "")}</div>Authentication: <b>API key</b>, type <b>Bearer</b>, key: ${copyBtn(c.api_key || "", "Copy API key")}</div></li>`,
      ],
      gemini: [
        step(1, "Install <b>Gemini CLI</b> (<code>npm i -g @google/gemini-cli</code>)."),
        step(2, `Add this to <code>~/.gemini/settings.json</code>:<div class="code">${esc(JSON.stringify({ mcpServers: { subscriptions: { httpUrl: url } } }, null, 2))}</div>
          ${copyBtn(JSON.stringify({ mcpServers: { subscriptions: { httpUrl: url } } }, null, 2), "Copy config")}`),
        step(3, "Run <code>gemini</code>, check <code>/mcp</code> lists <b>subscriptions</b>, then send the prompt below."),
        `<li class="alt"><div>The Gemini web app doesn't accept custom connectors yet; Gemini CLI and the Gemini API (function calling with the REST API) do.</div></li>`,
      ],
      other: [
        step(1, `Any MCP client: use the connector URL above (Streamable HTTP).`),
        step(2, `REST API: <div class="code">${esc(c.rest_base || "")}/subscriptions</div> with header <code>Authorization: Bearer &lt;key&gt;</code>. OpenAPI spec: <div class="code">${esc(c.openapi_url || "")}</div>`),
        step(3, `API key: ${copyBtn(c.api_key || "", "Copy API key")}`),
      ],
    };
    openSheet(`
      <div class="sheet-head"><div><h3>Connect your AI</h3>
        <div class="meta"><span class="dot ${live ? "on" : ""}"></span>${live ? "Online · ChatGPT, Claude and Gemini can add subscriptions they find" : "Not reachable from the internet yet"}</div></div></div>
      <div class="field"><label>Connector URL (MCP)</label>
        <div class="copy-row"><div class="code one">${esc(url)}</div>${live ? copyBtn(url) : ""}</div>
        <p class="hint">This URL contains your private key. Anyone with it can edit your subscriptions.</p></div>
      <div class="tabs" role="tablist">${Object.entries(tabs).map(([k, v]) => `<button role="tab" class="tab ${k === connectTab ? "on" : ""}" data-tab="${k}">${v}</button>`).join("")}</div>
      <ol class="steps">${guides[connectTab].join("")}</ol>
      <div class="field"><label>Prompt to send</label><div class="code">${esc(prompt)}</div>${copyBtn(prompt, "Copy prompt")}</div>
      <button class="btn ghost block" id="rotateBtn" style="margin-top:14px">Reset key (disconnects every AI)</button>`, "connect");
    body.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { connectTab = b.dataset.tab; openConnect(); });
    $("#rotateBtn").onclick = async () => {
      if (!confirm("Reset the key? Every connected AI will need the new URL.")) return;
      connect = await api("POST", "/api/rotate-key"); openConnect(); toast("Key reset");
    };
  }

  function exportICS() {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const escI = s => String(s).replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
    const ev = subs.map(s => {
      const d = parseISO(s.start), day = d.getDate();
      let rule = s.cycle === "weekly" ? "FREQ=WEEKLY" : s.cycle === "yearly" ? "FREQ=YEARLY" : "FREQ=MONTHLY";
      if (s.cycle === "monthly" && day > 28) rule += `;BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1`;
      return ["BEGIN:VEVENT", `UID:${s.id}@subcal`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${s.start.replace(/-/g, "")}`,
        `RRULE:${rule}`, `SUMMARY:${escI(`${s.name} · ${money(s.price)}`)}`,
        `DESCRIPTION:${escI(`${s.name}${s.plan ? " " + s.plan : ""} renews (${money(s.price)} ${s.cycle}).${s.url ? "\n" + s.url : ""}`)}`,
        ...(s.url ? [`URL:${s.url}`] : []), "TRANSP:TRANSPARENT",
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escI(s.name + " renews tomorrow")}`, "TRIGGER:-P1D", "END:VALARM", "END:VEVENT"].join("\r\n");
    });
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Subscriptions//Calendar//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Subscriptions", ...ev, "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "subscriptions.ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Calendar file downloaded");
  }

  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2400);
  }

  // ---------- events ----------
  stack.addEventListener("click", e => { const c = e.target.closest(".cell"); if (c) openDay(c.dataset.date); });
  $("#upList").addEventListener("click", e => { const r = e.target.closest(".row"); if (r) openDay(r.dataset.date); });
  $("#upList").addEventListener("keydown", e => { const r = e.target.closest(".row"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openDay(r.dataset.date); } });
  $("#review").addEventListener("click", async e => {
    if (e.target.closest("[data-connect]")) return openConnect();
    if (e.target.closest("[data-addnew]")) return openForm(null);
    const t = e.target.closest("[data-keep],[data-reject],[data-keepall]"); if (!t) return;
    try {
      if (t.dataset.keep) await api("PUT", `/api/subs/${t.dataset.keep}`, { reviewed: true });
      else if (t.dataset.reject) { const s = subs.find(x => x.id === t.dataset.reject); await api("DELETE", `/api/subs/${t.dataset.reject}`); toast(`${s ? s.name : "Subscription"} removed`); }
      else for (const s of subs.filter(x => !x.reviewed)) await api("PUT", `/api/subs/${s.id}`, { reviewed: true });
      await refresh(true);
    } catch (err) { toast(err.message); }
  });
  body.addEventListener("click", async e => {
    const cp = e.target.closest("[data-copy]");
    if (cp) {
      try { await navigator.clipboard.writeText(cp.dataset.copy); } catch {
        const ta = document.createElement("textarea"); ta.value = cp.dataset.copy; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
      }
      const old = cp.textContent; cp.textContent = "Copied"; setTimeout(() => cp.textContent = old, 1200);
      return;
    }
    const t = e.target.closest("[data-edit],[data-add],[data-close],[data-delete]");
    if (!t) return;
    if (t.dataset.edit) openForm(subs.find(s => s.id === t.dataset.edit));
    else if (t.dataset.add) openForm(null, t.dataset.add);
    else if ("close" in t.dataset) closeSheet();
    else if (t.dataset.delete) {
      const s = subs.find(x => x.id === t.dataset.delete);
      if (s && confirm(`Delete ${s.name}?`)) {
        try { await api("DELETE", `/api/subs/${s.id}`); await refresh(true); closeSheet(); toast(`${s.name} deleted`); } catch (err) { toast(err.message); }
      }
    }
  });
  $("#addBtn").onclick = () => openForm(null);
  $("#infoBtn").onclick = openInfo;
  $("#connectBtn").onclick = openConnect;
  $("#sortBtn").onclick = () => { sortMode = { date: "price", price: "name", name: "date" }[sortMode]; renderList(); };

  // ---------- passcode ----------
  const authEl = $("#auth");
  let started = false;
  function showAuth(setup) {
    authEl.hidden = false;
    authEl.innerHTML = `<form class="auth-card" id="authForm" autocomplete="on">
      <img src="icon.svg" alt="" width="56" height="56">
      <h2>${setup ? "Create a passcode" : "Welcome back"}</h2>
      <p>${setup ? "You'll use it to open your subscriptions on any device. Pick something only you know." : "Enter your passcode to open your subscriptions."}</p>
      <input type="text" name="username" value="subscriptions" autocomplete="username" hidden>
      <input id="passcode" name="passcode" type="password" required minlength="4" placeholder="Passcode" autocomplete="${setup ? "new-password" : "current-password"}">
      ${setup ? `<input id="passcode2" type="password" required minlength="4" placeholder="Repeat passcode" autocomplete="new-password">` : ""}
      <div class="auth-error" id="authError" role="alert"></div>
      <button class="btn primary block" type="submit">${setup ? "Create and open" : "Open"}</button>
    </form>`;
    const form = $("#authForm"), errEl = $("#authError");
    setTimeout(() => $("#passcode").focus(), 50);
    form.onsubmit = async e => {
      e.preventDefault();
      const pass = $("#passcode").value;
      if (setup && pass !== $("#passcode2").value) { errEl.textContent = "Passcodes don't match"; return; }
      const r = await fetch(setup ? "/api/auth/setup" : "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ passcode: pass }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 409 && setup) return showAuth(false);
      if (!r.ok) { errEl.textContent = j.error || "Something went wrong"; return; }
      authEl.hidden = true; authEl.innerHTML = "";
      start();
    };
  }
  function start() {
    version = -1; seenIds = null;
    refresh(true);
    api("GET", "/api/catalog").then(c => { CATALOG = c; }).catch(() => {});
    if (started) return;
    started = true;
    setInterval(() => { if (!document.hidden && authEl.hidden) refresh(); }, 4000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && authEl.hidden) refresh(); });
  }
  render();
  fetch("/api/auth").then(r => r.json()).then(a => a.authed ? start() : showAuth(a.setup)).catch(() => showAuth(false));
})();
