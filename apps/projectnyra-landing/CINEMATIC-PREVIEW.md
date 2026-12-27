# Cinematic command-deck candidate (not deployed)

This is a separate, noindex preview route, not a replacement for classic or /3d. No finished character, face, skinning, clothes or final choreography is present. Original storyboard remains readable with JavaScript disabled; a motion-enabled visitor can opt into real Three.js animated command-deck environment. Disabling motion or losing WebGL reverts to the storyboard. Three.js and its typings use the exact versions already present in the workspace lock; the new importer is staged for approval, not a dependency version upgrade.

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

Serve static output locally. Open /cinematic/, click Enable 3D command deck and scroll down and back. Check at 320/390/1440px, JS off, reduced motion, blocked GLB, keyboard, and mobile GPU on an actual device before any publish. The route has no claims of live CRM or agent status.

## Character handoff (worker-rtx5090 only)

Use the approved platinum-lavender/silver character turnaround sheets, not legacy cs1–4. Generate multi-view geometry and clean/retopologize in Blender. Reuse one 1.73 m skeleton, Outfit 1 first, align feet to ground, glTF +Z facing. Stage the 32-second motion as one named `NYRA_CHARACTER_32S` clip with continuous boundary poses at 0, 5, 11, 18, 26, 32 s. Export a self-contained GLB with actual skinned meshes, baked animation, no external texture URIs or unnecessary cameras. Never copy source sheets, private model weights, or unrelated work into the public folder.

Before copying the approved asset to public, run:

```sh
node scripts/verify-cinematic-assets.mjs "/absolute/path/nyra-character.glb"
```

This structural gate does not validate shape, face, skin deformation, available VRAM, or frame rate. Review silhouettes, boots/hair/crown, facial identity, skin and cloth motion, texture bleed, clipping and chapter transitions in Blender, then in-browser desktop and mobile. Measure with the character and environment together. Only after approved visual QA, copy the approved asset into `public/cinematic/nyra-character.glb` and change the explicit `character` entry in `src/app/cinematic/asset-contract.mjs` from null to `{url:"/cinematic/nyra-character.glb",clip:"NYRA_CHARACTER_32S"}`. Re-run asset and browser tests. No arbitrary remote URLs or automatic discovery are supported. The original Blender source generator is preserved in the separate delivered production kit; the staged Python copy generates its output beside itself and should be run from a dedicated working copy, never against production.

Rollback: discard the candidate patch/worktree before merge or revert the eventual preview-only commit. Do not delete the existing classic or spatial routes.
