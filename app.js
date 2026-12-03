"use strict";
/* ---------- helpers ---------- */
/* Let replaceChildren take lists and skip empty slots (null/false). */
{ const rc = Element.prototype.replaceChildren;
  Element.prototype.replaceChildren = function (...k) { return rc.apply(this, k.flat(Infinity).filter(x => x != null && x !== false)); }; }
const $= (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "for" || k.startsWith("aria-") || k.startsWith("data-") || k === "role") el.setAttribute(k, v === true ? "" : v);
    else if (k in el) { try { el[k] = v; } catch (e) { el.setAttribute(k, v); } }
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
const fmtTime = t => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const isWide = () => matchMedia("(min-width: 900px)").matches;
function toast(msg) {
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t); setTimeout(() => t.remove(), 1800);
}
const canvasBlob = (c, type = "image/png", q) => new Promise(res => c.toBlob(res, type, q));
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/* ---------- drawn tools and icons (fixed artwork, never user content) ---------- */
const T = (body) => `<svg viewBox="0 0 168 22" width="150" height="20" aria-hidden="true">${body}</svg>`;
const ART = {
  pencil: T('<polygon points="20,6 4,11 20,16" fill="#BFAF90"/><polygon points="4,11 10,9 10,13" fill="#3A3A3A"/><rect x="20" y="6" width="124" height="10" fill="#B8973E"/><rect x="20" y="9" width="124" height="1.5" fill="#9C7E2E"/><rect x="144" y="6" width="9" height="10" fill="#8F8F8F"/><rect x="153" y="6" width="11" height="10" rx="2" fill="#B0908D"/>'),
  bluePencil: T('<polygon points="20,6 4,11 20,16" fill="#BFAF90"/><polygon points="4,11 10,9 10,13" fill="#4F7484"/><rect x="20" y="6" width="132" height="10" fill="#7FA3B3"/><rect x="20" y="9" width="132" height="1.5" fill="#6890A1"/><rect x="152" y="6" width="12" height="10" fill="#34505C"/>'),
  redPencil: T('<polygon points="20,6 4,11 20,16" fill="#BFAF90"/><polygon points="4,11 10,9 10,13" fill="#6E3028"/><rect x="20" y="6" width="132" height="10" fill="#9A4136"/><rect x="20" y="9" width="132" height="1.5" fill="#7E3229"/><rect x="152" y="6" width="12" height="10" fill="#5E2A23"/>'),
  nib: T('<polygon points="2,11 22,7 26,11 22,15" fill="#B5B9BD"/><line x1="4" y1="11" x2="22" y2="11" stroke="#555" stroke-width="1"/><rect x="26" y="7" width="12" height="8" fill="#7D8287"/><rect x="38" y="6" width="126" height="10" rx="5" fill="#141110"/>'),
  eraser: T('<path d="M8,12 C8,4 30,3 44,6 C58,9 62,18 46,19 C30,20 8,20 8,12 Z" fill="#7E7E7C"/><path d="M16,10 C24,8 34,9 40,11" stroke="#666664" stroke-width="1.5" fill="none"/>'),
  ruler: T('<rect x="2" y="4" width="162" height="14" fill="rgba(180,205,215,0.45)" stroke="#7FA3B3" stroke-width="1"/><path d="M12,4 v6 M22,4 v4 M32,4 v6 M42,4 v4 M52,4 v6 M62,4 v4 M72,4 v6 M82,4 v4 M92,4 v6 M102,4 v4 M112,4 v6 M122,4 v4 M132,4 v6 M142,4 v4 M152,4 v6" stroke="#34505C" stroke-width="1"/>'),
  brush: T('<path d="M2,11 C10,6 18,5 26,6 L26,16 C18,17 10,16 2,11 Z" fill="#141110"/><rect x="26" y="6" width="16" height="10" fill="#A3A8AC"/><path d="M42,6 L164,8.5 L164,13.5 L42,16 Z" fill="#6E3028"/>'),
  marker: T('<rect x="4" y="8" width="10" height="6" rx="1" fill="#141110"/><rect x="14" y="5" width="22" height="12" fill="#5A5247"/><rect x="36" y="4" width="118" height="14" rx="4" fill="#DCD3C0" stroke="#5A5247" stroke-width="1"/><rect x="136" y="4" width="26" height="14" rx="4" fill="#141110"/>'),
  airbrush: T('<rect x="2" y="9" width="14" height="4" fill="#7D8287"/><rect x="16" y="6" width="40" height="10" rx="5" fill="#A3A8AC" stroke="#5A5247" stroke-width="1"/><rect x="30" y="0" width="12" height="7" rx="2" fill="#5A5247"/><rect x="56" y="8" width="100" height="6" rx="3" fill="#7D8287"/><circle cx="4" cy="11" r="1.2" fill="#DCD3C0"/><circle cx="1" cy="8" r="0.8" fill="#DCD3C0"/><circle cx="1.5" cy="14" r="0.8" fill="#DCD3C0"/>'),
  knife: T('<polygon points="2,11 26,6 26,16" fill="#CDD0D3" stroke="#7D8287" stroke-width="1"/><rect x="26" y="6" width="10" height="10" fill="#7D8287"/><rect x="36" y="6" width="110" height="10" rx="2" fill="#A3A8AC"/><path d="M46,6 v10 M54,6 v10 M62,6 v10 M70,6 v10" stroke="#7D8287" stroke-width="1"/>'),
  undo: '<svg viewBox="0 0 22 18" width="22" height="18" aria-hidden="true"><path d="M8,3 L3,8 L8,13 M3,8 C10,8 17,8 19,15" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
  redo: '<svg viewBox="0 0 22 18" width="22" height="18" aria-hidden="true"><path d="M14,3 L19,8 L14,13 M19,8 C12,8 5,8 3,15" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
  bin: '<svg viewBox="0 0 20 22" width="20" height="22" aria-hidden="true"><path d="M3,6 L17,6 L15,21 L5,21 Z M1,4 L19,4 M7,4 L7,1 L13,1 L13,4" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>',
  shredder: '<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><path d="M3,8 L19,8 L19,12 L3,12 Z M5,12 L5,21 M9,12 L9,21 M13,12 L13,21 M17,12 L17,21 M6,8 L6,2 L16,2 L16,8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/></svg>',
  eyeOpen: '<svg viewBox="0 0 26 18" width="26" height="18" aria-hidden="true"><path d="M2,9 C7,2 19,2 24,9 C19,16 7,16 2,9 Z" stroke="#141110" stroke-width="2" fill="none"/><circle cx="13" cy="9" r="3.5" fill="#141110"/></svg>',
  eyeShut: '<svg viewBox="0 0 26 18" width="26" height="18" aria-hidden="true"><path d="M2,9 C7,2 19,2 24,9 C19,16 7,16 2,9 Z" stroke="#141110" stroke-width="2" fill="none"/><path d="M3,16 L23,2" stroke="#141110" stroke-width="2.2"/></svg>',
  magnifier: '<svg viewBox="0 0 26 26" width="24" height="24" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2.4" fill="none"/><path d="M16,16 L23,23" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>',
};
function art(name) { const s = h("span", { class: "art", "aria-hidden": "true" }); s.innerHTML = ART[name]; return s; }
/* The first picture on the clipboard of a paste, or null (a copied image, or an image file copied in Files). */
function pastedImage(e) {
  const cd = e.clipboardData; if (!cd) return null;
  for (const f of cd.files || []) if (f.type.startsWith("image/")) return f;
  for (const it of cd.items || []) if (it.kind === "file" && it.type.startsWith("image/")) return it.getAsFile();
  return null;
}
/* A steady, small tilt per item, so things look laid down by hand but don't jump around between visits. */
function tilt(id, max) { let n = 0; for (const ch of String(id)) n = (n * 31 + ch.charCodeAt(0)) % 1000; return ((n / 1000) * 2 - 1) * max; }

