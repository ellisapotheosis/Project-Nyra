# Project Nyra public landing

This project is a static marketing site. The broker application and its APIs
remain separate in `apps/projectnyra`. Do not add authenticated routes, middleware,
or server actions here. The build uses no Cloudflare credentials; only the
production publish step on the main branch receives them.

Run from this directory after the repository's frozen install:

```sh
node --test scripts/verify-static-export.test.mjs
pnpm run build:cf
```

The verified upload target is `out/`; it must not contain a Worker, Pages
Functions, or symbolic links. Publish through the existing **Deploy Project
Nyra Landing to Cloudflare Pages** workflow to the `projectnyra-landing`
Pages project. A pull request builds and verifies but never deploys.

Why this matters: [run 50042122826](https://github.com/ellisapotheosis/Project-Nyra/actions/runs/50042122826)
built the old OpenNext Worker successfully, but Cloudflare refused that Worker
deployment (84 environment variables versus 64 on Workers Free). Static
Direct Upload does not ship that Worker. There is no need to delete existing
Cloudflare settings or move to a paid plan for the static marketing site.

- [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports)
- [Cloudflare Pages static Next.js](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/)
