"use strict";
/* ---------- pages: panels laid out on a page, turned like a book ---------- */
/* A page holds frames: rectangles in page units (inches × 100, or pixels for a webtoon strip).
   A frame shows one panel, flattened, covering the frame; px/py (0–100) say which part of the panel shows
   and zoom (1 = just covers) how close. Loaded before app.js; uses app.js names only inside functions. */
const pageKey = id => "page:" + id;
const loadPage = id => DB.get("kv", pageKey(id));
const savePage = pg => DB.put("kv", pageKey(pg.id), pg);
const pageDims = size => size.unit === "px" ? { w: Math.round(size.w), h: Math.round(size.h) } : { w: Math.round(size.w * 100), h: Math.round(size.h * 100) };
const PAGE_MARGIN = 50, GUTTER = 14;   // a half-inch live-area margin; a gutter of about 1/7 inch
const LAYOUTS = [
  { id: "one", name: "splash", rows: [[1]] },
  { id: "two", name: "2 tiers", rows: [[1], [1]] },
  { id: "three", name: "3 tiers", rows: [[1], [1], [1]] },
  { id: "wide2", name: "wide + 2", rows: [[1], [1, 1]] },
  { id: "g4", name: "2 × 2", rows: [[1, 1], [1, 1]] },
  { id: "g6", name: "2 × 3", rows: [[1, 1], [1, 1], [1, 1]] },
  { id: "mix", name: "2 · 1 · 2", rows: [[1, 1], [1], [1, 1]] },
  { id: "g9", name: "3 × 3", rows: [[1, 1, 1], [1, 1, 1], [1, 1, 1]] },
];
const newFrame = (x, y, w, hh) => ({ id: uid(), x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh), panelId: null, px: 50, py: 50, zoom: 1 });
function layoutFrames(layout, dims) {
  const W = dims.w - 2 * PAGE_MARGIN, H = dims.h - 2 * PAGE_MARGIN, n = layout.rows.length, rh = (H - GUTTER * (n - 1)) / n, out = [];
  layout.rows.forEach((row, r) => {
    const m = row.length, cw = (W - GUTTER * (m - 1)) / m;
    row.forEach((_, c) => out.push(newFrame(PAGE_MARGIN + c * (cw + GUTTER), PAGE_MARGIN + r * (rh + GUTTER), cw, rh)));
  });
  return out;
}
async function newPage(p, at) {
  const pg = { id: uid(), projectId: p.id, frames: layoutFrames(LAYOUTS[3], pageDims(p.size)), created: Date.now() };
  await savePage(pg);
  const pages = [...(p.pages || [])]; pages.splice(at == null ? pages.length : at, 0, pg.id);
  p.pages = pages; p.updated = Date.now(); await saveProjects();
  return pg;
}
const deletePageData = id => DB.del("kv", pageKey(id));
/* Take a panel off every frame it is on, in this comic. */
async function unplacePanel(p, panelId) {
  for (const id of p.pages || []) {
    const pg = await loadPage(id); if (!pg) continue;
    let changed = false;
    for (const f of pg.frames) if (f.panelId === panelId) { f.panelId = null; changed = true; }
    if (changed) await savePage(pg);
  }
}
/* Which page each panel of a comic is on: panel id → page number (1-based). */
async function placements(p) {
  const at = new Map();
  for (let i = 0; i < (p.pages || []).length; i++) { const pg = await loadPage(p.pages[i]); if (pg) for (const f of pg.frames) if (f.panelId) at.set(f.panelId, i + 1); }
  return at;
}
function frameImgStyle(f) { return `object-position:${f.px}% ${f.py}%; transform:scale(${f.zoom}); transform-origin:${f.px}% ${f.py}%`; }