/* ---------- storage (IndexedDB, with in-memory fallback) ---------- */
/* All apps share laustenfaund.github.io, so every name here starts with "krak-". */
const DB = {
  db: null, mem: false, memKV: new Map(), memBlobs: new Map(),
  async open() {
    if (this.db || this.mem) return;
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open("krak-app", 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("kv"); d.createObjectStore("blobs"); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        setTimeout(() => rej(new Error("timeout")), 4000);
      });
    } catch (e) { this.mem = true; }
  },
  _store(name) { return name === "kv" ? this.memKV : this.memBlobs; },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      const r = fn(t.objectStore(store));
      t.oncomplete = () => res(r && r.result);
      t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  async get(s, k) { if (this.mem) return this._store(s).get(k); return this.tx(s, "readonly", st => st.get(k)); },
  async put(s, k, v) { if (this.mem) { this._store(s).set(k, v); return; } return this.tx(s, "readwrite", st => st.put(v, k)); },
  async del(s, k) { if (this.mem) { this._store(s).delete(k); return; } return this.tx(s, "readwrite", st => st.delete(k)); },
};

/* ---------- state ---------- */
const S = {
  projects: [],   // {id, name, size:{preset,w,h,unit}, created, updated}
  inbox: [],      // {id, created, updated, text, w, h, strokes, hasSketch, hasPhoto}
  draft: null,    // capture in progress: {editingId, w, h, strokes, redo, text, hasPhoto}
  view: "capture", projectId: null,
};
const saveProjects = () => DB.put("kv", "projects", S.projects);
const saveInbox = () => DB.put("kv", "inbox", S.inbox);
let draftTimer = null;
function saveDraftSoon() { clearTimeout(draftTimer); draftTimer = setTimeout(() => { draftTimer = null; DB.put("kv", "draft", S.draft); }, 400); }
function flushDraft() { if (!draftTimer) return Promise.resolve(); clearTimeout(draftTimer); draftTimer = null; return DB.put("kv", "draft", S.draft); }
const newDraft = () => ({ editingId: null, w: 0, h: 0, strokes: [], redo: [], text: "", hasPhoto: false });

/* ---------- page sizes ---------- */
const SIZES = [
  { preset: "us", name: "US comic", w: 6.625, h: 10.25, unit: "in" },
  { preset: "manga", name: "Manga", w: 5.04, h: 7.17, unit: "in" },
  { preset: "webtoon", name: "Webtoon", w: 800, h: 1280, unit: "px", strip: true },
  { preset: "square", name: "Square", w: 8, h: 8, unit: "in" },
  { preset: "custom", name: "Custom", w: 7, h: 10, unit: "in" },
];
const sizeLabel = s => s.preset === "webtoon" ? "Webtoon · vertical strip, 800 px wide"
  : `${(SIZES.find(x => x.preset === s.preset) || {}).name || "Custom"} · ${+s.w.toFixed(3)} × ${+s.h.toFixed(3)} in`;

/* ---------- drawing ---------- */
const PENS = { fine: 2, medium: 4.5, bold: 9 };
const INKS = [
  { id: "ink", color: "#141110", label: "Black ink", lid: "#2A2A2A", pot: "linear-gradient(90deg, #0E0C0B, #2E2A27 40%, #0E0C0B)" },
  { id: "blue", color: "#7FA3B3", label: "Blue pencil", lid: "#34505C", pot: "linear-gradient(90deg, #4F7484, #7FA3B3 40%, #4F7484)" },
  { id: "red", color: "#9A4136", label: "Red", lid: "#4A221D", pot: "linear-gradient(90deg, #5E2A23, #9A4136 40%, #5E2A23)" },
];
const tool = { pen: "medium", ink: "ink", eraser: false };
const strokeWidth = (st, pr) => st.s * (st.e ? 2.4 : 0.35 + 0.9 * pr);
function drawSeg(ctx, st, a, b) {
  ctx.globalCompositeOperation = st.e ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = st.c; ctx.lineCap = ctx.lineJoin = "round";
  if (!b) { ctx.beginPath(); ctx.arc(a[0], a[1], strokeWidth(st, a[2]) / 2, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.lineWidth = strokeWidth(st, (a[2] + b[2]) / 2);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
}
function drawStroke(ctx, st) {
  const p = st.p; if (!p.length) return;
  if (p.length === 1) drawSeg(ctx, st, p[0]);
  for (let i = 1; i < p.length; i++) drawSeg(ctx, st, p[i - 1], p[i]);
  ctx.globalCompositeOperation = "source-over";
}
function drawFit(ctx, img, w, h) {
  const sc = Math.min(w / img.width, h / img.height), dw = img.width * sc, dh = img.height * sc;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
/* Render an item (or draft) at the given scale. bg: paper colour or null for transparent. */
async function renderItem(it, scale, { photo = true, sketch = true, bg = "#ECE6D8", photoImg } = {}) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(it.w * scale)); c.height = Math.max(1, Math.round(it.h * scale));
  const ctx = c.getContext("2d");
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  if (photo && it.hasPhoto) {
    const img = photoImg || await blobImg(await DB.get("blobs", "photo:" + it.id));
    if (img) drawFit(ctx, img, c.width, c.height);
  }
  if (sketch && it.strokes.length) {
    const ink = document.createElement("canvas"); ink.width = c.width; ink.height = c.height;
    const ictx = ink.getContext("2d"); ictx.scale(scale, scale);
    it.strokes.forEach(st => drawStroke(ictx, st));
    ctx.drawImage(ink, 0, 0);
  }
  return c;
}
async function blobImg(blob) {
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  try { return await loadImg(url); } finally { URL.revokeObjectURL(url); }
}
/* Shrink a picked photo so the device doesn't fill up with full-size camera files. */
async function shrinkPhoto(file, max = 2000) {
  const img = await blobImg(file);
  const sc = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, c.width, c.height); // JPEG has no transparency
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return canvasBlob(c, "image/jpeg", 0.88);
}

