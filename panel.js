"use strict";
/* ---------- panels: the drawing engine ---------- */
/* A panel is its own small project: a shape (aspect ratio) and 1–4 layers in that shape.
   Everything is stored in panel units: the long side is PANEL_LONG units.
   Layers are listed bottom first (index 0 is the bottom). A layer holds strokes and pictures, in drawing order.
   This file loads before app.js and only uses app.js names inside functions. */
const PANEL_LONG = 2400, MAX_LAYERS = 4, ROUGH_INK = "#7FA3B3", PAPER = "#E8E2D4";
const SHAPES = [
  { id: "square", name: "Square", w: 1, h: 1 },
  { id: "4x3", name: "Landscape", w: 4, h: 3 },
  { id: "3x4", name: "Portrait", w: 3, h: 4 },
  { id: "16x9", name: "Wide", w: 16, h: 9 },
  { id: "2x1", name: "Panorama", w: 2, h: 1 },
  { id: "1x2", name: "Tall", w: 1, h: 2 },
  { id: "3x1", name: "Strip", w: 3, h: 1 },
  { id: "custom", name: "Custom", w: 5, h: 4 },
];
const unitsFor = (rw, rh) => rw >= rh ? { w: PANEL_LONG, h: Math.round(PANEL_LONG * rh / rw) } : { w: Math.round(PANEL_LONG * rw / rh), h: PANEL_LONG };
const ratioLabel = pn => `${+pn.ratio[0].toFixed(2)} : ${+pn.ratio[1].toFixed(2)}`;
const newLayer = n => ({ id: uid(), name: "Sheet " + n, visible: true, opacity: 1, rough: false, items: [] });
const panelKey = id => "panel:" + id;
const loadPanel = id => DB.get("kv", panelKey(id));
const savePanel = pn => DB.put("kv", panelKey(pn.id), pn);
async function deletePanelData(id) {
  const pn = await loadPanel(id);
  if (pn) for (const l of pn.layers) for (const it of l.items) if (it.t === "img") await DB.del("blobs", "img:" + it.id);
  await DB.del("blobs", "pthumb:" + id); await DB.del("blobs", "flat:" + id); await DB.del("kv", panelKey(id));
}
async function createPanel(p, rw, rh, name) {
  const u = unitsFor(rw, rh), now = Date.now(), first = newLayer(1);
  const pn = { id: uid(), projectId: p.id, name, ratio: [rw, rh], w: u.w, h: u.h, created: now, updated: now,
    layers: [first], active: first.id, persp: { mode: 0, hy: Math.round(u.h / 2), vps: [] } };
  await savePanel(pn);
  p.panels = [...(p.panels || []), pn.id]; p.updated = now; await saveProjects();
  return pn;
}

/* ---------- the flattened panel: what goes on a page ---------- */
/* Every visible sheet except rough ones, on paper. The layered panel is always kept, so it can still be fixed;
   the flat image is remade whenever the panel editor closes. */
