# Golden Bukhara

Website for Golden Bukhara, a Bukharian food business in Wellington, New Zealand: a public site (Home, Build your own order, Leave a review) and an owner-only admin panel. It runs as one Cloudflare Worker (Astro) with D1 for data and R2 for photos.

- Design spec: [docs/superpowers/specs/2026-12-28-golden-bukhara-site-design.md](docs/superpowers/specs/2026-12-28-golden-bukhara-site-design.md)
- Implementation plan: [docs/superpowers/plans/2026-12-28-golden-bukhara-site.md](docs/superpowers/plans/2026-12-28-golden-bukhara-site.md)

## Local setup

Needs Node.js 22 or later. The project uses the Cloudflare CLI (`cf`, installed as a dev dependency) and `cloudflare.config.ts`; there is no Wrangler config file.

```sh
npm ci
cp .dev.vars.example .dev.vars   # fill in local values; never commit this file
npm run db:migrate:local         # create the local D1 tables
npm run db:seed:local            # add the menu, packages, settings and page texts (safe to rerun)
npm run dev                      # http://localhost:4321
```

Local data (D1, R2) lives in `.cloudflare/state` and is git-ignored.

## Checks

```sh
npm run typecheck   # generates Worker types, then astro check and tsc
npm run lint
npm test            # Vitest inside the Workers runtime, with a local D1
npm run preview     # production build served locally; GET /health returns {"ok":true,"db":1}
```