/* ---------- object URLs for the current screen ---------- */
let screenUrls = [];
function screenUrl(blob) { const u = URL.createObjectURL(blob); screenUrls.push(u); return u; }
function freeScreenUrls() { screenUrls.forEach(u => URL.revokeObjectURL(u)); screenUrls = []; }

/* ---------- routing ---------- */
function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function route() {
  const hsh = location.hash.slice(1);
  if (hsh.startsWith("p/")) { S.view = "project"; S.projectId = hsh.slice(2); }
  else if (hsh.startsWith("k/")) { const [, pid, kid] = hsh.split("/"); S.view = "panel"; S.projectId = pid; S.panelId = kid; }
  else if (hsh.startsWith("g/")) { const [, pid, n] = hsh.split("/"); S.view = "page"; S.projectId = pid; S.pageNo = parseInt(n, 10) || 1; }
  else if (["capture", "inbox", "projects"].includes(hsh)) S.view = hsh;
  else S.view = isWide() ? "projects" : "capture";
  render();
}
window.addEventListener("hashchange", route);

function renderNav() {
  const cur = ["project", "panel", "page"].includes(S.view) ? "projects" : S.view;
  const stamp = (id, label, ink) => h("button", { class: "stamp" + (ink ? " ink" : ""), "aria-current": cur === id ? "page" : null, onclick: () => go("#" + id) }, label);
  $("#nav").replaceChildren(
    stamp("capture", "CAPTURE"),
    stamp("inbox", S.inbox.length ? "INBOX · " + S.inbox.length : "INBOX"),
    stamp("projects", "COMICS", true));
}
let screenCleanup = null;
function render() {
  if (screenCleanup) { screenCleanup(); screenCleanup = null; }
  freeScreenUrls();
  renderNav();
  $("#topActions").replaceChildren();
  const where = $("#where"), n = S.inbox.length;
  const main = $("#main");
  if (S.view === "capture") { where.textContent = "catch the idea before it's gone"; main.replaceChildren(viewCapture()); }
  else if (S.view === "inbox") { where.textContent = n ? `${n} idea${n === 1 ? "" : "s"} on the board` : "the board is empty"; main.replaceChildren(viewInbox()); }
  else if (S.view === "project") { where.textContent = ""; main.replaceChildren(viewProject()); }
  else if (S.view === "panel") { where.textContent = ""; main.replaceChildren(viewPanel()); }
  else if (S.view === "page") { where.textContent = ""; main.replaceChildren(viewPage()); }
  else { where.textContent = "your comics"; main.replaceChildren(viewProjects()); }
  $("#topActions").append(h("button", { class: "link marker", onclick: backupDialog }, "backup"));
  window.scrollTo(0, 0);
}

