# Cinematic command-deck candidate (not deployed)

**2026-12-31 candidate:** The cinematic experience now occupies the indexable root `/`. `/cinematic/` is a canonical-root compatibility page (noindex, follow). `/3d/` is the single combined classic/spatial workflow overview. The owner-selected Observer Vortex mark replaces the competing view logos; the original character reference art remains intact. The rebuilt 32-second scene uses asymmetrical signal rails and branching geometric traces instead of a Metatron lattice. The original character rig remains private and unconfigured. Earlier route descriptions below record the prior release and are superseded for the candidate. No finished character, face, skinning, clothes or final choreography is present. Original storyboard remains readable with JavaScript disabled; a motion-enabled visitor can opt into real Three.js animated command-deck environment. Disabling motion or losing WebGL reverts to the storyboard. Three.js and its typings use the exact versions already present in the workspace lock; the new importer is staged for approval, not a dependency version upgrade.

## Preview checks

From the repo root, after approving dependency installation in an isolated environment:

```sh
pnpm install --frozen-lockfile --filter projectnyra-landing...
cd apps/projectnyra-landing
node --test src/app/cinematic/*.test.mjs
node scripts/verify-cinematic-assets.mjs
pnpm build:cf
node scripts/verify-cinematic-export.mjs
node scripts/cinematic-browser-smoke.mjs  # Playwright browser installed in QA environment
```

The smoke script starts a loopback-only static server and uses software WebGL. In the cloud candidate, cached Next.js 15.5.29 built all three pages; the exact main-pinned 15.5.31 package was not available locally. Six Node tests passed, both static export verifiers passed, and Chromium 149 software WebGL passed six no-JS/reduced-motion viewport cases plus actual animated desktop rendering and failed-GLB fallback. No claim of GPU or live host validation.

Serve static output locally. Open /, click Enable 3D command deck and scroll down and back. Check at 320/390/1440px, JS off, reduced motion, blocked GLB, keyboard, and mobile GPU on an actual device before any publish. The route has no claims of live CRM or agent status.

## Character handoff (worker-rtx5090 only)

Use the approved platinum-lavender/silver character turnaround sheets, not legacy cs1–4. Generate multi-view geometry and clean/retopologize in Blender. Reuse one 1.73 m skeleton, Outfit 1 first, align feet to ground, glTF +Z facing. Stage the 32-second motion as one named `NYRA_CHARACTER_32S` clip with continuous boundary poses at 0, 5, 11, 18, 26, 32 s. Export a self-contained GLB with actual skinned meshes, baked animation, no external texture URIs or unnecessary cameras. Never copy source sheets, private model weights, or unrelated work into the public folder.

Before copying the approved asset to public, run:

```sh
node scripts/verify-cinematic-assets.mjs "/absolute/path/nyra-character.glb"
```

This structural gate does not validate shape, face, skin deformation, available VRAM, or frame rate. Review silhouettes, boots/hair/crown, facial identity, skin and cloth motion, texture bleed, clipping and chapter transitions in Blender, then in-browser desktop and mobile. Measure with the character and environment together. Only after approved visual QA, copy the approved asset into `public/cinematic/nyra-character.glb` and change the explicit `character` entry in `src/app/cinematic/asset-contract.mjs` from null to `{url:"/cinematic/nyra-character.glb",clip:"NYRA_CHARACTER_32S"}`. Re-run asset and browser tests. No arbitrary remote URLs or automatic discovery are supported. The original Blender source generator is preserved in the separate delivered production kit; the staged Python copy generates its output beside itself and should be run from a dedicated working copy, never against production.

Rollback: discard the candidate patch/worktree before merge or revert the eventual preview-only commit. Do not delete legacy routes or original source history.

## December 29 canon reconciliation and Reality Routing

Reconciled the owner-approved September 23 character hierarchy from the Nyra
360 Analysis / Nyra Cyberpunk Character Design conversations, Character to 3D
Production Guidebook, and the prior 3D Landing Page Guide's Leadstorm/Reality
Routing concept. This is a design implementation, **not** a live lead workflow,
loan-pricing system, or finished model.

- Identity: `image-gen-1(5)(1).png` (silver-lilac identity portrait and violet eyes).
- OUT01 construction: `image-gen-5(1) (1).png` (operational jumpsuit).
- OUT01 geometry: `image-gen-4(2) (1).png` (five-view turnaround).
- OUT02 direction: `image-gen-2(5)(1).png` (pearl instructor; written tailoring
  corrections override the source sheet).
- OUT03 direction: `image-gen-5(1)(1).png` (black commander; cap replaces crown).
- The September source hierarchy overrides older pink anime, white commander,
  inconsistent boots/horns, and duplicate numbering. Do not use those as base
  mesh references. One 173 cm human body and rig, modular costumes and hardware.
- The 55 MB July “REALISTIC_3D_MASTER” archive is a character sheet/scaffold
  package, not a rigged 3D model. Separately examined Meshy GLBs are unusable as
  the canon rig; no approved character is present here.

The web artwork in `public/cinematic/canon/` consists of exact rectangular crops
from three owner-supplied Sept 23 source files, encoded as WebP **without
generative edits, fake cutouts, or alterations to anatomy**. Provenance records
source filenames, SHA-256, crop coordinates, derived file hashes, roles, and
byte budgets in `CANON-ART-PROVENANCE.json`. Keep the original sheets and
production guidebook outside the public page; no account or Library IDs are
embedded in source.

The /3d/ spatial page continues to work with the earlier constellation, now uses
canon artwork instead of the legacy sheets, and links the noindex /cinematic/
preview. Classic Project Nyra and RateHunter stay intact. The preview adds five
explicit fictional signal examples (call, text, email, voicemail, ready signal),
the 32-second scroll-controlled command deck, a bounded recursive branching
network, pointer response, accessible keyboard/tap selection and an illustrative
handoff panel. No actual messages, provider requests, quotes, or borrower data
are sent. Motion is opt-in for WebGL; reduced motion, keyboard-only and no-JS
visitors retain the reference art and every example as normal readable text.
The live 3D stage is an environment/scaffolding only; the final skeletal
character still requires the approved local reconstruction and visual QA.

Historical feature #936 has older broker-app-only geometry, scramble and
pipeline ideas, not the canonical landing. Some historical demos contain mock
stats, a randomized compliance outcome and named borrower-like copy. The new
landing does not adopt these claims, or revive RateHunter 3D.

Testing: exact existing Next 15.5.31 build, TypeScript, package lint command,
24 Node tests, cinematic asset gate and two static export gates passed in a
temporary cloud validation copy. Full filtered pnpm restore ran supply-chain
verification (2,373 entries) but hit cloud disk quota downloading optional
workerd; the actual app packages downloaded and were linked without changing
the lockfile. No live host, paid generation, or laptop GPU work.

Final browser QA (Chromium 149 cloud software WebGL): 11 scenario checks passed:
320/390/1440 widths with JS enabled and disabled under reduced motion; actual
desktop WebGL with scroll and mouse/keyboard signal interactions; aborted GLB
fallback; mobile WebGL unavailable but signal explorer remains operable; and
390/1440 no-JS spatial route with all four canonical images decoded. Normal-text
palette contrast audit (16 bounded text/control pairs >= 4.5:1) passes; this is
not a full third-party WCAG audit. No visual GPU or hardware FPS claim.

