# RateHunter spatial restoration: donor audit and acceptance plan

The deployed candidate at `apps/ratehunter-3d/index.html` is a self-contained CSS perspective + SVG geometry + Canvas 2D concept page. It has no WebGL renderer, depth-buffered mesh, model or texture files. Do not market it as a functional 3D loan dashboard. The classic and spatial contact routes remain independent of the future visual renderer.

## Donor evidence (2026-12-25)

| Source | Evidence | Reuse decision |
|---|---|---|
| `feat/3d-landings` commit `6c957d8bea7aef18a01487c39f70028227e1665f` | GitHub tree has only `apps/projectnyra/public/characters` and `apps/projectnyra/src`, no RateHunter or package/build metadata. Hero.tsx (26,148 bytes) uses Next/Image, Framer, 2D canvas/SVG; ScrollBlobJourney.tsx (18,125 bytes) uses Framer and mascot; NyraBlobMascot.tsx (11,849 bytes) uses SVG and Framer; TheMachine.tsx (15,746 bytes) uses SVG; SacredGeometryBg.tsx (5,009 bytes) is SVG. | Project Nyra donor, not RateHunter content; preserve that boundary. |
| Same branch portraits | cs1.png 2,317,157 bytes; cs2.png 1,527,044; cs3.png 1,391,151; cs4.png 1,938,304. All four Git blob hashes match #936 and have already been ported to staged Project Nyra landing. | Raster portraits, not meshes or UV textures. No duplicate copy to RateHunter. |
| #936 `57f7811b2ef7b8293f358bd02876da8dca97adcc` | Local git tree scan returned zero files ending GLB/GLTF/FBX/OBJ/BLEND/USDZ/HDR/EXR/KTX2/Basis; RateHunter public logos footer PNG 28,260 bytes and navbar PNG 38,090 bytes, Carrd portrait JPEG 109,321 bytes, contact card JPEG 93,669 bytes, lender wordmark JPEG 9,307 bytes. | Existing public branding media, no mesh or environment map. Do not copy old contact cards because details may be stale. |
| #936 RateHunter source (already present in current release workspace) | `apps/ratehunter/src/components/ui/particle-field.tsx` 2,829 bytes, blob dbe76111f2ae0b3ff85ef9c431dcc8b6996fab29; wrapper 197 bytes, blob 5ae069d4be1ef917de72940888ea212372991d65. Genuine procedural Three.js points, torus and icosahedron, R3F Canvas, no external model/texture. Wrapper dynamic import with SSR disabled; no active caller found. | Strongest RateHunter true-3D source donor. Do not mount it untested. |
| Installed package metadata | Three 0.185.1, Fiber 9.6.1, Drei 10.7.7 each MIT. Fiber peers React and React-DOM >=19 <19.3; Drei peers React and React-DOM ^19; current classic app declares 18.3.1. Static 3D folder has no package/build. | Runtime peer mismatch blocks direct R3F mounting; no dependency upgrades, external CDN code, or vendoring in this patch. |

No standalone license or asset-provenance file exists in the reviewed `feat/3d-landings` tree. Existing repo-owned art/source is retained in its intended app; independent asset ownership and commercial redistribution rights remain unverified. No unrelated art, third-party meshes or stock assets were introduced.

## Incremental integration path

1. Keep today's spatial static page as the non-WebGL fallback, with direct phone/email and classic navigation intact. The staged polish labels the workflow honestly, removes unsupported rate/response/security examples, makes decorative motion pauseable, respects reduced motion/coarse-pointer conditions and suspends the Canvas loop when hidden. No real records or loan values are used.
2. On an isolated branch, determine whether to use the existing Three.js dependency directly in a small static bundle (no React dependency) or align the entire RateHunter React/Fiber/Drei dependency set to a tested compatible version. Do not add a floating CDN import or copy installed binaries unchecked. Retain build-scoped pinned MIT license and source attribution; verify any new art license separately.
3. Port the existing procedural torus/icosahedron/point field source into a lazy decorative renderer. Prefer a small bounded particle count, DPR cap, no external textures, no network calls or borrower data in the canvas. The UI and contact links must remain normal HTML.
4. Use an opt-in motion switch and capability detection before WebGL startup; support keyboard, touch, reduced motion, WebGL denied/context loss, and JavaScript disabled. Dispose geometry/material/renderer on unmount, pause animation when hidden/out of viewport. Maintain accessible contrast and focus.
5. On actual supported desktop and iPhone/mobile viewports, verify real WebGL geometry/depth, fallback with WebGL unavailable, reduced-motion default, pause/resume, context recovery, no horizontal scroll, direct contact links and responsive navigation. Measure payload, device frame pacing and GPU/CPU load. No live deployment until reviewed.
6. If the user supplies a genuine licensed 3D mesh, audit its topology, materials, texture size, PBR compatibility and file size before integrating; none was found in the reviewed donor source/asset trees.

## Current candidate verification

From repo root: `node --test apps/ratehunter/scripts/verify-spatial-ux.test.mjs`. Three source guards and two synthetic DOM/RAF contract tests validate current contacts, preview copy, reduced-motion startup, toggle, visibility suspension and unavailable Canvas. These are not visual or WebGL tests. In the cloud execution sandbox, Chromium's wrapper lacks the actual executable, so device/interactive layout QA remains outstanding.