/* ---------- capture ---------- */
function viewCapture() {
  const d = S.draft;
  const sheet = h("div", { class: "sheet" });
  const bgC = h("canvas", { "aria-hidden": "true" });
  const inkC = h("canvas", { class: "ink", role: "img", "aria-label": "Sketch canvas" });
  sheet.append(bgC, inkC);
  const stage = h("div", { class: "stage" }, sheet);
  let photoImg = null, photoUrl = null, scale = 1, dpr = 1;

  function paintBg() {
    const ctx = bgC.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, bgC.width, bgC.height);
    if (photoImg) drawFit(ctx, photoImg, bgC.width, bgC.height);
  }
  function paintInk() {
    const ctx = inkC.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, inkC.width, inkC.height);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    d.strokes.forEach(st => drawStroke(ctx, st));
  }
  /* The sketch keeps the shape it started with; rotating or resizing just rescales it. */
  function fit() {
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (!cw || !ch) return;
    if (!d.w) { d.w = Math.round(cw - 8); d.h = Math.round(ch - 8); saveDraftSoon(); }
    scale = Math.min((cw - 8) / d.w, (ch - 8) / d.h); dpr = window.devicePixelRatio || 1;
    sheet.style.width = d.w * scale + "px"; sheet.style.height = d.h * scale + "px";
    for (const c of [bgC, inkC]) { c.width = Math.round(d.w * scale * dpr); c.height = Math.round(d.h * scale * dpr); }
    paintBg(); paintInk();
  }

  /* pen input */
  let live = null, activeId = null;
  const pt = e => {
    const r = inkC.getBoundingClientRect();
    const pr = e.pointerType === "mouse" || !e.pressure ? 0.5 : e.pressure;
    return [+((e.clientX - r.left) / r.width * d.w).toFixed(1), +((e.clientY - r.top) / r.height * d.h).toFixed(1), +pr.toFixed(2)];
  };
  inkC.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch") return;   // only the pen (or a mouse) draws; a finger or palm never does
    if (activeId != null || e.button > 0) return;
    activeId = e.pointerId; inkC.setPointerCapture(e.pointerId);
    const ink = INKS.find(i => i.id === tool.ink);
    live = { c: ink.color, s: PENS[tool.pen], e: tool.eraser || undefined, p: [pt(e)] };
    const ctx = inkC.getContext("2d"); ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    drawSeg(ctx, live, live.p[0]); ctx.globalCompositeOperation = "source-over";
    e.preventDefault();
  });
  inkC.addEventListener("pointermove", e => {
    if (!live || e.pointerId !== activeId) return;
    const ctx = inkC.getContext("2d"); ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) {
      const p = pt(ev), last = live.p[live.p.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.6) continue;
      live.p.push(p); drawSeg(ctx, live, last, p);
    }
    ctx.globalCompositeOperation = "source-over";
  });
  const end = e => {
    if (!live || e.pointerId !== activeId) return;
    d.strokes.push(live); d.redo = []; live = null; activeId = null;
    saveDraftSoon(); sync();
  };
  inkC.addEventListener("pointerup", end);
  inkC.addEventListener("pointercancel", end);

  /* the pencil tray */
  const tools = h("aside", { class: "tray", role: "toolbar", "aria-label": "Pencils" });
  const undoB = h("button", { class: "link", "aria-label": "Undo", onclick: () => { if (d.strokes.length) { d.redo.push(d.strokes.pop()); paintInk(); saveDraftSoon(); sync(); } } }, art("undo"), "undo");
  const redoB = h("button", { class: "link", "aria-label": "Redo", onclick: () => { if (d.redo.length) { d.strokes.push(d.redo.pop()); paintInk(); saveDraftSoon(); sync(); } } }, "redo", art("redo"));
  const PENCILS = [["ink", "pencil", "pencil"], ["blue", "bluePencil", "blue pencil"], ["red", "redPencil", "red pencil"]];
  function drawTools() {
    tools.replaceChildren(
      h("span", { class: "tag" }, "PENCILS"),
      PENCILS.map(([ink, a, label]) => h("button", { class: "tool", "aria-pressed": String(!tool.eraser && tool.ink === ink),
        onclick: () => { tool.ink = ink; tool.eraser = false; drawTools(); } }, art(a), label)),
      h("button", { class: "tool", "aria-pressed": String(tool.eraser), onclick: () => { tool.eraser = !tool.eraser; drawTools(); } }, art("eraser"), "eraser"),
      h("div", { class: "part" },
        h("span", { class: "small" }, "line weight"),
        h("div", { class: "weights", role: "radiogroup", "aria-label": "Line weight" },
          Object.keys(PENS).map((k, i) => h("button", { type: "button", class: "dot", role: "radio", "aria-checked": String(tool.pen === k), "aria-label": k,
            onclick: () => { tool.pen = k; drawTools(); } }, h("i", { style: `width:${[4, 9, 15][i]}px;height:${[4, 9, 15][i]}px` })))),
        h("div", { class: "row", style: "gap:0" }, undoB, redoB)));
    sync();
  }

  /* beside the sketchbook: the note card, the photo, and pinning it */
  const text = h("textarea", { id: "capText", placeholder: "write it down…", value: d.text,
    oninput: () => { d.text = text.value; saveDraftSoon(); sync(); } });
  async function setPhoto(f) {
    try {
      const blob = await shrinkPhoto(f);
      await DB.put("blobs", "draft-photo", blob);
      d.hasPhoto = true; photoImg = await blobImg(blob); photoUrl = screenUrl(blob); saveDraftSoon(); paintBg(); sync();
      return true;
    } catch (e) { toast("That picture couldn't be opened."); return false; }
  }
  const photoIn = h("input", { type: "file", accept: "image/*", hidden: true, onchange: () => {
    const f = photoIn.files[0]; photoIn.value = ""; if (f) setPhoto(f);
  } });
  /* Ctrl+V with a picture on the clipboard puts it behind the sketch. Pasting text into the note still works as usual. */
  const onPaste = async e => {
    const f = pastedImage(e); if (!f) return;
    e.preventDefault();
    if (await setPhoto(f)) toast("Photo pasted behind the sketch");
  };
  const photoBox = h("div", { class: "stack", style: "gap:4px" });
  const saveB = h("button", { class: "stamp big", onclick: saveCapture }, d.editingId ? "SAVE CHANGES" : "PIN TO INBOX");
  const clearB = h("button", { class: "link marker", onclick: async () => {
    if (!confirm(d.editingId ? "Stop editing? Changes since you opened it are thrown away." : "Toss this sketch, note and photo?")) return;
    await resetDraft(); render();
  } }, d.editingId ? "stop editing" : "toss it");

  function sync() {
    undoB.disabled = !d.strokes.length; redoB.disabled = !d.redo.length;
    saveB.disabled = !(d.strokes.length || d.text.trim() || d.hasPhoto);
    photoBox.replaceChildren(
      d.hasPhoto
        ? h("button", { class: "polaroid", "aria-label": "Swap the photo", onclick: () => photoIn.click() },
            h("span", { class: "shot" }, photoUrl ? h("img", { src: photoUrl, alt: "" }) : null), h("span", { class: "cap-line" }, "behind the sketch"))
        : h("button", { class: "polaroid empty-shot", onclick: () => photoIn.click() }, h("span", { class: "shot" }, "+ add or paste a photo"), h("span", { class: "cap-line" }, "Ctrl+V pastes one")),
      d.hasPhoto ? h("div", { class: "row", style: "gap:4px" },
        h("button", { class: "link", onclick: () => photoIn.click() }, "swap photo"),
        h("button", { class: "link", onclick: async () => {
          d.hasPhoto = false; photoImg = null; photoUrl = null; await DB.del("blobs", "draft-photo"); saveDraftSoon(); paintBg(); sync();
        } }, "take it off")) : null);
  }

  async function saveCapture() {
    saveB.disabled = true;
    let id = d.editingId || uid();
    const now = Date.now(), old = S.inbox.find(x => x.id === id);
    /* The idea being edited went in the bin meanwhile: keep this version as a new idea, or let it go. */
    if (d.editingId && !old) {
      if (!confirm("This idea was put in the bin while you were editing it.\n\nOK pins your version as a new idea. Cancel throws these changes away.")) {
        await resetDraft(); toast("Changes thrown away"); render(); return;
      }
      d.editingId = null; id = uid();
    }
    const item = { id, created: old ? old.created : now, updated: now, text: d.text.trim(), w: d.w, h: d.h,
      strokes: d.strokes, hasSketch: d.strokes.length > 0, hasPhoto: d.hasPhoto };
    try {
      if (d.hasPhoto) await DB.put("blobs", "photo:" + id, await DB.get("blobs", "draft-photo"));
      else await DB.del("blobs", "photo:" + id);
      if (item.hasSketch || item.hasPhoto) {
        const t = await renderItem(item, Math.min(1, 480 / d.w), { photoImg });
        await DB.put("blobs", "thumb:" + id, await canvasBlob(t, "image/jpeg", 0.85));
      } else await DB.del("blobs", "thumb:" + id);
      if (old) Object.assign(old, item); else S.inbox.unshift(item);
      await saveInbox();
      const wasEdit = !!d.editingId;
      await resetDraft();
      toast(DB.mem ? "Pinned until this tab closes" : wasEdit ? "Saved" : "Pinned to the inbox");
      if (wasEdit) go("#inbox"); else render();
    } catch (e) { saveB.disabled = false; toast("Couldn't save. Try again."); }
  }

  /* the latest ideas, pinned on a cork strip */
  const latest = S.inbox.slice(0, 3);
  const cork = h("aside", { class: "cork", "aria-label": "Latest in the inbox" },
    h("span", { class: "tag", style: "align-self:flex-start" }, S.inbox.length ? "INBOX · " + S.inbox.length : "INBOX"),
    latest.length ? latest.map((it, i) => h("button", { class: "mini", style: `transform:rotate(${tilt(it.id, 2.5)}deg)`, onclick: () => openItem(it) },
      h("span", { class: "pin c" + i, "aria-hidden": "true" }), (it.text || "").split("\n")[0] || "sketch", h("small", null, fmtDate(it.created) + " · " + fmtTime(it.created))))
      : h("span", { class: "small", style: "color:var(--cream-hi)" }, "nothing pinned yet"),
    h("button", { class: "link", style: "align-self:flex-end", onclick: () => go("#inbox") }, "open the inbox →"));

  const onResize = () => fit();
  window.addEventListener("resize", onResize);
  window.addEventListener("paste", onPaste);
  screenCleanup = () => { window.removeEventListener("resize", onResize); window.removeEventListener("paste", onPaste); };
  requestAnimationFrame(async () => {
    if (d.hasPhoto) { const b = await DB.get("blobs", "draft-photo"); if (b) { photoImg = await blobImg(b); photoUrl = screenUrl(b); sync(); } }
    fit();
  });
  drawTools();

  return h("section", { class: "cap", "aria-label": "Capture" },
    tools,
    h("div", { class: "book" }, h("div", { class: "cover", "aria-hidden": "true" }),
      h("div", { class: "spiral", "aria-hidden": "true" }, Array.from({ length: 14 }, () => h("i"))), stage),
    h("div", { class: "cap-side" },
      d.editingId ? h("span", { class: "small", style: "color:var(--cream-hi)" }, "editing an idea from the inbox") : null,
      h("div", { class: "note-card" }, h("label", { class: "lbl", for: "capText" }, "THE IDEA"), text),
      photoBox, photoIn,
      h("div", { class: "row between" }, clearB, saveB)),
    cork);
}
async function resetDraft() {
  S.draft = newDraft();
  await DB.del("blobs", "draft-photo");
  await DB.put("kv", "draft", S.draft);
}