/* A small drawing of a page, for lists: its frames, and the panels in them. */
function miniPage(p, pg, width) {
  const d = pageDims(p.size), sc = width / d.w;
  const el = h("span", { class: "mini-page", style: `width:${width}px; height:${Math.round(d.h * sc)}px` });
  for (const f of pg.frames) {
    const fr = h("span", { class: "mini-frame", style: `left:${f.x / d.w * 100}%; top:${f.y / d.h * 100}%; width:${f.w / d.w * 100}%; height:${f.h / d.h * 100}%` });
    if (f.panelId) getFlat(f.panelId).then(b => { if (b) fr.replaceChildren(h("img", { src: screenUrl(b), alt: "", style: frameImgStyle(f) })); });
    el.append(fr);
  }
  return el;
}
function pagesSection(p) {
  const ids = p.pages || [];
  const strip = h("div", { class: "page-strip-big" });
  ids.forEach((id, i) => loadPage(id).then(pg => {
    if (!pg) return;
    strip.children[i].replaceChildren(miniPage(p, pg, 110), h("span", { class: "label" }, "pg " + (i + 1)));
  }));
  ids.forEach((id, i) => strip.append(h("button", { class: "page-card", onclick: () => go(`#g/${p.id}/${i + 1}`), "aria-label": "Open page " + (i + 1) }, h("span", { class: "label" }, "pg " + (i + 1)))));
  strip.append(h("button", { class: "new-panel", style: "width:110px; min-height:170px", onclick: async () => { await newPage(p); go(`#g/${p.id}/${p.pages.length}`); } }, "+ page"));
  return h("section", { class: "loose", "aria-label": "Pages" },
    h("div", { class: "row", style: "gap:16px" }, h("h2", null, "pages"), h("span", { class: "small muted" }, ids.length ? "open one to lay out its panels" : "no pages yet")),
    strip);
}

/* ---------- the page on the table ---------- */
let turnDir = 0;   // set just before turning, so the next page slides in from the right side
function viewPage() {
  const p = S.projects.find(x => x.id === S.projectId);
  const sec = h("section", { class: "pgv", "aria-label": "Page" }, h("div", { class: "empty" }, "Opening the page…"));
  if (!p) { sec.replaceChildren(h("div", { class: "empty" }, "That comic isn't on this device.")); return sec; }
  $("#where").textContent = p.name;
  let alive = true, cleanup = null;
  screenCleanup = () => { alive = false; if (cleanup) cleanup(); };
  (async () => {
    if (S.panelSaving) { await S.panelSaving; S.panelSaving = null; }
    if (!(p.pages || []).length) await newPage(p);
    const idx = clamp((S.pageNo || 1) - 1, 0, p.pages.length - 1);
    const pg = await loadPage(p.pages[idx]);
    if (!alive) return;
    if (!pg) { sec.replaceChildren(h("div", { class: "empty" }, "That page couldn't be opened.")); return; }
    cleanup = pageTable(sec, p, pg, idx);
  })().catch(() => sec.replaceChildren(h("div", { class: "empty" }, "That page couldn't be opened.")));
  return sec;
}

