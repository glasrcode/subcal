(() => {
  const STORE = "subcal.v1";
  const SESSION_URL = "https://app.devin.ai/sessions/64500b4922954b10bd6dcbb34c6e99e7";
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const DOW = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

  const PRESETS = [
    { name: "ChatGPT", plan: "Plus", price: 20, url: "https://chatgpt.com", ai: true },
    { name: "Claude", plan: "Pro", price: 20, url: "https://claude.ai", ai: true },
    { name: "Gemini", plan: "Google AI Pro", price: 19.99, url: "https://gemini.google.com", ai: true },
    { name: "Perplexity", plan: "Pro", price: 20, url: "https://www.perplexity.ai", ai: true },
    { name: "Grok", plan: "SuperGrok", price: 30, url: "https://grok.com", ai: true },
    { name: "Cursor", plan: "Pro", price: 20, url: "https://cursor.com", ai: true },
    { name: "GitHub Copilot", plan: "Pro", price: 10, url: "https://github.com/features/copilot", ai: true },
    { name: "Midjourney", plan: "Basic", price: 10, url: "https://www.midjourney.com", ai: true },
    { name: "Spotify", plan: "Premium", price: 12.99, url: "https://open.spotify.com" },
    { name: "Netflix", plan: "Standard", price: 17.99, url: "https://www.netflix.com" },
    { name: "YouTube Premium", plan: "Individual", price: 13.99, url: "https://www.youtube.com" },
    { name: "Notion", plan: "Plus", price: 12, url: "https://www.notion.so" },
    { name: "Figma", plan: "Professional", price: 16, url: "https://www.figma.com" },
    { name: "Dropbox", plan: "Plus", price: 11.99, url: "https://www.dropbox.com" },
    { name: "iCloud+", plan: "50 GB", price: 0.99, url: "https://www.icloud.com" },
  ];
  const AI_HOSTS = new Set(PRESETS.filter(p => p.ai).map(p => host(p.url)));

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
  function seed() {
    const t = today(), y = t.getFullYear(), m = t.getMonth();
    const on = d => iso(new Date(y, m - 2, d));
    const pick = n => PRESETS.find(p => p.name === n);
    const mk = (n, d, extra = {}) => ({ id: uid(), cycle: "monthly", ...pick(n), start: on(d), ...extra });
    return [
      mk("ChatGPT", 3), mk("Claude", 9), mk("Gemini", 14), mk("Cursor", 14),
      mk("Spotify", 18), mk("Figma", 21), mk("Notion", 2, { cycle: "yearly", price: 96, start: iso(new Date(y, m + 1, 2)) }),
      mk("Netflix", 28), mk("Perplexity", 25),
    ].map(({ ai, ...s }) => s);
  }
  let subs;
  try { subs = JSON.parse(localStorage.getItem(STORE)); } catch { subs = null; }
  if (!Array.isArray(subs)) { subs = seed(); save(); }
  function save() { localStorage.setItem(STORE, JSON.stringify(subs)); }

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
        <div><div class="name">${esc(x.sub.name)}</div><div class="sub">${relDay(x.date)}</div></div>
        <div class="price">${money(x.sub.price)}${x.sub.cycle !== "monthly" ? `<small>${x.sub.cycle === "yearly" ? "per year" : "per week"}</small>` : ""}</div>
      </li>`).join("") : `<li class="empty">Nothing else due this month</li>`;
  }

  function render() {
    stack.innerHTML = renderPage(view.y, view.m);
    renderHeader();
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
  function openSheet(html) {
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
          <div><div class="name">${esc(x.sub.name)}</div><div class="sub">${esc([x.sub.plan, cycleLabel(x.sub.cycle)].filter(Boolean).join(" · "))}${h ? ` · ${esc(h)}` : ""}</div></div>
          <div class="price">${money(x.sub.price)}<small>${x.sub.cycle === "yearly" ? "per year" : x.sub.cycle === "weekly" ? "per week" : "per month"}</small></div>
        </div>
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

  function openForm(sub, dateStr) {
    const isNew = !sub;
    const s = sub || { id: uid(), name: "", plan: "", price: "", cycle: "monthly", start: dateStr || iso(T), url: "" };
    openSheet(`
      <div class="sheet-head"><div><h3>${isNew ? "Add subscription" : "Edit subscription"}</h3>
      <div class="meta">${isNew ? "Pick a preset or fill in your own" : esc(s.name)}</div></div></div>
      ${isNew ? `<div class="presets-label">AI assistants &amp; popular apps</div>
      <div class="presets">${PRESETS.map((p, i) => `<button type="button" class="preset" data-preset="${i}">${logo(p, "lg")}<span>${esc(p.name)}</span></button>`).join("")}</div>` : ""}
      <form class="form" id="subForm" autocomplete="off">
        <div class="field"><label for="f-name">Name</label><input id="f-name" name="name" required value="${esc(s.name)}" placeholder="e.g. ChatGPT"></div>
        <div class="grid2">
          <div class="field"><label for="f-price">Price (USD)</label><input id="f-price" name="price" type="number" step="0.01" min="0" required value="${esc(s.price)}" placeholder="20.00" inputmode="decimal"></div>
          <div class="field"><label for="f-cycle">Billing</label><select id="f-cycle" name="cycle">
            ${["monthly", "yearly", "weekly"].map(c => `<option value="${c}" ${s.cycle === c ? "selected" : ""}>${cycleLabel(c)}</option>`).join("")}</select></div>
        </div>
        <div class="grid2">
          <div class="field"><label for="f-start">Billing date</label><input id="f-start" name="start" type="date" required value="${esc(s.start)}"></div>
          <div class="field"><label for="f-plan">Plan</label><input id="f-plan" name="plan" value="${esc(s.plan)}" placeholder="e.g. Pro"></div>
        </div>
        <div class="field"><label for="f-url">Website or app link</label><input id="f-url" name="url" value="${esc(s.url)}" placeholder="chatgpt.com" inputmode="url"></div>
        <div class="form-actions">
          ${isNew ? `<button type="button" class="btn ghost" data-close>Cancel</button>` : `<button type="button" class="btn danger" data-delete="${s.id}">Delete</button>`}
          <button type="submit" class="btn primary">${isNew ? "Add" : "Save"}</button>
        </div>
      </form>`);
    const form = $("#subForm");
    body.querySelectorAll("[data-preset]").forEach(b => b.onclick = () => {
      const p = PRESETS[b.dataset.preset];
      body.querySelectorAll(".preset").forEach(x => x.classList.toggle("on", x === b));
      form.name.value = p.name; form.price.value = p.price; form.plan.value = p.plan; form.url.value = p.url; form.cycle.value = "monthly";
    });
    form.onsubmit = e => {
      e.preventDefault();
      const f = new FormData(form);
      const rec = { id: s.id, name: f.get("name").trim(), plan: f.get("plan").trim(), price: Math.round(parseFloat(f.get("price")) * 100) / 100,
        cycle: f.get("cycle"), start: f.get("start"), url: normUrl(f.get("url")) };
      const idx = subs.findIndex(x => x.id === s.id);
      if (idx >= 0) subs[idx] = rec; else subs.push(rec);
      save();
      const nd = nextDue(rec) || parseISO(rec.start);
      view = { y: nd.getFullYear(), m: nd.getMonth() };
      render();
      closeSheet();
      toast(`${rec.name} ${isNew ? "added" : "saved"} · next charge ${MONTHS[nd.getMonth()].slice(0, 3)} ${nd.getDate()}`);
    };
  }

  function openInfo() {
    const monthly = subs.reduce((a, s) => a + perMonth(s), 0);
    const ai = subs.filter(s => AI_HOSTS.has(host(s.url)));
    const aiMonthly = ai.reduce((a, s) => a + perMonth(s), 0);
    const priciest = [...subs].sort((a, b) => perMonth(b) - perMonth(a))[0];
    openSheet(`
      <div class="sheet-head"><div><h3>Summary</h3><div class="meta">${subs.length} active subscription${subs.length === 1 ? "" : "s"}</div></div></div>
      <div class="stats">
        <div class="stat"><b>${money(monthly)}</b><span>Per month</span></div>
        <div class="stat"><b>${money(monthly * 12)}</b><span>Per year</span></div>
        <div class="stat"><b>${money(aiMonthly)}</b><span>AI tools / month (${ai.length})</span></div>
        <div class="stat"><b>${priciest ? esc(priciest.name) : "—"}</b><span>Most expensive</span></div>
      </div>
      <div class="stack-actions">
        <button class="btn primary block" id="icsBtn">Add all to my calendar (.ics)</button>
        <button class="btn ghost block" id="resetBtn">Reset to demo data</button>
      </div>
      <p class="footnote">Subscriptions are saved in this browser. The .ics file adds recurring billing reminders to Google, Apple or Outlook Calendar.<br><a href="${SESSION_URL}" target="_blank" rel="noopener">Request changes</a></p>`);
    $("#icsBtn").onclick = exportICS;
    $("#resetBtn").onclick = () => { if (confirm("Replace your subscriptions with the demo set?")) { subs = seed(); save(); view = { y: T.getFullYear(), m: T.getMonth() }; render(); closeSheet(); } };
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
  body.addEventListener("click", e => {
    const t = e.target.closest("[data-edit],[data-add],[data-close],[data-delete]");
    if (!t) return;
    if (t.dataset.edit) openForm(subs.find(s => s.id === t.dataset.edit));
    else if (t.dataset.add) openForm(null, t.dataset.add);
    else if ("close" in t.dataset) closeSheet();
    else if (t.dataset.delete) {
      const s = subs.find(x => x.id === t.dataset.delete);
      if (s && confirm(`Delete ${s.name}?`)) { subs = subs.filter(x => x !== s); save(); render(); closeSheet(); toast(`${s.name} deleted`); }
    }
  });
  $("#addBtn").onclick = () => openForm(null);
  $("#infoBtn").onclick = openInfo;
  $("#sortBtn").onclick = () => { sortMode = { date: "price", price: "name", name: "date" }[sortMode]; renderList(); };

  render();
})();