/* ---------- applicators: how a stroke is laid down ---------- */
/* A stroke's k says which: nib (older strokes have none), brush, pencil, marker or spray. Erasing always uses the nib's shape. */
const APPLICATORS = [
  { k: "nib", art: "nib", label: "nib pen" }, { k: "brush", art: "brush", label: "brush" }, { k: "pencil", art: "pencil", label: "pencil" },
  { k: "marker", art: "marker", label: "marker" }, { k: "spray", art: "airbrush", label: "airbrush" },
];
function penWidth(st, pr) {
  const s = st.s;
  if (st.e) return s * (0.6 + 0.4 * pr);
  if (st.k === "brush") return s * (0.08 + 1.5 * pr * pr);   // hair-thin when light, fat when pressed
  if (st.k === "pencil") return s * (0.55 + 0.35 * pr);
  if (st.k === "marker" || st.k === "spray") return s;
  return s * (0.25 + 0.95 * pr);
}
/* Marker and pencil are see-through, so each stroke is drawn as one path: it doesn't darken where it crosses itself. */
const wholePath = st => !st.e && (st.k === "marker" || st.k === "pencil");
const rnd = n => { const x = Math.sin(n) * 43758.5453; return x - Math.floor(x); };
const grains = new Map();
function pencilGrain(color) {
  if (grains.has(color)) return grains.get(color);
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64);
  for (let i = 0; i < 4096; i++) d.data[i * 4 + 3] = rnd(i * 1.7 + 3) > 0.32 ? Math.round(150 + 105 * rnd(i * 3.1)) : 0;
  x.putImageData(d, 0, 0);
  const pat = x.createPattern(c, "repeat"); grains.set(color, pat); return pat;
}
function sprayAt(ctx, st, color, q, prev) {
  ctx.fillStyle = color; ctx.globalAlpha = 0.28;
  const R = st.s * (0.35 + 0.65 * q[2]), n = Math.round(6 + 20 * q[2]), dot = Math.max(0.6, st.s * 0.035);
  const steps = prev ? Math.max(1, Math.ceil(Math.hypot(q[0] - prev[0], q[1] - prev[1]) / Math.max(1, R * 0.5))) : 1;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps, cx = prev ? prev[0] + (q[0] - prev[0]) * t : q[0], cy = prev ? prev[1] + (q[1] - prev[1]) * t : q[1], seed = cx * 12.9898 + cy * 78.233;
    for (let j = 0; j < n; j++) {
      const ang = rnd(seed + j) * Math.PI * 2, rad = R * Math.sqrt(rnd(seed + j * 1.37 + 5));
      ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, dot, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
/* One piece of a stroke, for the applicators that can be laid down as the pen moves. */
function paintSeg(ctx, st, color, a, b) {
  ctx.globalCompositeOperation = st.e ? "destination-out" : "source-over";
  if (!st.e && st.k === "spray") { sprayAt(ctx, st, color, b, a); return; }
  ctx.strokeStyle = ctx.fillStyle = color; ctx.lineCap = ctx.lineJoin = "round";
  if (!a) { ctx.beginPath(); ctx.arc(b[0], b[1], penWidth(st, b[2]) / 2, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.lineWidth = penWidth(st, (a[2] + b[2]) / 2);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
}
function paintStroke(ctx, st, color) {
  const p = st.p; if (!p.length) return;
  if (wholePath(st)) {
    ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = st.k === "marker" ? 0.55 : 0.85;
    ctx.strokeStyle = ctx.fillStyle = st.k === "pencil" ? pencilGrain(color) : color; ctx.lineCap = ctx.lineJoin = "round";
    const w = penWidth(st, p.reduce((m, q) => m + q[2], 0) / p.length);
    if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], w / 2, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.stroke(); }
    ctx.restore(); return;
  }
  p.forEach((q, i) => paintSeg(ctx, st, color, i ? p[i - 1] : null, q));
  ctx.globalCompositeOperation = "source-over";
}
async function renderPanelFlat(pn, maxLong = 1600) {
  const sc = Math.min(1, maxLong / Math.max(pn.w, pn.h));
  const c = document.createElement("canvas"); c.width = Math.round(pn.w * sc); c.height = Math.round(pn.h * sc);
  const ctx = c.getContext("2d"); ctx.fillStyle = PAPER; ctx.fillRect(0, 0, c.width, c.height);
  for (const l of pn.layers) {
    if (!l.visible || l.rough) continue;
    const lc = document.createElement("canvas"); lc.width = c.width; lc.height = c.height;
    const lx = lc.getContext("2d"); lx.scale(sc, sc);
    for (const it of l.items) {
      if (it.t !== "img") { paintStroke(lx, it, it.c); continue; }
      const b = await DB.get("blobs", "img:" + it.id); if (!b) continue;
      const bmp = await createImageBitmap(b);
      lx.globalCompositeOperation = "source-over"; lx.save(); lx.translate(it.cx, it.cy); lx.rotate(it.r); lx.drawImage(bmp, -it.w / 2, -it.h / 2, it.w, it.h); lx.restore();
    }
    ctx.globalAlpha = l.opacity; ctx.drawImage(lc, 0, 0); ctx.globalAlpha = 1;
  }
  return c;
}
async function saveFlat(pn) { await DB.put("blobs", "flat:" + pn.id, await canvasBlob(await renderPanelFlat(pn), "image/jpeg", 0.9)); }
async function getFlat(id) {
  let b = await DB.get("blobs", "flat:" + id);
  if (!b) { const pn = await loadPanel(id); if (!pn) return null; await saveFlat(pn); b = await DB.get("blobs", "flat:" + id); }
  return b;
}
/* Where the panel editor's back link goes: the page it was opened from, else the comic. */
function panelBack(p) { const r = S.returnTo; S.returnTo = null; go(r || "#p/" + p.id); }
/* Tool settings carry over from panel to panel. */
const PT = { tool: "pen", kind: "nib", size: { nib: 8, brush: 14, pencil: 5, marker: 22, spray: 40, eraser: 40 }, ink: "ink", custom: [], smooth: 3, snap: false };
/* The ink in use: one of the three jars, or a mixed colour (#rrggbb). */
const inkColor = () => { const i = INKS.find(x => x.id === PT.ink); return i ? i.color : /^#[0-9a-f]{6}$/i.test(PT.ink) ? PT.ink : INKS[0].color; };
const sizeKey = () => PT.tool === "eraser" ? "eraser" : PT.kind;

/* Keep PNG/WebP/GIF as PNG (line art often has transparency); photos as JPEG. */
async function shrinkPicture(file, max) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (sc === 1 && /^image\/(png|jpeg)$/.test(file.type)) return file;
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return file.type === "image/jpeg" ? canvasBlob(c, "image/jpeg", 0.9) : canvasBlob(c, "image/png");
}

/* ---------- panel list and new-panel dialog (on the project page) ---------- */
function panelsSection(p) {
  const ids = p.panels || [];
  return h("section", { class: "loose", "aria-label": "Loose panels" },
    h("div", { class: "row", style: "gap:16px" }, h("h2", null, "loose panels"), h("span", { class: "small muted" }, "each has its own shape and up to 4 sheets")),
    h("div", { class: "loose-grid" }, ids.map(id => panelCard(p, id)),
      h("button", { class: "new-panel", onclick: () => newPanelDialog(p) }, "+ new loose panel")));
}
function panelCard(p, id) {
  const thumb = h("span", { class: "thumb", "data-pthumb": id }), label = h("span", { class: "label" }, "…");
  loadPanel(id).then(pn => {
    if (!pn) { label.textContent = "missing panel"; return; }
    label.textContent = pn.name + " · " + ratioLabel(pn); thumb.style.aspectRatio = pn.w + " / " + pn.h;
  });
  DB.get("blobs", "pthumb:" + id).then(b => { if (b) thumb.replaceChildren(h("img", { src: screenUrl(b), alt: "" })); });
  return h("button", { class: "panel-card", style: `transform:rotate(${tilt(id, 2.5)}deg)`, onclick: () => go(`#k/${p.id}/${id}`) },
    h("span", { class: "tape", "aria-hidden": "true" }), thumb, label);
}
function newPanelDialog(p) {
  const dlg = $("#dlg");
  let shape = SHAPES[0];
  const n = (p.panels || []).length + 1;
  const name = h("input", { class: "field", id: "pnName", placeholder: "Panel " + n, maxLength: 60 });
  const cw = h("input", { class: "field", type: "number", min: "0.1", max: "100", step: "0.1", value: "5", "aria-label": "Width" });
  const chh = h("input", { class: "field", type: "number", min: "0.1", max: "100", step: "0.1", value: "4", "aria-label": "Height" });
  const customRow = h("div", { class: "row" }, h("div", { style: "flex:1" }, h("label", { class: "lbl" }, "Width"), cw), h("div", { style: "flex:1" }, h("label", { class: "lbl" }, "Height"), chh));
  const shapes = h("div", { class: "sizes", role: "radiogroup", "aria-label": "Panel shape" });
  function drawShapes() {
    shapes.replaceChildren(SHAPES.map(s => h("button", { type: "button", class: "size" + (shape.id === s.id ? " on" : ""), role: "radio", "aria-checked": String(shape.id === s.id),
      onclick: () => { shape = s; drawShapes(); } }, h("b", null, s.name), h("span", null, s.id === "custom" ? "Any ratio" : `${s.w} : ${s.h}`))));
    customRow.hidden = shape.id !== "custom";
  }
  drawShapes();
  const submit = async () => {
    let rw = shape.w, rh = shape.h;
    if (shape.id === "custom") {
      rw = parseFloat(cw.value); rh = parseFloat(chh.value);
      if (!(rw > 0 && rh > 0 && rw / rh <= 10 && rh / rw <= 10)) { toast("Use two numbers above 0; the long side can be up to 10 × the short side."); return; }
    }
    let pn;
    try { pn = await createPanel(p, rw, rh, name.value.trim() || "Panel " + n); }
    catch (e) { toast("Couldn't create the panel. Try again."); return; }
    dlg.close(); go(`#k/${p.id}/${pn.id}`);
  };
  dlg.onclose = null;
  dlg.replaceChildren(h("form", { class: "dlg", method: "dialog", onsubmit: e => { e.preventDefault(); submit(); } },
    h("h2", null, "a new loose panel"),
    h("div", null, h("label", { class: "lbl", for: "pnName" }, "NAME"), name),
    h("div", null, h("label", { class: "lbl" }, "SHAPE"), shapes),
    customRow,
    h("p", { class: "muted", style: "margin:0" }, "The shape is fixed once the panel is made."),
    h("div", { class: "row end" }, h("button", { type: "button", class: "link", onclick: () => dlg.close() }, "cancel"),
      h("button", { type: "submit", class: "stamp" }, "CUT IT"))));
  dlg.showModal(); name.focus();
}

/* ---------- panel editor ---------- */
function viewPanel() {
  const p = S.projects.find(x => x.id === S.projectId);
  const sec = h("section", { class: "ped", "aria-label": "Panel" }, h("div", { class: "empty" }, "Opening panel…"));
  if (!p) { sec.replaceChildren(h("div", { class: "empty" }, "That project isn't on this device.")); return sec; }
  let alive = true, cleanup = null;
  screenCleanup = () => { alive = false; if (cleanup) cleanup(); };
  loadPanel(S.panelId).then(pn => {
    if (!alive) return;
    if (!pn) sec.replaceChildren(h("div", { class: "empty" }, "That panel isn't on this device. ", h("button", { class: "btn small", onclick: () => go("#p/" + p.id) }, "Back to project")));
    else cleanup = panelEditor(sec, p, pn);
  }).catch(() => sec.replaceChildren(h("div", { class: "empty" }, "That panel couldn't be opened.")));
  return sec;
}

function panelEditor(sec, p, pn) {
  const layerC = new Map();        // layer id -> canvas in panel units
  const imgs = new Map();          // picture id -> ImageBitmap, or "loading"
  const touched = new Set();       // every picture seen this visit, for clean-up on close
  const toPaint = new Set();       // layers to repaint on the next frame
  let undo = [], redo = [];
  let view = { s: 1, ox: 0, oy: 0 }, fitS = 1, dpr = 1, sw = 0, sh = 0, fitted = false;
  let dirty = true, raf = 0, saveT = 0, deleted = false;
  let act = null, sel = null, hover = null, spaceDown = false;
  const touches = new Map();
  for (const l of pn.layers) for (const it of l.items) if (it.t === "img") touched.add(it.id);

  const cv = h("canvas", { class: "pcv", tabindex: "0", role: "img", "aria-label": "Panel: " + pn.name });
  const stage = h("div", { class: "pstage" }, cv);
  const tools = h("aside", { class: "tray", role: "toolbar", "aria-label": "Drawing tools" });
  const layersBox = h("aside", { class: "sheets", "aria-label": "Sheets (layers)" });
  const onSheet = h("span", { class: "small" });
  const title = h("span", { class: "tag", style: "font-size:19px; max-width:40vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap" }, pn.name);

  const activeLayer = () => pn.layers.find(l => l.id === pn.active) || pn.layers[pn.layers.length - 1];
  const kick = () => { dirty = true; if (!raf) raf = requestAnimationFrame(frame); };
  const scr = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const toU = sp => [(sp[0] - view.ox) / view.s, (sp[1] - view.oy) / view.s];
  const toS = u => [view.ox + u[0] * view.s, view.oy + u[1] * view.s];
  const pres = e => e.pointerType === "pen" && e.pressure ? e.pressure : 0.5;

  /* ----- layer canvases ----- */
  function layerCanvas(l) {
    let c = layerC.get(l.id);
    if (!c) { c = document.createElement("canvas"); c.width = pn.w; c.height = pn.h; layerC.set(l.id, c); }
    return c;
  }
  const seg = (ctx, l, st, a, b) => paintSeg(ctx, st, l.rough ? ROUGH_INK : st.c, a, b);
  const drawStroke = (ctx, l, st) => paintStroke(ctx, st, l.rough ? ROUGH_INK : st.c);
  function drawPicture(ctx, it, bmp) {
    ctx.globalCompositeOperation = "source-over";
    ctx.save(); ctx.translate(it.cx, it.cy); ctx.rotate(it.r); ctx.drawImage(bmp, -it.w / 2, -it.h / 2, it.w, it.h); ctx.restore();
  }
  function paintLayer(l) {
    const c = layerCanvas(l), ctx = c.getContext("2d");
    ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, c.width, c.height);
    for (const it of l.items) {
      if (it.t !== "img") { drawStroke(ctx, l, it); continue; }
      const b = imgs.get(it.id);
      if (b && b !== "loading") drawPicture(ctx, it, b); else loadPicture(it.id);
    }
    kick();
  }
  const paintAll = () => pn.layers.forEach(paintLayer);
  function loadPicture(id) {
    if (imgs.has(id)) return;
    imgs.set(id, "loading");
    DB.get("blobs", "img:" + id).then(b => b ? createImageBitmap(b) : null).then(bmp => {
      if (!bmp) return;
      imgs.set(id, bmp);
      for (const l of pn.layers) if (l.items.some(x => x.id === id)) toPaint.add(l);
      kick();
    }).catch(() => {});
  }

  /* ----- drawing the view ----- */
  function frame() {
    raf = 0;
    if (toPaint.size) { const ls = [...toPaint]; toPaint.clear(); ls.forEach(paintLayer); }
    if (!dirty) return;
    dirty = false;
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, sw, sh);
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
    ctx.fillStyle = PAPER; ctx.fillRect(view.ox, view.oy, pn.w * view.s, pn.h * view.s); ctx.restore();
    ctx.save(); ctx.translate(view.ox, view.oy); ctx.scale(view.s, view.s);
    ctx.beginPath(); ctx.rect(0, 0, pn.w, pn.h); ctx.clip();
    ctx.imageSmoothingQuality = "high";
    for (const l of pn.layers) if (l.visible) { ctx.globalAlpha = l.opacity; ctx.drawImage(layerCanvas(l), 0, 0); }
    ctx.globalAlpha = 1;
    if (act && act.kind === "draw" && act.preview && act.st.p.length) {
      const st = act.st, pv = { ...st, c: st.e ? "rgba(120,120,120,.5)" : st.c, e: undefined };
      drawStroke(ctx, act.l.rough && !st.e ? act.l : { rough: false }, pv);
    }
    if (pn.persp.mode) drawGuides(ctx);
    ctx.restore();
    ctx.lineWidth = 4; ctx.strokeStyle = "#141110"; ctx.strokeRect(view.ox - 2, view.oy - 2, pn.w * view.s + 4, pn.h * view.s + 4);
    if (PT.tool === "guides" && pn.persp.mode) drawGuideHandles(ctx);
    if (PT.tool === "move" && sel) drawSelection(ctx);
    if (hover && (PT.tool === "pen" || PT.tool === "eraser") && !spaceDown && (!act || act.kind === "draw")) {
      /* A dark ring with a light core, plus four ticks outside it, so it shows on paper, ink and the table alike. */
      const er = PT.tool === "eraser", w = er ? PT.size.eraser : penWidth({ s: PT.size[PT.kind], k: PT.kind }, 0.6);
      const r = Math.max(3, w / 2 * view.s), [x, y] = hover;
      const ring = (lw, col) => {
        ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.setLineDash(er ? [5, 4] : []);
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + dx * (r + 4), y + dy * (r + 4)); ctx.lineTo(x + dx * (r + 13), y + dy * (r + 13)); } ctx.stroke();
      };
      ctx.lineCap = "round"; ring(5, "rgba(10,8,7,.9)"); ring(2, "#F0E8D6");
      if (!er) { ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fillStyle = "#F0E8D6"; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fillStyle = activeLayer().rough ? ROUGH_INK : inkColor(); ctx.fill(); }
    }
  }

  /* ----- perspective guides ----- */
  const RAYS = 36;
  function defaultVps(mode) {
    const hy = pn.persp.hy, d = [[pn.w / 2, hy]];
    if (mode >= 2) { d[0] = [-0.3 * pn.w, hy]; d[1] = [1.3 * pn.w, hy]; }
    if (mode >= 3) d[2] = [pn.w / 2, 2.2 * pn.h];
    return d;
  }
  function setPersp(mode) {
    pushUndo();
    const old = pn.persp.vps, d = defaultVps(mode);
    if (old.length === mode) for (let i = 0; i < mode; i++) d[i] = old[i];
    pn.persp.mode = mode; pn.persp.vps = mode ? d : [];
    if (mode && PT.tool !== "guides") PT.tool = "guides";
    if (mode) showPins();
    drawTools(); changed();
  }
  function drawGuides(ctx) {
    const { mode, vps, hy } = pn.persp, far = PANEL_LONG * 6;
    ctx.lineWidth = 1.2 / view.s; ctx.strokeStyle = "rgba(95,135,152,.45)";
    ctx.beginPath();
    for (const v of vps.slice(0, mode)) for (let i = 0; i < RAYS; i++) {
      const a = i / RAYS * Math.PI * 2; ctx.moveTo(v[0], v[1]); ctx.lineTo(v[0] + Math.cos(a) * far, v[1] + Math.sin(a) * far);
    }
    ctx.stroke();
    ctx.lineWidth = 2 / view.s; ctx.strokeStyle = "rgba(95,135,152,.9)"; ctx.setLineDash([10 / view.s, 6 / view.s]);
    ctx.beginPath(); ctx.moveTo(-far, hy); ctx.lineTo(far, hy); ctx.stroke();
  }
  /* Vanishing points are pushpins stuck in the table. */
  function drawGuideHandles(ctx) {
    pn.persp.vps.slice(0, pn.persp.mode).forEach((v, i) => {
      const [x, y] = toS(v);
      ctx.beginPath(); ctx.ellipse(x + 5, y + 10, 12, 5, 0, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fillStyle = "#8E3B32"; ctx.fill();
      ctx.beginPath(); ctx.arc(x - 4, y - 4, 4, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,240,220,.45)"; ctx.fill();
      ctx.fillStyle = "#EDE5D3"; ctx.font = "15px Bangers, Impact, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), x, y + 1);
    });
  }
  function guideHit(sp) {
    const vps = pn.persp.vps.slice(0, pn.persp.mode);
    for (let i = vps.length - 1; i >= 0; i--) { const s = toS(vps[i]); if (Math.hypot(s[0] - sp[0], s[1] - sp[1]) < 14) return { vp: i }; }
    if (Math.abs(toS([0, pn.persp.hy])[1] - sp[1]) < 8) return { hz: true };
    return null;
  }
  /* Directions a snapped line may take from its start point. */
  function snapDirs(at) {
    const m = pn.persp.mode, d = [];
    for (const v of pn.persp.vps.slice(0, m)) { const dx = v[0] - at[0], dy = v[1] - at[1], L = Math.hypot(dx, dy); if (L > 1) d.push([dx / L, dy / L]); }
    if (m <= 1) d.push([1, 0]);
    if (m <= 2) d.push([0, 1]);
    return d;
  }

  /* ----- pictures: selection and handles ----- */
  const selItem = () => sel && activeLayer().items.find(x => x.id === sel && x.t === "img");
  function corners(it) {
    const c = Math.cos(it.r), s = Math.sin(it.r), hw = it.w / 2, hh = it.h / 2;
    return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => toS([it.cx + x * c - y * s, it.cy + x * s + y * c]));
  }
  function rotHandle(it) {
    const k = corners(it), mid = [(k[0][0] + k[1][0]) / 2, (k[0][1] + k[1][1]) / 2];
    return [mid[0] + Math.sin(it.r) * 28, mid[1] - Math.cos(it.r) * 28];
  }
  function inside(it, u) {
    const dx = u[0] - it.cx, dy = u[1] - it.cy, c = Math.cos(-it.r), s = Math.sin(-it.r);
    return Math.abs(dx * c - dy * s) <= it.w / 2 && Math.abs(dx * s + dy * c) <= it.h / 2;
  }
  function drawSelection(ctx) {
    const it = selItem(); if (!it) return;
    const k = corners(it), rh = rotHandle(it), top = [(k[0][0] + k[1][0]) / 2, (k[0][1] + k[1][1]) / 2];
    ctx.lineWidth = 1.5; ctx.strokeStyle = "#8E3B32"; ctx.setLineDash([6, 4]);
    ctx.beginPath(); k.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(rh[0], rh[1]); ctx.stroke();
    ctx.fillStyle = "#EDE5D3";
    for (const q of k) { ctx.fillRect(q[0] - 6, q[1] - 6, 12, 12); ctx.strokeRect(q[0] - 6, q[1] - 6, 12, 12); }
    ctx.beginPath(); ctx.arc(rh[0], rh[1], 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  function grab(l, it, kind, sp, u, id) {
    pushUndo();
    const c = { ...it }; l.items[l.items.indexOf(it)] = c;
    const cs = toS([it.cx, it.cy]);
    act = { kind, id, l, it: c, o: { ...it }, u0: u, sp0: sp, cs, a0: Math.atan2(sp[1] - cs[1], sp[0] - cs[0]), d0: Math.hypot(sp[0] - cs[0], sp[1] - cs[1]) || 1 };
  }

  /* ----- strokes ----- */
  function put(a, q) {
    q = [+q[0].toFixed(1), +q[1].toFixed(1), +q[2].toFixed(2)];
    const src = a.snap ? a.raw : a.st.p, last = src[src.length - 1];
    if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.8) return;
    if (a.snap) { a.raw.push(q); resnap(a); kick(); return; }
    a.st.p.push(q);
    if (!a.preview) seg(layerCanvas(a.l).getContext("2d"), a.l, a.st, last || null, q);
    kick();
  }
  function feed(a, u, pr) {
    const f = 1 - PT.smooth * 0.088;
    a.sm[0] += (u[0] - a.sm[0]) * f; a.sm[1] += (u[1] - a.sm[1]) * f;
    a.lastRaw = u; a.lastPr = pr;
    put(a, [a.sm[0], a.sm[1], pr]);
  }
  function resnap(a) {
    const r = a.raw, s = r[0], last = r[r.length - 1];
    if (!a.dir) {
      const dx = last[0] - s[0], dy = last[1] - s[1], L = Math.hypot(dx, dy);
      if (L * view.s < 12) { a.st.p = r.slice(); return; }
      let bv = -1;
      for (const d of snapDirs(s)) { const v = Math.abs(dx * d[0] + dy * d[1]) / L; if (v > bv) { bv = v; a.dir = d; } }
    }
    const d = a.dir;
    a.st.p = r.map(q => { const t = (q[0] - s[0]) * d[0] + (q[1] - s[1]) * d[1]; return [+(s[0] + d[0] * t).toFixed(1), +(s[1] + d[1] * t).toFixed(1), q[2]]; });
  }
  function startStroke(e, u, eraser) {
    const l = activeLayer();
    if (!l.visible) { toast("This sheet is hidden. Show it to draw on it."); return false; }
    pushUndo();
    const st = { t: "s", c: inkColor(), s: eraser ? PT.size.eraser : PT.size[PT.kind], e: eraser || undefined, k: eraser || PT.kind === "nib" ? undefined : PT.kind, p: [] };
    const snap = PT.snap && !eraser;
    act = { kind: "draw", id: e.pointerId, l, sm: u.slice(), raw: [], dir: null, snap, preview: snap || wholePath(st), st };
    feed(act, u, pres(e));
    return true;
  }
  function endStroke(a) {
    if (PT.smooth && a.lastRaw) for (let i = 1; i <= 4; i++) {
      const t = i / 4; put(a, [a.sm[0] + (a.lastRaw[0] - a.sm[0]) * t, a.sm[1] + (a.lastRaw[1] - a.sm[1]) * t, a.lastPr]);
    }
    if (a.preview) drawStroke(layerCanvas(a.l).getContext("2d"), a.l, a.st);
    if (a.st.p.length) { a.l.items.push(a.st); changed(); } else { undo.pop(); syncBtns(); }
  }

  /* ----- view: fit, zoom, pan ----- */
  function fit() {
    fitS = Math.min((sw - 32) / pn.w, (sh - 32) / pn.h);
    view = { s: fitS, ox: (sw - pn.w * fitS) / 2, oy: (sh - pn.h * fitS) / 2 }; kick();
  }
  /* Zoom out just enough that the panel and every vanishing point are in view. */
  function showPins() {
    const pts = [[0, 0], [pn.w, pn.h], ...pn.persp.vps.slice(0, pn.persp.mode)];
    const x0 = Math.min(...pts.map(q => q[0])), x1 = Math.max(...pts.map(q => q[0])), y0 = Math.min(...pts.map(q => q[1])), y1 = Math.max(...pts.map(q => q[1]));
    const s = Math.min(view.s, (sw - 80) / (x1 - x0), (sh - 80) / (y1 - y0));
    if (s >= view.s && x0 * view.s + view.ox >= 30 && x1 * view.s + view.ox <= sw - 30 && y0 * view.s + view.oy >= 30 && y1 * view.s + view.oy <= sh - 30) return;
    view = { s, ox: (sw - (x1 + x0) * s) / 2, oy: (sh - (y1 + y0) * s) / 2 }; kick();
  }
  function zoomAt(sp, f) {
    const s = clamp(view.s * f, fitS * 0.15, fitS * 8); f = s / view.s;
    view.ox = sp[0] - (sp[0] - view.ox) * f; view.oy = sp[1] - (sp[1] - view.oy) * f; view.s = s; kick();
  }
  const resizeObs = new ResizeObserver(() => {
    const w = stage.clientWidth, hh = stage.clientHeight; if (!w || !hh) return;
    const was = [sw, sh]; sw = w; sh = hh; dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr);
    if (!fitted) { fitted = true; fit(); }
    else { view.ox += (sw - was[0]) / 2; view.oy += (sh - was[1]) / 2; fitS = Math.min((sw - 32) / pn.w, (sh - 32) / pn.h); kick(); }
  });

  /* ----- pointer input: pen and mouse draw; fingers only pan and zoom ----- */
  cv.addEventListener("pointerdown", e => {
    cv.focus({ preventScroll: true });
    if (e.pointerType === "touch") { touches.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); e.preventDefault(); return; }
    if (act) return;
    const sp = scr(e), u = toU(sp);
    const eraserEnd = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32));
    if (e.button === 1 || (spaceDown && !eraserEnd)) act = { kind: "pan", id: e.pointerId, last: sp };
    else if (e.button !== 0 && !eraserEnd) return;
    else if (eraserEnd || PT.tool === "pen" || PT.tool === "eraser") { if (!startStroke(e, u, eraserEnd || PT.tool === "eraser")) return; }
    else if (PT.tool === "guides") {
      const g = pn.persp.mode && guideHit(sp); if (!g) return;
      pushUndo(); act = { kind: "guide", id: e.pointerId, g };
    } else if (PT.tool === "move") {
      const l = activeLayer(), cur = selItem();
      if (cur) {
        const k = corners(cur), rh = rotHandle(cur);
        if (Math.hypot(rh[0] - sp[0], rh[1] - sp[1]) < 12) grab(l, cur, "rotate", sp, u, e.pointerId);
        else if (k.some(q => Math.abs(q[0] - sp[0]) < 10 && Math.abs(q[1] - sp[1]) < 10)) grab(l, cur, "scale", sp, u, e.pointerId);
      }
      if (!act) {
        const hit = [...l.items].reverse().find(x => x.t === "img" && inside(x, u));
        sel = hit ? hit.id : null; drawTools();
        if (hit) grab(l, hit, "move", sp, u, e.pointerId);
      }
      kick();
      if (!act) return;
    }
    cv.setPointerCapture(e.pointerId); e.preventDefault();
  });
  cv.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") { touchMove(e); return; }
    const sp = scr(e);
    hover = sp;
    if (!act) { if (PT.tool === "pen" || PT.tool === "eraser") kick(); return; }
    if (e.pointerId !== act.id) return;
    if (act.kind === "draw") { for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) feed(act, toU(scr(ev)), pres(ev)); return; }
    if (act.kind === "pan") { view.ox += sp[0] - act.last[0]; view.oy += sp[1] - act.last[1]; act.last = sp; kick(); return; }
    if (act.kind === "guide") {
      const u = toU(sp), lim = (v, n) => clamp(v, -3 * n, 4 * n), ps = pn.persp;
      if (act.g.hz || act.g.vp < 2) {
        const y = lim(u[1], pn.h); ps.hy = y; ps.vps.forEach((v, i) => { if (i < 2) v[1] = y; });
        if (act.g.vp != null) ps.vps[act.g.vp][0] = lim(u[0], pn.w);
      } else ps.vps[2] = [lim(u[0], pn.w), lim(u[1], pn.h)];
      kick(); return;
    }
    const it = act.it, o = act.o;
    if (act.kind === "move") { const u = toU(sp); it.cx = o.cx + u[0] - act.u0[0]; it.cy = o.cy + u[1] - act.u0[1]; }
    else if (act.kind === "scale") { const f = Math.hypot(sp[0] - act.cs[0], sp[1] - act.cs[1]) / act.d0; it.w = Math.max(20, o.w * f); it.h = o.h * it.w / o.w; }
    else if (act.kind === "rotate") it.r = o.r + Math.atan2(sp[1] - act.cs[1], sp[0] - act.cs[0]) - act.a0;
    toPaint.add(act.l); kick();
  });
  const endPointer = e => {
    if (e.pointerType === "touch") { touches.delete(e.pointerId); return; }
    if (!act || e.pointerId !== act.id) return;
    const a = act; act = null;
    if (a.kind === "draw") endStroke(a);
    else if (a.kind !== "pan") changed();
    kick();
  };
  cv.addEventListener("pointerup", endPointer);
  cv.addEventListener("pointercancel", endPointer);
  cv.addEventListener("pointerleave", e => { if (e.pointerType !== "touch" && !act) { hover = null; kick(); } });
  function touchMove(e) {
    const prev = touches.get(e.pointerId); if (!prev) return;
    const others = [...touches.entries()].filter(([id]) => id !== e.pointerId).map(([, v]) => v);
    const now = [e.clientX, e.clientY]; touches.set(e.pointerId, now);
    if (!others.length) { view.ox += now[0] - prev[0]; view.oy += now[1] - prev[1]; kick(); return; }
    const o = others[0], r = cv.getBoundingClientRect();
    const c0 = [(prev[0] + o[0]) / 2, (prev[1] + o[1]) / 2], c1 = [(now[0] + o[0]) / 2, (now[1] + o[1]) / 2];
    const d0 = Math.hypot(prev[0] - o[0], prev[1] - o[1]) || 1, d1 = Math.hypot(now[0] - o[0], now[1] - o[1]);
    view.ox += c1[0] - c0[0]; view.oy += c1[1] - c0[1];
    zoomAt([c1[0] - r.left, c1[1] - r.top], d1 / d0);
  }
  cv.addEventListener("wheel", e => {
    e.preventDefault();
    if (e.ctrlKey) zoomAt(scr(e), Math.exp(-e.deltaY * 0.01));   // trackpad pinch arrives as ctrl + wheel
    else { view.ox -= e.deltaX; view.oy -= e.deltaY; kick(); }
  }, { passive: false });

  /* ----- keyboard shortcuts ----- */
  const center = () => [sw / 2, sh / 2];
  function onKey(e) {
    if ($("#dlg").open || (e.target.closest && e.target.closest("input, textarea, select"))) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === "z") { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (mod && k === "y") { e.preventDefault(); doRedo(); }
    else if (mod && (k === "=" || k === "+")) { e.preventDefault(); zoomAt(center(), 1.25); }
    else if (mod && k === "-") { e.preventDefault(); zoomAt(center(), 0.8); }
    else if (mod && k === "0") { e.preventDefault(); fit(); }
    else if (mod || e.altKey) return;
    else if (k === " ") { e.preventDefault(); if (!spaceDown) { spaceDown = true; cv.style.cursor = "grab"; kick(); } }
    else if (k === "b" || k === "p") setTool("pen");
    else if (k === "e") setTool(PT.tool === "eraser" ? "pen" : "eraser");
    else if (k === "v") setTool("move");
    else if (k === "g") setTool("guides");
    else if (k === "s") { PT.snap = !PT.snap; drawTools(); toast(PT.snap ? "Snap on" : "Snap off"); }
    else if (k >= "1" && k <= "5") { PT.tool = "pen"; PT.kind = APPLICATORS[+k - 1].k; sel = null; drawTools(); kick(); }
    else if (k === "[" || k === "]") { const t = sizeKey(); PT.size[t] = clamp(Math.round(PT.size[t] * (k === "]" ? 1.25 : 0.8)) || 1, 1, 200); drawTools(); kick(); }
    else if ((k === "delete" || k === "backspace") && PT.tool === "move" && selItem()) { e.preventDefault(); deleteSelected(); }
    else if (k === "?") shortcutsDialog();
  }
  function onKeyUp(e) { if (e.key === " ") { spaceDown = false; cv.style.cursor = ""; kick(); } }
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);

  /* ----- undo / redo: snapshots of the layer list (items are never changed in place) ----- */
  const snap = () => ({ layers: pn.layers.map(l => ({ ...l, items: l.items.slice() })), active: pn.active, persp: JSON.parse(JSON.stringify(pn.persp)) });
  function pushUndo() { undo.push(snap()); if (undo.length > 100) undo.shift(); redo = []; syncBtns(); }
  function restore(s) {
    pn.layers = s.layers.map(l => ({ ...l, items: l.items.slice() })); pn.active = s.active; pn.persp = JSON.parse(JSON.stringify(s.persp));
    if (!selItem()) sel = null;
    paintAll(); drawLayers(); drawTools(); changed();
  }
  function doUndo() { if (act || !undo.length) return; redo.push(snap()); restore(undo.pop()); }
  function doRedo() { if (act || !redo.length) return; undo.push(snap()); restore(redo.pop()); }

  /* ----- saving ----- */
  function changed() { syncBtns(); kick(); clearTimeout(saveT); saveT = setTimeout(flush, 700); }
  async function flush() {
    clearTimeout(saveT); if (deleted) return;
    pn.updated = Date.now();
    try { await savePanel(pn); } catch (e) { toast("Couldn't save the panel."); }
  }
  async function saveThumb() {
    const sc = Math.min(1, 480 / Math.max(pn.w, pn.h)), c = document.createElement("canvas");
    c.width = Math.round(pn.w * sc); c.height = Math.round(pn.h * sc);
    const ctx = c.getContext("2d"); ctx.fillStyle = PAPER; ctx.fillRect(0, 0, c.width, c.height);
    for (const l of pn.layers) if (l.visible) { ctx.globalAlpha = l.opacity; ctx.drawImage(layerCanvas(l), 0, 0, c.width, c.height); }
    const b = await canvasBlob(c, "image/jpeg", 0.85);
    await DB.put("blobs", "pthumb:" + pn.id, b);
    /* The project page may already be showing; give its card the new picture. */
    const slot = document.querySelector(`[data-pthumb="${pn.id}"]`);
    if (slot) slot.replaceChildren(h("img", { src: screenUrl(b), alt: "" }));
  }

  /* ----- tools ----- */
  function setTool(t) { PT.tool = t; if (t !== "move") sel = null; drawTools(); kick(); }
  function deleteSelected() {
    const l = activeLayer(); pushUndo();
    l.items = l.items.filter(x => x.id !== sel); sel = null; paintLayer(l); drawTools(); changed();
  }
  const undoB = h("button", { class: "link", title: "Undo (Ctrl+Z)", "aria-label": "Undo", onclick: doUndo }, art("undo"), "undo");
  const redoB = h("button", { class: "link", title: "Redo (Ctrl+Shift+Z)", "aria-label": "Redo", onclick: doRedo }, "redo", art("redo"));
  function syncBtns() { undoB.disabled = !undo.length; redoB.disabled = !redo.length; }
  const picIn = h("input", { type: "file", accept: "image/*", hidden: true, onchange: () => {
    const f = picIn.files[0]; picIn.value = ""; if (f) addPicture(f);
  } });
  /* Ctrl+V with a picture on the clipboard adds it to the selected sheet, ready to move. */
  const onPaste = e => {
    if ($("#dlg").open || (e.target.closest && e.target.closest("input, textarea"))) return;
    const f = pastedImage(e); if (!f) return;
    e.preventDefault(); addPicture(f);
  };
  window.addEventListener("paste", onPaste);
  async function addPicture(f) {
    const l = activeLayer();
    if (!l.visible) { toast("This sheet is hidden. Show it to add a picture."); return; }
    try {
      const blob = await shrinkPicture(f, PANEL_LONG), bmp = await createImageBitmap(blob), id = uid();
      await DB.put("blobs", "img:" + id, blob);
      imgs.set(id, bmp); touched.add(id);
      const sc = Math.min(pn.w * 0.8 / bmp.width, pn.h * 0.8 / bmp.height);
      pushUndo();
      l.items.push({ t: "img", id, cx: pn.w / 2, cy: pn.h / 2, w: Math.round(bmp.width * sc), h: Math.round(bmp.height * sc), r: 0 });
      paintLayer(l); PT.tool = "move"; sel = id; drawTools(); changed();
    } catch (e) { toast("That picture couldn't be opened."); }
  }
  /* The three jars, the colours you've mixed (the last 8), and a jar to mix a new one. */
  const mixIn = h("input", { type: "color", hidden: true, onchange: () => {
    const c = mixIn.value.toLowerCase();
    PT.custom = [c, ...PT.custom.filter(x => x !== c)].slice(0, 8); PT.ink = c;
    DB.put("kv", "inks", PT.custom).catch(() => {}); drawTools(); kick();
  } });
  function inkJars() {
    const jar = (label, pressed, lid, pot, onclick) => h("button", { class: "jar", title: label, "aria-label": label, "aria-pressed": String(pressed), onclick },
      h("span", { class: "lid", style: `background:${lid}` }), h("span", { class: "pot", style: `background:${pot}` }));
    const mixed = PT.custom.includes(PT.ink);
    return h("div", { class: "stack", style: "gap:4px" },
      h("div", { class: "jars", style: "flex-wrap:wrap" },
        INKS.map(i => jar(i.label, PT.ink === i.id, i.lid, i.pot, () => { PT.ink = i.id; drawTools(); kick(); })),
        PT.custom.map(c => jar("Mixed colour " + c, PT.ink === c, "#2A2522", `linear-gradient(90deg, rgba(0,0,0,.25), transparent 40%, rgba(0,0,0,.25)), ${c}`, () => { PT.ink = c; drawTools(); kick(); })),
        h("button", { class: "jar", title: "Mix a new colour", "aria-label": "Mix a new colour", onclick: () => { mixIn.value = /^#/.test(PT.ink) ? PT.ink : "#7a4a2a"; mixIn.click(); } },
          h("span", { class: "lid", style: "background:#2A2522" }), h("span", { class: "pot", style: "background:conic-gradient(#9A4136, #B8973E, #6B7A3A, #4F7484, #6B4E7A, #9A4136); display:flex; align-items:center; justify-content:center; color:#F0E8D6; font-size:20px; line-height:1" }, "+"))),
      mixed ? h("button", { class: "link", style: "min-height:32px; font-size:15px", onclick: () => {
        PT.custom = PT.custom.filter(x => x !== PT.ink); PT.ink = "ink"; DB.put("kv", "inks", PT.custom).catch(() => {}); drawTools(); kick();
      } }, "pour this colour out") : null,
      mixIn);
  }
  function drawTools() {
    const tb = (id, a, label, key) => h("button", { class: "tool", "aria-pressed": String(PT.tool === id), title: `${label} (${key})`, onclick: () => setTool(id) }, art(a), label);
    const sizeT = sizeKey();
    const dotOf = v => Math.max(3, Math.min(30, v * 0.6));
    const sizeDot = h("i", { style: "display:inline-block; border-radius:50%; background:var(--cream); vertical-align:middle" });
    const showDot = () => { const d = dotOf(PT.size[sizeT]); sizeDot.style.width = sizeDot.style.height = d + "px"; };
    const sizeIn = h("input", { type: "range", min: "1", max: "200", value: PT.size[sizeT], "aria-label": sizeT === "eraser" ? "Eraser size" : "Line weight",
      oninput: () => { PT.size[sizeT] = +sizeIn.value; showDot(); kick(); } });
    showDot();
    const smoothIn = h("input", { type: "range", min: "0", max: "10", value: PT.smooth, "aria-label": "Steady hand", oninput: () => { PT.smooth = +smoothIn.value; } });
    tools.replaceChildren(
      h("span", { class: "tag" }, "TOOLS"),
      APPLICATORS.map((ap, i) => h("button", { class: "tool", "aria-pressed": String(PT.tool === "pen" && PT.kind === ap.k), title: `${ap.label} (${i + 1})`,
        onclick: () => { PT.tool = "pen"; PT.kind = ap.k; sel = null; drawTools(); kick(); } }, art(ap.art), ap.label)),
      tb("eraser", "eraser", "eraser", "E"), tb("move", "knife", "knife · move pictures", "V"), tb("guides", "ruler", "ruler · perspective", "G"),
      (PT.tool === "pen" || PT.tool === "eraser") ? h("div", { class: "part" },
        h("label", null, h("span", null, PT.tool === "eraser" ? "eraser size " : "line weight ", sizeDot), sizeIn),
        PT.tool === "pen" ? inkJars() : null,
        h("label", null, "steady hand", smoothIn),
        h("button", { class: "switch", "aria-pressed": String(PT.snap), title: "Snap lines to the ruler: toward the vanishing points, or level and upright (S)", onclick: () => { PT.snap = !PT.snap; drawTools(); } },
          h("span", { class: "track", "aria-hidden": "true" }, h("span", { class: "knob" })), "snap to ruler")) : null,
      PT.tool === "move" ? h("div", { class: "part" },
        h("button", { class: "link", onclick: () => picIn.click() }, "+ add a picture"), h("span", { class: "small" }, "or paste one: Ctrl+V"),
        selItem() ? h("button", { class: "link marker", onclick: deleteSelected }, art("bin"), "into the bin")
          : h("span", { class: "small" }, "pictures on the selected sheet can be moved, resized (corners) and turned (round handle)")) : null,
      PT.tool === "guides" ? h("div", { class: "part" },
        h("span", { class: "small" }, "perspective"),
        h("div", { class: "row", style: "gap:4px" }, [0, 1, 2, 3].map(m => h("button", { class: "btn small" + (pn.persp.mode === m ? " on" : ""), "aria-pressed": String(pn.persp.mode === m), onclick: () => setPersp(m) }, m ? m + "-point" : "off"))),
        pn.persp.mode ? h("span", { class: "small" }, "drag the pushpins and the horizon line") : null) : null,
      picIn);
    cv.style.cursor = spaceDown ? "grab" : PT.tool === "pen" || PT.tool === "eraser" ? "none" : "";
    syncBtns();
  }

  /* ----- sheets: the layers, as tracing paper, top sheet listed first ----- */
  function drawLayers() {
    const n = pn.layers.length;
    onSheet.textContent = "drawing on: " + activeLayer().name;
    const row = (l, i) => {
      const on = l.id === pn.active;
      const edit = fn => () => { pushUndo(); fn(); drawLayers(); changed(); };
      const eye = h("button", { class: "eye", "aria-pressed": String(l.visible), "aria-label": (l.visible ? "Hide " : "Show ") + l.name, title: l.visible ? "Hide this sheet" : "Show this sheet",
        onclick: edit(() => { l.visible = !l.visible; kick(); }) }, art(l.visible ? "eyeOpen" : "eyeShut"));
      if (!on) return h("div", { class: "sheet-row" + (l.rough ? " rough" : "") }, eye,
        h("button", { class: "nm", onclick: () => { pn.active = l.id; sel = null; drawLayers(); drawTools(); kick(); changed(); } }, l.name,
          !l.visible ? h("span", { class: "small" }, " (hidden)") : l.opacity < 1 ? h("span", { class: "small" }, ` ${Math.round(l.opacity * 100)}%`) : null),
        l.rough ? h("span", { class: "roughtag" }, "rough") : null);
      const op = h("input", { type: "range", min: "0", max: "100", value: Math.round(l.opacity * 100), "aria-label": "How see-through " + l.name + " is",
        onpointerdown: () => pushUndo(), onkeydown: () => pushUndo(),
        oninput: () => { l.opacity = +op.value / 100; opOut.textContent = op.value + "%"; kick(); }, onchange: changed });
      const opOut = h("span", { class: "num" }, Math.round(l.opacity * 100) + "%");
      return h("div", { class: "sheet-row on" + (l.rough ? " rough" : "") },
        h("div", { class: "line" }, eye, h("span", { class: "nm", "aria-current": "true" }, l.name), l.rough ? h("span", { class: "roughtag" }, "rough") : null),
        h("label", null, "see-through", op, opOut),
        h("div", { class: "acts" },
          h("button", { disabled: i === n - 1, "aria-label": "Move sheet up", onclick: edit(() => { pn.layers.splice(i, 1); pn.layers.splice(i + 1, 0, l); kick(); }) }, "up"),
          h("button", { disabled: i === 0, "aria-label": "Move sheet down", onclick: edit(() => { pn.layers.splice(i, 1); pn.layers.splice(i - 1, 0, l); kick(); }) }, "down"),
          h("button", { "aria-pressed": String(l.rough), title: "Rough sheet: drawn in blue pencil, left out when the panel is flattened", onclick: edit(() => { l.rough = !l.rough; paintLayer(l); }) }, "rough"),
          h("button", { onclick: () => { const nm = prompt("Sheet name", l.name); if (nm && nm.trim()) edit(() => { l.name = nm.trim().slice(0, 40); })(); } }, "rename"),
          h("button", { class: "tear", disabled: n === 1, onclick: () => {
            if (!confirm(`Tear off "${l.name}" and everything on it?`)) return;
            edit(() => { pn.layers.splice(i, 1); pn.active = pn.layers[Math.min(i, pn.layers.length - 1)].id; sel = null; drawTools(); kick(); })();
          } }, "tear off")));
    };
    layersBox.replaceChildren(
      h("div", { class: "row between" }, h("span", { class: "tag" }, `SHEETS · ${n} of ${MAX_LAYERS}`),
        h("button", { class: "link", disabled: n >= MAX_LAYERS, onclick: () => {
          pushUndo();
          const used = new Set(pn.layers.map(l => l.name)); let k = 1; while (used.has("Sheet " + k)) k++;
          const l = newLayer(k), at = pn.layers.indexOf(activeLayer()) + 1;
          pn.layers.splice(at, 0, l); pn.active = l.id; sel = null; drawLayers(); drawTools(); changed();
        } }, "+ sheet")),
      h("span", { class: "small", style: "margin-top:-4px" }, "top sheet first · 4 is the most · new sheets go above the selected one"),
      pn.layers.map((l, i) => row(l, i)).reverse());
  }

  /* ----- header and layout ----- */
  $("#where").textContent = "";
  const header = h("div", { class: "ped-head" },
    h("button", { class: "link", onclick: () => panelBack(p) }, S.returnTo ? "‹ back to the page" : "‹ " + p.name), title, h("span", { class: "small" }, ratioLabel(pn)), onSheet,
    h("button", { class: "link", onclick: () => { const nm = prompt("Panel name", pn.name); if (nm && nm.trim()) { pn.name = nm.trim().slice(0, 60); title.textContent = pn.name; changed(); } } }, "rename"),
    h("button", { class: "link marker", onclick: async () => {
      if (!confirm(`Tear up "${pn.name}"? This can't be undone.`)) return;
      deleted = true; clearTimeout(saveT);
      await deletePanelData(pn.id); await unplacePanel(p, pn.id);
      p.panels = (p.panels || []).filter(x => x !== pn.id); p.updated = Date.now(); await saveProjects();
      panelBack(p);
    } }, "tear it up"));
  const foot = h("div", { class: "ped-foot" },
    h("div", { class: "row", style: "gap:0" }, undoB, redoB),
    h("div", { class: "row", style: "gap:2px" }, art("magnifier"),
      h("button", { class: "link", title: "Zoom out (Ctrl −)", "aria-label": "Zoom out", style: "font-size:24px", onclick: () => zoomAt(center(), 0.8) }, "−"),
      h("button", { class: "link", title: "Fit (Ctrl 0)", onclick: fit }, "fit"),
      h("button", { class: "link", title: "Zoom in (Ctrl +)", "aria-label": "Zoom in", style: "font-size:24px", onclick: () => zoomAt(center(), 1.25) }, "+")),
    h("button", { class: "link", title: "Keyboard shortcuts (?)", onclick: shortcutsDialog }, "keys"));
  sec.replaceChildren(header, h("div", { class: "ped-body" }, tools, h("div", { class: "ped-center" }, stage, foot), layersBox));
  DB.get("kv", "inks").then(list => { if (Array.isArray(list)) { PT.custom = list.filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8); drawTools(); } }).catch(() => {});
  drawTools(); drawLayers(); paintAll();
  resizeObs.observe(stage);

  return () => {
    resizeObs.disconnect(); cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("paste", onPaste);
    if (deleted) return;
    const live = new Set(); for (const l of pn.layers) for (const it of l.items) if (it.t === "img") live.add(it.id);
    /* The page view waits for this, so it shows the panel as it was just left. */
    S.panelSaving = flush().then(saveThumb).then(() => saveFlat(pn)).then(async () => {
      for (const id of touched) if (!live.has(id)) await DB.del("blobs", "img:" + id);
      p.updated = Date.now(); await saveProjects();
    }).catch(() => {});
  };
}

