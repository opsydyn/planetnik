# @planetnik/site-infra

The Alchemy stack that deploys `apps/foldkit-site` to Cloudflare. The Worker serves static assets only. See
`docs/cloudflare-site-deploy-plan.md`.

## What it deploys

The site is built first, then Alchemy uploads `apps/foldkit-site/dist`:

- **The build:** the site is built from whatever analysis data the environment points at, for the root.
- **The upload:** the Worker has no script, so Cloudflare's asset layer answers every request:
  - `auto-trailing-slash` serves Astro's `<path>/index.html` pages;
  - unknown addresses get the site's `404.html`.
- **When it redeploys:** Alchemy hashes `dist`. New data deploys even when no source changed, and an unchanged build
  is a no-op.

`check-dist.ts` runs before the upload. It refuses a `dist` that:
- is missing;
- was built under `/planetnik`, the path the retired GitHub Pages site used;
- holds a file over Cloudflare's 25 MiB static-asset limit;
- holds more files than a Worker version may (20,000);
- holds a contributor email address (it reports counts only).

## One Effect with the apps

Alchemy `2.0.0-beta.88` runs on Effect `~4.2.0`. This workspace takes `effect`, `@effect/platform-node` and
`@effect/platform-bun` from the root's `effect` catalog, like the apps, so the repo keeps one Effect (4.2.1). Only the
Alchemy packages come from the `infra` catalog.

## Use

Your Alchemy profile needs Cloudflare. Run these once:

```sh
bunx alchemy profile create planetnik
bunx alchemy profile edit --profile planetnik --add Cloudflare
bunx alchemy state bootstrap --backend cloudflare --profile planetnik
```

Then run these from this folder, with `ALCHEMY_PROFILE=planetnik` set:

```sh
bun run plan      # what a deploy would change, for your live_$USER stage
bun run deploy    # build the site at /, check it, and deploy it
bun run destroy   # remove the stage
```

`bun run deploy` builds from whatever data the environment points at. Set `PLANETNIK_LANDSCAPE_DATA_DIR` (or
`PLANETNIK_DATA_DIR`) as CI does, to deploy a landscape or a single repository.

## Stages

- **`live_$USER`:** the default when you run it by hand. Served on workers.dev.
- **`pr-<number>`:** previews from CI, for PRs labelled `preview`. Served on workers.dev.
- **`prod`:** deployed by `.github/workflows/deploy-site.yml` on pushes to `main`, every Monday, and by hand.
  Served at <https://planetnik.opsydyn.xyz/>. The stack attaches the hostname as a Workers custom
  domain on the `opsydyn.xyz` zone, and Cloudflare creates its DNS record and certificate.