/* ---------- inbox: the cork board ---------- */
function pinnedCard(it, i) {
  const first = (it.text || "").split("\n")[0];
  const when = fmtDate(it.created) + " · " + fmtTime(it.created);
  const style = `transform:rotate(${tilt(it.id, 4)}deg)`;
  const pin = h("span", { class: "pin c" + (i % 3), "aria-hidden": "true" });
  if (it.hasSketch || it.hasPhoto) {
    const thumb = h("span", { class: "thumb" });
    DB.get("blobs", "thumb:" + it.id).then(b => { if (b) thumb.replaceChildren(h("img", { src: screenUrl(b), alt: "" })); });
    return h("button", { class: "pinned", style, onclick: () => openItem(it) }, pin, thumb, h("span", { class: "label" }, first || "sketch", h("small", null, when)));
  }
  return h("button", { class: "pinned text", style, onclick: () => openItem(it) }, pin, h("span", { class: "body" }, it.text), h("small", { style: "display:block; font-size:12px; color:var(--ink-muted)" }, when));
}
function viewInbox() {
  return h("section", { class: "board", "aria-label": "Inbox" },
    S.inbox.length ? S.inbox.map(pinnedCard) : h("span", { class: "note-hint" }, "nothing pinned yet. Ideas you pin in Capture land here."));
}
async function openItem(it) {
  const dlg = $("#dlg");
  const big = h("div", { class: "big" });
  const urls = [];
  if (it.hasSketch || it.hasPhoto) {
    const c = await renderItem(it, Math.min(2, 1400 / it.w));
    const u = URL.createObjectURL(await canvasBlob(c)); urls.push(u);
    big.append(h("img", { src: u, alt: "Saved sketch" }));
  }
  const close = () => dlg.close();
  const first = (it.text || "").split("\n")[0];
  dlg.onclose = () => urls.forEach(u => URL.revokeObjectURL(u));
  dlg.replaceChildren(h("div", { class: "dlg" },
    h("div", { class: "row between", style: "align-items:flex-start" }, h("h2", null, first || "an idea"),
      h("span", { class: "datestamp" }, (fmtDate(it.created) + " · " + fmtTime(it.created)).toUpperCase())),
    big.childElementCount ? big : null,
    it.text ? h("div", { class: "note" }, it.text) : null,
    h("div", { class: "row between" },
      h("div", { class: "row", style: "gap:4px" },
        h("button", { class: "link", onclick: close }, "pin it back"),
        h("button", { class: "link marker", onclick: async () => {
          if (!confirm("Put this idea in the bin? It can't be taken back out.")) return;
          S.inbox = S.inbox.filter(x => x.id !== it.id); await saveInbox();
          for (const k of ["photo:", "thumb:"]) await DB.del("blobs", k + it.id);
          close(); render();
        } }, art("bin"), "into the bin")),
      h("button", { class: "stamp", onclick: async () => {
        const d = S.draft;
        if ((d.strokes.length || d.text.trim() || d.hasPhoto) && !confirm("The sketchbook has unsaved work. Replace it with this idea?")) return;
        S.draft = { editingId: it.id, w: it.w, h: it.h, strokes: JSON.parse(JSON.stringify(it.strokes)), redo: [], text: it.text, hasPhoto: it.hasPhoto };
        if (it.hasPhoto) await DB.put("blobs", "draft-photo", await DB.get("blobs", "photo:" + it.id));
        else await DB.del("blobs", "draft-photo");
        await DB.put("kv", "draft", S.draft);
        close(); go("#capture");
      } }, "BACK TO THE SKETCHBOOK"))));
  dlg.showModal();
}