function pageTable(sec, p, pg, idx) {
  const d = pageDims(p.size), count = p.pages.length;
  let tool = "knife", sel = null, reframe = false, scale = 1, saveT = 0, act = null, ghost = null;
  const pageEl = h("div", { class: "pg" + (turnDir > 0 ? " turn-next" : turnDir < 0 ? " turn-prev" : "") });
  turnDir = 0;
  const center = h("div", { class: "pg-center" }, pageEl);
  const tray = h("aside", { class: "tray", role: "toolbar", "aria-label": "Page tools" });
  const loose = h("aside", { class: "cork-free", "aria-label": "Loose panels" });
  const selFrame = () => pg.frames.find(f => f.id === sel);
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => savePage(pg).catch(() => toast("Couldn't save the page.")), 300); };
  const toUnits = e => { const r = pageEl.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * d.w, (e.clientY - r.top) / r.height * d.h]; };
  const turn = n => { if (n < 1 || n > p.pages.length) return; turnDir = n > idx + 1 ? 1 : -1; go(`#g/${p.id}/${n}`); };

  /* ----- drawing the page ----- */
  function drawPage() {
    const live = h("span", { class: "pg-safe", "aria-hidden": "true", style: `inset:${PAGE_MARGIN / d.h * 100}% ${PAGE_MARGIN / d.w * 100}%` });
    pageEl.replaceChildren(
      h("span", { class: "pg-trim", "aria-hidden": "true" }), live,
      h("span", { class: "pg-note", "aria-hidden": "true" }, "trim"), h("span", { class: "pg-note r", "aria-hidden": "true" }, "safe"),
      pg.frames.map(frameEl),
      h("span", { class: "pg-num" }, "pg " + (idx + 1)),
      idx > 0 ? h("button", { class: "curl prev", "aria-label": "Turn back to page " + idx, onclick: () => turn(idx) }) : null,
      idx < count - 1 ? h("button", { class: "curl next", "aria-label": "Turn to page " + (idx + 2), onclick: () => turn(idx + 2) }) : null);
  }
  function frameEl(f) {
    const on = f.id === sel;
    const el = h("div", { class: "frame" + (on ? " on" : "") + (f.panelId ? "" : " empty") + (on && reframe ? " reframe" : ""), "data-frame": f.id,
      style: `left:${f.x / d.w * 100}%; top:${f.y / d.h * 100}%; width:${f.w / d.w * 100}%; height:${f.h / d.h * 100}%` });
    if (f.panelId) getFlat(f.panelId).then(b => { if (b) el.prepend(h("img", { src: screenUrl(b), alt: "", style: frameImgStyle(f) })); });
    else el.append(h("span", { class: "drop" }, "drop a panel here"));
    if (on && !reframe) ["nw", "ne", "sw", "se"].forEach(c => el.append(h("span", { class: "handle " + c, "data-handle": c })));
    return el;
  }

  /* ----- fitting the page on the table ----- */
  const resizeObs = new ResizeObserver(() => {
    const cw = center.clientWidth - 70, ch = center.clientHeight - 30; if (cw <= 0 || ch <= 0) return;
    scale = Math.min(cw / d.w, ch / d.h);
    pageEl.style.width = d.w * scale + "px"; pageEl.style.height = d.h * scale + "px";
  });

  /* ----- pointer: select, move and resize frames; draw new ones; move a panel inside its frame ----- */
  pageEl.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch" || e.button > 0 || e.target.closest(".curl")) return;
    const u = toUnits(e), fEl = e.target.closest(".frame"), f = fEl && pg.frames.find(x => x.id === fEl.dataset.frame);
    if (tool === "ruler") {
      act = { kind: "draw", u0: u, f: newFrame(u[0], u[1], 1, 1) };
      pg.frames.push(act.f); sel = act.f.id; reframe = false;
    } else if (!f) { sel = null; reframe = false; drawAll(); return; }
    else if (f.id === sel && reframe && f.panelId) act = { kind: "pan", f, u0: u, o: { px: f.px, py: f.py } };
    else {
      if (f.id !== sel) { sel = f.id; reframe = false; }
      const hd = e.target.dataset.handle;
      act = { kind: hd ? "size" : "move", f, hd, u0: u, o: { x: f.x, y: f.y, w: f.w, h: f.h } };
    }
    pageEl.setPointerCapture(e.pointerId); e.preventDefault(); drawAll();
  });
  pageEl.addEventListener("pointermove", e => {
    if (!act) return;
    const u = toUnits(e), dx = u[0] - act.u0[0], dy = u[1] - act.u0[1], f = act.f, o = act.o;
    if (act.kind === "draw") { f.x = Math.round(Math.min(u[0], act.u0[0])); f.y = Math.round(Math.min(u[1], act.u0[1])); f.w = Math.round(Math.abs(dx)); f.h = Math.round(Math.abs(dy)); }
    else if (act.kind === "move") { f.x = Math.round(clamp(o.x + dx, 0, d.w - f.w)); f.y = Math.round(clamp(o.y + dy, 0, d.h - f.h)); }
    else if (act.kind === "size") {
      const L = act.hd.includes("w"), T = act.hd.includes("n");
      let x0 = L ? o.x + dx : o.x, y0 = T ? o.y + dy : o.y, x1 = L ? o.x + o.w : o.x + o.w + dx, y1 = T ? o.y + o.h : o.y + o.h + dy;
      x0 = clamp(x0, 0, x1 - 30); y0 = clamp(y0, 0, y1 - 30); x1 = clamp(x1, x0 + 30, d.w); y1 = clamp(y1, y0 + 30, d.h);
      Object.assign(f, { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) });
    } else if (act.kind === "pan") {
      /* dragging right shows more of the left side of the panel */
      f.px = clamp(o.px - dx / f.w * 100 / f.zoom, 0, 100); f.py = clamp(o.py - dy / f.h * 100 / f.zoom, 0, 100);
    }
    const el = pageEl.querySelector(`[data-frame="${f.id}"]`);
    if (el) {
      el.style.left = f.x / d.w * 100 + "%"; el.style.top = f.y / d.h * 100 + "%"; el.style.width = f.w / d.w * 100 + "%"; el.style.height = f.h / d.h * 100 + "%";
      const img = el.querySelector("img"); if (img) img.style.cssText = frameImgStyle(f);
    }
  });
  const endAct = () => {
    if (!act) return;
    const a = act; act = null;
    if (a.kind === "draw" && (a.f.w < 30 || a.f.h < 30)) { pg.frames = pg.frames.filter(x => x !== a.f); sel = null; }
    else if (a.kind === "draw") { tool = "knife"; toast("Frame drawn"); }
    save(); drawAll();
  };
  pageEl.addEventListener("pointerup", endAct);
  pageEl.addEventListener("pointercancel", endAct);
  pageEl.addEventListener("wheel", e => {
    const f = selFrame(); if (!f || !reframe || !f.panelId) return;
    e.preventDefault(); f.zoom = clamp(f.zoom * Math.exp(-e.deltaY * 0.002), 1, 4); save(); drawPage();
  }, { passive: false });

  /* ----- dragging a loose panel onto a frame ----- */
  function startDrag(e, panelId, thumbUrl) {
    if (e.button > 0) return;
    const x0 = e.clientX, y0 = e.clientY, src = e.currentTarget;
    src.setPointerCapture(e.pointerId);
    const move = ev => {
      if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!ghost) { ghost = h("img", { class: "drag-ghost", src: thumbUrl || "", alt: "" }); document.body.append(ghost); }
      ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px";
      pageEl.querySelectorAll(".frame.hover").forEach(x => x.classList.remove("hover"));
      const over = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x.classList && x.classList.contains("frame"));
      if (over) over.classList.add("hover");
    };
    const up = async ev => {
      src.removeEventListener("pointermove", move); src.removeEventListener("pointerup", up); src.removeEventListener("pointercancel", up);
      if (!ghost) { S.returnTo = location.hash; go(`#k/${p.id}/${panelId}`); return; }   // a click, not a drag: open the panel
      ghost.remove(); ghost = null;
      const over = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x.classList && x.classList.contains("frame"));
      if (!over) return;
      const f = pg.frames.find(x => x.id === over.dataset.frame); if (!f) return;
      await savePage(pg); await unplacePanel(p, panelId);
      const fresh = await loadPage(pg.id); if (fresh) pg.frames = fresh.frames;
      const target = pg.frames.find(x => x.id === f.id); if (!target) return;
      Object.assign(target, { panelId, px: 50, py: 50, zoom: 1 });
      sel = target.id; reframe = false; await savePage(pg); toast("Panel placed"); drawAll();
    };
    src.addEventListener("pointermove", move); src.addEventListener("pointerup", up); src.addEventListener("pointercancel", up);
  }
  async function drawLoose() {
    const at = await placements(p);
    const card = id => {
      const thumb = h("span", { class: "thumb" }), label = h("span", { class: "label" }, "…");
      let url = null;
      DB.get("blobs", "pthumb:" + id).then(b => { if (b) { url = screenUrl(b); thumb.replaceChildren(h("img", { src: url, alt: "" })); } });
      loadPanel(id).then(pn => { if (pn) { label.textContent = pn.name + (at.has(id) ? " · on pg " + at.get(id) : ""); thumb.style.aspectRatio = pn.w + " / " + pn.h; } });
      return h("button", { class: "panel-card small" + (at.has(id) ? " placed" : ""), style: `transform:rotate(${tilt(id, 2)}deg)`, onpointerdown: e => startDrag(e, id, url), ondragstart: e => e.preventDefault() },
        h("span", { class: "tape", "aria-hidden": "true" }), thumb, label);
    };
    const ids = p.panels || [];
    loose.replaceChildren(
      h("span", { class: "tag", style: "align-self:flex-start" }, "LOOSE PANELS"),
      h("span", { class: "small" }, "drag one onto a frame · tap to draw on it"),
      ids.filter(id => !at.has(id)).map(card),
      ids.some(id => at.has(id)) ? h("span", { class: "small", style: "margin-top:6px; opacity:.8" }, "already on a page") : null,
      ids.filter(id => at.has(id)).map(card),
      h("button", { class: "new-panel", style: "width:160px; min-height:60px", onclick: () => { S.returnTo = location.hash; newPanelDialog(p); } }, "+ new loose panel"));
  }

  /* ----- the tray ----- */
  function drawTray() {
    const f = selFrame();
    const tb = (id, a, label) => h("button", { class: "tool", "aria-pressed": String(tool === id), onclick: () => { tool = id; reframe = false; drawAll(); } }, art(a), label);
    tray.replaceChildren(
      h("span", { class: "tag" }, "TOOLS"),
      tb("knife", "knife", "knife · move frames"), tb("ruler", "ruler", "ruler · draw a frame"),
      h("div", { class: "part" }, h("span", { class: "small" }, "start from a layout"),
        h("div", { class: "row", style: "gap:4px" }, LAYOUTS.map(l => h("button", { class: "btn small", onclick: () => {
          const placed = pg.frames.filter(x => x.panelId).map(x => x.panelId);
          if (placed.length && !confirm("Lay out this page again? Panels already on it are put back in the new frames, in order; any that don't fit go back to the loose panels.")) return;
          pg.frames = layoutFrames(l, d); placed.forEach((id, i) => { if (pg.frames[i]) pg.frames[i].panelId = id; });
          sel = null; reframe = false; save(); drawAll();
        } }, l.name)))),
      f ? h("div", { class: "part" },
        h("span", { class: "small" }, "this frame"),
        f.panelId ? [
          h("button", { class: "switch", "aria-pressed": String(reframe), onclick: () => { reframe = !reframe; drawAll(); } },
            h("span", { class: "track", "aria-hidden": "true" }, h("span", { class: "knob" })), "move the panel inside"),
          reframe ? h("div", { class: "row", style: "gap:4px" },
            h("button", { class: "link", "aria-label": "Show less of the panel", style: "font-size:22px", onclick: () => { f.zoom = clamp(f.zoom * 1.15, 1, 4); save(); drawPage(); } }, "+"),
            h("button", { class: "link", "aria-label": "Show more of the panel", style: "font-size:22px", onclick: () => { f.zoom = clamp(f.zoom / 1.15, 1, 4); save(); drawPage(); } }, "−"),
            h("button", { class: "link", onclick: () => { Object.assign(f, { px: 50, py: 50, zoom: 1 }); save(); drawPage(); } }, "center")) : null,
          h("button", { class: "link", onclick: () => { S.returnTo = location.hash; go(`#k/${p.id}/${f.panelId}`); } }, "draw on this panel"),
          h("button", { class: "link", onclick: () => { f.panelId = null; reframe = false; save(); drawAll(); } }, "take the panel off"),
        ] : h("button", { class: "link", onclick: async () => {
          const pn = await createPanel(p, f.w, f.h, "Panel " + ((p.panels || []).length + 1));
          Object.assign(f, { panelId: pn.id, px: 50, py: 50, zoom: 1 }); await savePage(pg);
          S.returnTo = location.hash; go(`#k/${p.id}/${pn.id}`);
        } }, "+ draw a new panel in this frame"),
        h("button", { class: "link marker", onclick: () => {
          if (f.panelId && !confirm("Tear out this frame? Its panel goes back to the loose panels.")) return;
          pg.frames = pg.frames.filter(x => x !== f); sel = null; reframe = false; save(); drawAll();
        } }, art("bin"), "tear out frame")) : h("div", { class: "part" }, h("span", { class: "small" }, tool === "ruler" ? "drag on the page to draw a frame" : "tap a frame to pick it; drag to move it; corners resize it")));
  }
  function drawAll() { drawPage(); drawTray(); drawLoose(); }

  /* ----- header and the page strip ----- */
  const strip = h("nav", { class: "pg-strip", "aria-label": "Pages" },
    p.pages.map((id, i) => h("button", { class: "pg-tab" + (i === idx ? " on" : ""), "aria-current": i === idx ? "page" : null, "aria-label": "Page " + (i + 1), onclick: () => turn(i + 1) }, String(i + 1))),
    h("button", { class: "link", onclick: async () => { await newPage(p, idx + 1); turn(idx + 2); } }, "+ page"));
  const header = h("div", { class: "ped-head" },
    h("button", { class: "link", onclick: () => go("#p/" + p.id) }, "‹ " + p.name),
    h("span", { class: "tag", style: "font-size:19px" }, `page ${idx + 1} of ${count}`),
    h("button", { class: "link", disabled: idx === 0, onclick: () => turn(idx) }, "← back a page"),
    h("button", { class: "link", disabled: idx === count - 1, onclick: () => turn(idx + 2) }, "turn the page →"),
    h("button", { class: "link marker", onclick: async () => {
      if (!confirm(`Tear out page ${idx + 1}? Its panels go back to the loose panels.`)) return;
      await deletePageData(pg.id); p.pages = p.pages.filter(x => x !== pg.id); p.updated = Date.now(); await saveProjects();
      if (!p.pages.length) go("#p/" + p.id); else { turnDir = -1; go(`#g/${p.id}/${Math.max(1, idx)}`); }
    } }, "tear out page"));

  /* ----- keys: turn pages; delete a frame ----- */
  function onKey(e) {
    if ($("#dlg").open || (e.target.closest && e.target.closest("input, textarea, select"))) return;
    if (e.key === "PageDown" || (e.key === "ArrowRight" && !sel)) { e.preventDefault(); turn(idx + 2); }
    else if (e.key === "PageUp" || (e.key === "ArrowLeft" && !sel)) { e.preventDefault(); turn(idx); }
    else if (e.key === "Escape") { sel = null; reframe = false; drawAll(); }
    else if ((e.key === "Delete" || e.key === "Backspace") && selFrame() && !reframe) {
      e.preventDefault(); const f = selFrame();
      if (f.panelId && !confirm("Tear out this frame? Its panel goes back to the loose panels.")) return;
      pg.frames = pg.frames.filter(x => x !== f); sel = null; save(); drawAll();
    }
  }
  window.addEventListener("keydown", onKey);

  sec.replaceChildren(header, h("div", { class: "pg-body" }, tray, h("div", { class: "pg-mid" }, center, strip), loose));
  drawAll();
  resizeObs.observe(center);
  return () => {
    resizeObs.disconnect(); window.removeEventListener("keydown", onKey);
    if (ghost) { ghost.remove(); ghost = null; }
    clearTimeout(saveT); savePage(pg).catch(() => {});
  };
}
