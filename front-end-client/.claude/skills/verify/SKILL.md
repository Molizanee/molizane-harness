---
name: verify
description: Verify front-end-client canvas changes by driving the app in a headless browser
---

# Verifying front-end-client

React Router v7 + Vite app; the whole UI is the React Flow exploration canvas.

## Build / launch

- `npm run dev` (from `front-end-client/`), serves on 5173 or next free port (check the log for `Local:`).
- `npm run typecheck` = `react-router typegen && tsc`.
- First page load after dep changes triggers Vite re-optimization and a client reload; wait for it or the first Playwright run times out.

## Drive (Playwright, headless chromium)

Install playwright in a scratch dir (not the repo). Cached browsers live in `~/Library/Caches/ms-playwright`.

- Nodes: `.react-flow__node[data-id=...]`, flow position from `style.transform`, size from `offsetWidth/Height`.
- Handles: `.react-flow__handle[data-handleid="source-right"]` etc.; drag with `mouse.down/move/up` (multiple move steps needed).
- Edge ground truth: `aria-label="Edge from <src> to <tgt>"` on `.react-flow__edge` — do NOT infer topology from geometry; the edge id stays stable across reconnects.
- Reconnect an edge endpoint: click the edge path first to SELECT it (selection elevates it above nodes via `elevateEdgesOnSelect`), then drag `.react-flow__edgeupdater-source|-target`.
- Screen coords for a flow point: pane rect + `DOMMatrix(getComputedStyle(.react-flow__viewport).transform)`.
- Keep all nodes inside the viewport before dragging (click `.react-flow__controls-fitview`); off-screen drags silently no-op.
- File nodes: click `button[aria-label="Upload files"]` and answer the filechooser event.
- Context inheritance is visible as "(empty)" chips on child nodes (count occurrences in textContent).

## Gotchas

- Edge endpoints coincide with node side-handle buttons; grabbing an endpoint of an UNSELECTED edge hits the node handle and starts a new connection instead.
- Reconnect drags also fire `onConnectEnd`; the canvas guards spawnChild with `reconnectingEdgeId`.
