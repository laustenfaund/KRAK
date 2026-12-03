# KRAK!

A storyboarding app for comics: catch ideas, plan beats, sketch panels and lay out pages. It runs in the browser, installs like an app, and works offline. For now it's used on one Chromebook only; syncing between devices is set aside.

## Status

| Phase | What | State |
|---|---|---|
| 1 | App shell, projects, capture, Inbox | **Done** |
| 2 | Google Drive sync | Set aside — one Chromebook for now |
| 3 | Panels and the drawing engine: layers, rough layer, smoothing, perspective guides, snap, pictures, zoom/pan, shortcuts | **Done** (panel-first) |
| 4 | Beats and Panels views, sorting the Inbox | |
| 5 | Pages: layouts, freeform frames, loose panels dragged into frames, page turning | **Done** (2026-11-30) |
| 6 | Lettering (5 comic fonts) and comic filters | |
| 7 | Export pages or a whole series as PDF / PNG | |

## Put it online (GitHub Pages)

1. In this repo, go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**, pick the branch that holds the app, folder **/ (root)**, and click **Save**.
3. After a minute or two the app is live at `https://laustenfaund.github.io/KRAK/`.

## Install it

- **Chromebook:** open the address in Chrome, then click the install icon at the right end of the address bar.

## What's in Phase 1

- **Capture**: a sketch sheet that fills the screen. Pens (fine, medium, bold), eraser, three inks (ink, blue pencil, red), undo and redo. Stylus pressure is used when available, and the palm is ignored once a stylus has touched the screen. A note, a photo behind the sketch (add one, or paste with Ctrl+V), and **Pin to inbox**. Unsaved work is kept if the app closes.
- **Inbox**: every saved idea, newest first. Open one to view it, edit it, or delete it.
- **Projects**: create, rename and delete comics. Each project has its own page size: US comic, Manga, Webtoon (vertical strip), Square, or Custom. On a wide screen the Inbox sits beside the project list.

- **Backup** (top right on every screen): **Export** saves your projects and Inbox ideas, with photos, to one file (`krak-backup-<date>.json`). **Import** adds the items from a backup file that aren't on the device yet; nothing already there is replaced or deleted. Unsaved Capture work isn't included.
- If the browser won't let KRAK! save (for example a private window), a red notice says so at the top and saves only last until the tab closes.

Everything is stored in Chrome on this Chromebook. Export a backup now and then.

## What's in Phase 3

- **Panels** (inside a project): each panel has its own shape — Square, Landscape, Portrait, Wide, Panorama, Tall, Strip, or any custom ratio. The shape is fixed once the panel is made. Panels made from a page layout come with the page phase.
- **Sheets** (layers): up to 4 per panel, all in the panel's shape. Add, hide, set opacity, move up or down, rename, delete. Any layer can be at the bottom. Drawing goes on the selected layer.
- **Rough layer**: mark a layer Rough and it draws in blue pencil; it will be left out when a panel is flattened.
- **Pen and eraser** with stylus pressure, a size slider, and **Smoothing** (0–10) to steady shaky lines.
- **Guides**: 1-, 2- or 3-point perspective. Drag the numbered points and the horizon. Guides show on screen only.
- **Snap**: lines straighten toward the nearest vanishing point, or horizontal / vertical.
- **Pictures** (Move tool): add or paste (Ctrl+V) a picture onto the selected sheet, then move, resize (corners) or turn it (round handle). It stays inside the panel frame.
- **View**: fingers pan and pinch-zoom (they never draw); trackpad scroll and pinch; Space + drag; zoom buttons. A circle shows where the pen will draw.
- **Keyboard**: B pen, E eraser, V move, G guides, S snap, [ ] size, Ctrl+Z / Ctrl+Shift+Z undo and redo, Ctrl + / − / 0 zoom. Press ? for the list.
- **Backup** now includes panels and their pictures.

## The look (2026-11-30)

Everything sits on a comic artist's drawing table at night, under one warm lamp: noir, but subdued rather than black and white. Tools are drawn as the real thing (pencils, nib pen, eraser, knife, ruler, ink jars); sections are rubber stamps (CAPTURE, INBOX, COMICS); ideas are index cards and polaroids on a cork board; comics are stacks of pages in their own shape; a comic's panels lie loose on the table; layers are tracing-paper **sheets**. Fonts (Bangers, Gochi Hand, Permanent Marker) ship in `fonts/`, so nothing loads from other sites.

Words used in the app: pin to inbox, toss it, back to the sketchbook, pin it back, into the bin, shred it (a comic), tear it up (a panel), tear off (a sheet).

## Pages (2026-11-30)

- **OPEN AT THE TABLE** (on a comic) opens page 1 on the table. Turn pages with the curled corners, **turn the page →**, the page tabs below, or Page Up / Page Down.
- **Frames**: start from a layout (splash, 2 tiers, 3 tiers, wide + 2, 2 × 2, 2 × 3, 2 · 1 · 2, 3 × 3), or draw one with the **ruler**. With the **knife**, drag a frame to move it and its corners to resize it; Delete tears it out.
- **Panels on a page**: drag a loose panel from the right onto a frame, or pick an empty frame and **draw a new panel in this frame** (it gets the frame's shape). Turn on **move the panel inside** to slide it in its frame; + / − or the scroll wheel go closer or farther.
- **Flattening** is automatic: the page shows each panel's visible sheets, rough sheets left out. The layered panel is always kept, so **draw on this panel** still opens every sheet.
- Fingers never draw anywhere in KRAK! (only a pen or a mouse).

## Applicators, colours, cursor (2026-12-03)

- Five applicators in the panel editor: **nib pen**, **brush** (hair-thin when light, fat when pressed), **pencil** (grainy, see-through), **marker** (flat, see-through) and **airbrush** (soft spray). Keys 1–5 pick them; each keeps its own size.
- **Colour**: the three ink jars, plus a jar with **+** that mixes any colour. Mixed colours are kept (the last 8) as jars; **pour this colour out** removes one.
- The pen cursor is a dark ring with a light core and four ticks, with a dot of the current ink, so it shows on paper, ink and the table.

## Notes for development

- No build step. Plain `index.html`, `app.js`, `sw.js`.
- All apps on `laustenfaund.github.io` share one storage area in the browser, so KRAK!'s IndexedDB database and caches are all named `krak-…`.
- Bump `VERSION` in `sw.js` when shipping changes.