function shortcutsDialog() {
  const dlg = $("#dlg");
  const rows = [["1 – 5", "Nib pen, brush, pencil, marker, airbrush"], ["B", "Back to the last pen"], ["E", "Eraser (press again for the pen)"], ["V", "Knife: move pictures"], ["G", "Ruler: perspective"], ["S", "Snap to ruler on / off"],
    ["[  ]", "Lighter / heavier line, or smaller / bigger eraser"], ["Ctrl Z", "Undo"], ["Ctrl Shift Z  or  Ctrl Y", "Redo"], ["Space + drag", "Pan"],
    ["Ctrl +  /  Ctrl −", "Zoom in / out"], ["Ctrl 0", "Fit the panel"], ["Ctrl V", "Paste a picture onto the selected sheet"], ["Delete", "Put the selected picture in the bin"], ["?", "This list"]];
  dlg.onclose = null;
  dlg.replaceChildren(h("div", { class: "dlg" },
    h("div", { class: "row between" }, h("h2", null, "keyboard shortcuts"), h("button", { class: "link", onclick: () => dlg.close() }, "close")),
    h("table", { class: "keys" }, rows.map(([k, v]) => h("tr", null, h("th", null, k), h("td", null, v)))),
    h("p", { class: "muted", style: "margin:0" }, "Fingers on the screen pan, and pinch to zoom; they never draw. A pen's eraser end erases. On a trackpad, scroll to pan and pinch to zoom.")));
  dlg.showModal();
}