/* ---------- comics: each one a stack of its pages on the table ---------- */
function pileBox(size) {
  if (size.preset === "webtoon") return { w: 110, h: 280 };
  const r = size.w / size.h;
  let w = 300 * r, hh = 300;
  if (w > 230) { w = 230; hh = 230 / r; }
  return { w: Math.round(w), h: Math.round(hh) };
}
function comicPile(p) {
  const box = pileBox(p.size), n = (p.panels || []).length;
  const top = h("span", { class: "sh top" });
  if (n) DB.get("blobs", "pthumb:" + p.panels[0]).then(b => { if (b) top.replaceChildren(h("img", { src: screenUrl(b), alt: "" })); });
  const kind = (SIZES.find(x => x.preset === p.size.preset) || {}).name || "Custom";
  return h("div", { class: "comic" },
    h("button", { class: "pile", "aria-label": `${p.name}, ${kind}, ${n} panel${n === 1 ? "" : "s"}`, style: `width:${box.w}px; height:${box.h}px; transform:rotate(${tilt(p.id, 3)}deg)`,
      onclick: () => go("#p/" + p.id) },
      h("span", { class: "sh s3" }), h("span", { class: "sh s2" }), h("span", { class: "sh s1" }), top,
      h("span", { class: "tag" }, p.name)),
    h("span", { class: "meta" }, `${kind} · ${n} panel${n === 1 ? "" : "s"}`, h("br"), "edited " + fmtDate(p.updated)));
}
function viewProjects() {
  return h("section", { class: "stacks", "aria-label": "Comics" },
    [...S.projects].sort((a, b) => b.updated - a.updated).map(comicPile),
    h("div", { class: "comic" },
      h("button", { class: "new-comic", onclick: () => projectDialog() }, art("pencil"), "+ start a new comic"),
      h("span", { class: "meta" }, "fresh bristol board")));
}
function projectDialog(p) {
  const dlg = $("#dlg");
  const editing = !!p;
  let size = p ? { ...p.size } : { ...SIZES[0] };
  const name = h("input", { class: "field", id: "pName", value: p ? p.name : "", placeholder: "untitled comic", maxLength: 80 });
  const cw = h("input", { class: "field", type: "number", min: "1", max: "40", step: "0.125", value: size.preset === "custom" ? size.w : 7, "aria-label": "Width in inches" });
  const chh = h("input", { class: "field", type: "number", min: "1", max: "40", step: "0.125", value: size.preset === "custom" ? size.h : 10, "aria-label": "Height in inches" });
  const customRow = h("div", { class: "row" }, h("div", { style: "flex:1" }, h("label", { class: "lbl" }, "WIDTH (IN)"), cw), h("div", { style: "flex:1" }, h("label", { class: "lbl" }, "HEIGHT (IN)"), chh));
  const sizes = h("div", { class: "sizes", role: "radiogroup", "aria-label": "Page size" });
  function drawSizes() {
    sizes.replaceChildren(SIZES.map(s => h("button", { type: "button", class: "size" + (size.preset === s.preset ? " on" : ""), role: "radio", "aria-checked": String(size.preset === s.preset),
      onclick: () => { size = { preset: s.preset, w: s.w, h: s.h, unit: s.unit }; drawSizes(); } },
      h("b", null, s.name), h("span", null, s.preset === "webtoon" ? "vertical strip" : s.preset === "custom" ? "your own size" : `${s.w} × ${s.h} in`))));
    customRow.hidden = size.preset !== "custom";
  }
  drawSizes();
  const submit = async () => {
    if (size.preset === "custom") {
      const w = parseFloat(cw.value), hh = parseFloat(chh.value);
      if (!(w >= 1 && w <= 40 && hh >= 1 && hh <= 40)) { toast("Width and height must be 1–40 inches."); return; }
      size = { preset: "custom", w, h: hh, unit: "in" };
    }
    const now = Date.now(), nm = name.value.trim() || "untitled comic";
    if (editing) Object.assign(p, { name: nm, size, updated: now });
    else { p = { id: uid(), name: nm, size, created: now, updated: now }; S.projects.push(p); }
    await saveProjects(); dlg.close();
    if (editing) render(); else go("#p/" + p.id);
  };
  dlg.onclose = null;
  dlg.replaceChildren(h("form", { class: "dlg", method: "dialog", onsubmit: e => { e.preventDefault(); submit(); } },
    h("h2", null, editing ? "name and page size" : "a new comic"),
    h("div", null, h("label", { class: "lbl", for: "pName" }, "TITLE"), name),
    h("div", null, h("label", { class: "lbl" }, "PAGE SIZE"), sizes),
    customRow,
    h("div", { class: "row end" }, h("button", { type: "button", class: "link", onclick: () => dlg.close() }, "cancel"),
      h("button", { type: "submit", class: "stamp" }, editing ? "SAVE" : "START IT"))));
  dlg.showModal(); name.focus();
}
function viewProject() {
  const p = S.projects.find(x => x.id === S.projectId);
  if (!p) return h("div", { class: "empty" }, "That comic isn't on this device. ", h("button", { class: "link", onclick: () => go("#projects") }, "all comics"));
  $("#where").textContent = p.name;
  const n = (p.panels || []).length;
  return h("div", { class: "stack" },
    h("div", null, h("button", { class: "link", onclick: () => go("#projects") }, "‹ all comics")),
    h("div", { class: "proj" },
      h("div", { class: "stack", style: "flex:0 0 330px; gap:14px" },
        h("div", { class: "folder" }, h("span", { class: "tab" }, p.name),
          h("div", { class: "facts" },
            h("span", null, h("b", null, "size"), " · " + sizeLabel(p.size)),
            h("span", null, h("b", null, "pages"), ` · ${(p.pages || []).length}`),
            h("span", null, h("b", null, "panels"), ` · ${n}`),
            h("span", null, h("b", null, "started"), " · " + fmtDate(p.created)),
            h("span", null, h("b", null, "last edited"), " · " + fmtDate(p.updated)))),
        h("button", { class: "stamp big", style: "align-self:flex-start", onclick: () => go(`#g/${p.id}/1`) }, "OPEN AT THE TABLE"),
        h("div", { class: "row", style: "gap:4px" },
          h("button", { class: "link", onclick: () => projectDialog(p) }, "rename · page size"),
          h("button", { class: "link marker", onclick: async () => {
            if (!confirm(`Shred "${p.name}" and all its panels? This can't be undone.`)) return;
            for (const id of p.panels || []) await deletePanelData(id);
            for (const id of p.pages || []) await deletePageData(id);
            S.projects = S.projects.filter(x => x.id !== p.id); await saveProjects(); go("#projects");
          } }, art("shredder"), "shred it")),
        h("span", { class: "later" }, "beats come in a later phase")),
      h("div", { class: "stack", style: "flex:1 1 520px; min-width:0; gap:26px" }, pagesSection(p), panelsSection(p))));
}

/* ---------- backup (export / import) ---------- */
/* One JSON file: projects, Inbox ideas, and their photos as data URLs. Thumbnails are rebuilt on import. */
const blobToData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function exportBackup() {
  const photos = {}, panels = [], pictures = {}, pages = [];
  for (const it of S.inbox) if (it.hasPhoto) { const b = await DB.get("blobs", "photo:" + it.id); if (b) photos[it.id] = await blobToData(b); }
  for (const p of S.projects) for (const id of p.pages || []) { const pg = await loadPage(id); if (pg) pages.push(pg); }
  for (const p of S.projects) for (const id of p.panels || []) {
    const pn = await loadPanel(id); if (!pn) continue;
    panels.push(pn);
    for (const l of pn.layers) for (const it of l.items) if (it.t === "img") { const b = await DB.get("blobs", "img:" + it.id); if (b) pictures[it.id] = await blobToData(b); }
  }
  const data = { app: "krak", format: 2, exported: Date.now(), projects: S.projects, inbox: S.inbox, photos, panels, pictures, pages };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = h("a", { href: url, download: `krak-backup-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  await DB.put("kv", "lastExport", data.exported);
}
/* A backup file comes from outside the app, so only known fields with the right types are kept. */
const num = (v, a, b) => typeof v === "number" && isFinite(v) && v >= a && v <= b;
function cleanProject(p) {
  if (!p || typeof p.id !== "string" || !p.size || !num(p.size.w, 1, 5000) || !num(p.size.h, 1, 5000)) return null;
  const s = p.size, preset = SIZES.some(x => x.preset === s.preset) ? s.preset : "custom";
  return { id: p.id, name: String(p.name || "Untitled comic").slice(0, 80), size: { preset, w: s.w, h: s.h, unit: s.unit === "px" ? "px" : "in" },
    created: +p.created || Date.now(), updated: +p.updated || Date.now(), panels: Array.isArray(p.panels) ? p.panels.filter(x => typeof x === "string") : [],
    pages: Array.isArray(p.pages) ? p.pages.filter(x => typeof x === "string") : [] };
}
const cleanStrokes = list => list.filter(st => st && typeof st.c === "string" && num(st.s, 0, 400) && Array.isArray(st.p))
  .map(st => ({ c: st.c, s: st.s, e: st.e ? true : undefined, k: ["brush", "pencil", "marker", "spray"].includes(st.k) ? st.k : undefined, p: st.p.filter(q => Array.isArray(q) && q.length === 3 && q.every(n => typeof n === "number" && isFinite(n))) }));
function cleanPanel(pn, projectId) {
  if (!pn || typeof pn.id !== "string" || !num(pn.w, 1, 10000) || !num(pn.h, 1, 10000) || !Array.isArray(pn.layers) || !pn.layers.length) return null;
  const layers = pn.layers.slice(0, MAX_LAYERS).filter(l => l && typeof l.id === "string" && Array.isArray(l.items)).map((l, i) => ({
    id: l.id, name: String(l.name || "Sheet " + (i + 1)).slice(0, 40), visible: l.visible !== false, opacity: num(l.opacity, 0, 1) ? l.opacity : 1, rough: !!l.rough,
    items: l.items.flatMap(it => it && it.t === "img"
      ? (typeof it.id === "string" && ["cx", "cy", "w", "h", "r"].every(k => num(it[k], -1e6, 1e6)) ? [{ t: "img", id: it.id, cx: it.cx, cy: it.cy, w: it.w, h: it.h, r: it.r }] : [])
      : cleanStrokes([it]).map(st => ({ t: "s", ...st }))) }));
  if (!layers.length) return null;
  const ps = pn.persp || {}, mode = [0, 1, 2, 3].includes(ps.mode) ? ps.mode : 0;
  const vps = Array.isArray(ps.vps) ? ps.vps.filter(v => Array.isArray(v) && num(v[0], -1e6, 1e6) && num(v[1], -1e6, 1e6)).slice(0, 3).map(v => [v[0], v[1]]) : [];
  return { id: pn.id, projectId, name: String(pn.name || "Panel").slice(0, 60),
    ratio: Array.isArray(pn.ratio) && num(pn.ratio[0], 0, 1e4) && num(pn.ratio[1], 0, 1e4) ? [pn.ratio[0], pn.ratio[1]] : [pn.w, pn.h], w: pn.w, h: pn.h,
    created: +pn.created || Date.now(), updated: +pn.updated || Date.now(), layers,
    active: layers.some(l => l.id === pn.active) ? pn.active : layers[layers.length - 1].id,
    persp: { mode: vps.length >= mode ? mode : 0, hy: num(ps.hy, -1e6, 1e6) ? ps.hy : pn.h / 2, vps } };
}
function cleanPage(pg, projectId, panelIds) {
  if (!pg || typeof pg.id !== "string" || !Array.isArray(pg.frames)) return null;
  const frames = pg.frames.filter(f => f && typeof f.id === "string" && ["x", "y", "w", "h"].every(k => num(f[k], -1e5, 1e5)) && f.w > 0 && f.h > 0).slice(0, 60).map(f => ({
    id: f.id, x: f.x, y: f.y, w: f.w, h: f.h, panelId: typeof f.panelId === "string" && panelIds.has(f.panelId) ? f.panelId : null,
    px: num(f.px, 0, 100) ? f.px : 50, py: num(f.py, 0, 100) ? f.py : 50, zoom: num(f.zoom, 1, 4) ? f.zoom : 1 }));
  return { id: pg.id, projectId, frames, created: +pg.created || Date.now() };
}
function cleanItem(it) {
  if (!it || typeof it.id !== "string" || !num(it.w, 1, 20000) || !num(it.h, 1, 20000) || !Array.isArray(it.strokes)) return null;
  const strokes = cleanStrokes(it.strokes);
  return { id: it.id, created: +it.created || Date.now(), updated: +it.updated || Date.now(), text: String(it.text || ""), w: it.w, h: it.h,
    strokes, hasSketch: strokes.length > 0, hasPhoto: false };
}
/* Adds what the device doesn't have yet. Nothing already here is replaced or deleted. */
async function importBackup(file) {
  let data = null;
  try { data = JSON.parse(await file.text()); } catch (e) {}
  if (!data || data.app !== "krak" || !Array.isArray(data.projects) || !Array.isArray(data.inbox)) { toast("That isn't a KRAK! backup file."); return; }
  const haveP = new Set(S.projects.map(p => p.id)), haveI = new Set(S.inbox.map(i => i.id));
  let np = 0, ni = 0;
  try {
    const rawPanels = new Map((Array.isArray(data.panels) ? data.panels : []).filter(x => x && typeof x.id === "string").map(x => [x.id, x]));
    const pics = data.pictures && typeof data.pictures === "object" ? data.pictures : {};
    for (const raw of data.projects) {
      const p = cleanProject(raw); if (!p || haveP.has(p.id)) continue;
      const kept = [];
      for (const id of p.panels) {
        const pn = cleanPanel(rawPanels.get(id), p.id); if (!pn || await loadPanel(pn.id)) continue;
        for (const l of pn.layers) for (const it of l.items) if (it.t === "img") {
          const src = pics[it.id];
          if (typeof src === "string" && src.startsWith("data:image/")) { try { await DB.put("blobs", "img:" + it.id, await (await fetch(src)).blob()); } catch (e) {} }
        }
        await savePanel(pn); kept.push(pn.id);
      }
      p.panels = kept;
      const rawPages = new Map((Array.isArray(data.pages) ? data.pages : []).filter(x => x && typeof x.id === "string").map(x => [x.id, x]));
      const keptPanels = new Set(kept), keptPages = [];
      for (const id of p.pages) { const pg = cleanPage(rawPages.get(id), p.id, keptPanels); if (!pg || await loadPage(pg.id)) continue; await savePage(pg); keptPages.push(pg.id); }
      p.pages = keptPages;
      S.projects.push(p); haveP.add(p.id); np++;
    }
    for (const raw of data.inbox) {
      const it = cleanItem(raw); if (!it || haveI.has(it.id)) continue;
      const src = data.photos && data.photos[it.id];
      if (typeof src === "string" && src.startsWith("data:image/")) {
        try { await DB.put("blobs", "photo:" + it.id, await (await fetch(src)).blob()); it.hasPhoto = true; } catch (e) {}
      }
      if (it.hasSketch || it.hasPhoto) {
        try { await DB.put("blobs", "thumb:" + it.id, await canvasBlob(await renderItem(it, Math.min(1, 480 / it.w)), "image/jpeg", 0.85)); } catch (e) {}
      }
      S.inbox.push(it); haveI.add(it.id); ni++;
    }
    S.inbox.sort((a, b) => b.created - a.created);
    await saveProjects(); await saveInbox();
  } catch (e) { toast("Couldn't finish the import. Try again."); render(); return; }
  toast(np || ni ? `Added ${np} comic${np === 1 ? "" : "s"} and ${ni} idea${ni === 1 ? "" : "s"}` : "Nothing new in that backup");
  render();
}
async function backupDialog() {
  const dlg = $("#dlg");
  const last = await DB.get("kv", "lastExport");
  const fileIn = h("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: async () => {
    const f = fileIn.files[0]; fileIn.value = ""; if (!f) return;
    dlg.close(); await importBackup(f);
  } });
  const exportB = h("button", { class: "stamp", onclick: async () => {
    exportB.disabled = true;
    try { await exportBackup(); dlg.close(); toast("Backup file saved"); } catch (e) { exportB.disabled = false; toast("Couldn't export. Try again."); }
  } }, "EXPORT");
  dlg.onclose = null;
  dlg.replaceChildren(h("div", { class: "dlg" },
    h("div", { class: "row between" }, h("h2", null, "backup"), h("button", { class: "link", onclick: () => dlg.close() }, "close")),
    h("p", { style: "margin:0" }, "KRAK! keeps everything in this browser only. Export saves your comics, panels and inbox ideas, with photos, to one file. Import adds what a backup file has that this device doesn't; nothing here is replaced or deleted. Unsaved sketchbook work isn't included."),
    h("p", { class: "muted", style: "margin:0" }, "Last export from this device: " + (last ? fmtDate(last) + " · " + fmtTime(last) : "never")),
    fileIn,
    h("div", { class: "row end" }, h("button", { class: "link", onclick: () => fileIn.click() }, "import a backup…"), exportB)));
  dlg.showModal();
}

/* ---------- one tab at a time ---------- */
/* Two open tabs would each save their own copy over the other's. So a second tab asks first, and the tab
   that hands over saves what it has and steps aside. */
const TAB = { id: uid(), ch: "BroadcastChannel" in window ? new BroadcastChannel("krak-tab") : null, active: false };
function tabCover(msg, button, onclick) {
  let el = $("#tabCover");
  if (!el) { el = h("div", { id: "tabCover", class: "tab-cover", role: "alertdialog", "aria-modal": "true" }); document.body.append(el); }
  el.replaceChildren(h("div", { class: "tab-card" }, h("h2", null, "KRAK! is open in another tab"), h("p", null, msg), h("button", { class: "stamp", onclick }, button)));
}
function claimTab() {
  if (!TAB.ch) { TAB.active = true; return Promise.resolve(); }
  TAB.ch.onmessage = async e => {
    const m = e.data || {};
    if (m.from === TAB.id) return;
    if (m.t === "hello" && TAB.active) TAB.ch.postMessage({ t: "here", from: TAB.id });
    if (m.t === "takeover" && TAB.active) {
      TAB.active = false;
      if (screenCleanup) { screenCleanup(); screenCleanup = null; }
      await flushDraft();
      TAB.ch.postMessage({ t: "released", from: TAB.id });
      tabCover("Your work here was saved, and KRAK! carries on in the other tab.", "USE IT HERE INSTEAD", () => location.reload());
    }
  };
  return new Promise(resolve => {
    let answered = false;
    const listen = e => { if ((e.data || {}).t === "here") answered = true; };
    TAB.ch.addEventListener("message", listen);
    TAB.ch.postMessage({ t: "hello", from: TAB.id });
    setTimeout(() => {
      TAB.ch.removeEventListener("message", listen);
      if (!answered) { TAB.active = true; resolve(); return; }
      tabCover("Using two tabs at once could lose work, so KRAK! runs in one at a time.", "TAKE OVER HERE", () => {
        const done = () => { TAB.ch.removeEventListener("message", got); clearTimeout(t); $("#tabCover").remove(); TAB.active = true; resolve(); };
        const got = e => { if ((e.data || {}).t === "released") done(); };
        TAB.ch.addEventListener("message", got);
        TAB.ch.postMessage({ t: "takeover", from: TAB.id });
        const t = setTimeout(done, 1500);   // the other tab was closed or stuck: carry on anyway
      });
    }, 350);
  });
}

/* ---------- start ---------- */
(async function start() {
  await DB.open();
  await claimTab();
  $("#storageWarn").hidden = !DB.mem;
  S.projects = (await DB.get("kv", "projects")) || [];
  S.inbox = (await DB.get("kv", "inbox")) || [];
  S.draft = (await DB.get("kv", "draft")) || newDraft();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  route();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js").catch(() => {});
})();
