# Plan: deploy the Effect UI site to Cloudflare with Alchemy

Status: done (2026-12-15). The site is served at <https://planetnik.opsydyn.xyz/>, and GitHub Pages is retired.
The later phases at the end are still to plan.

## Goal

Serve `apps/foldkit-site` (the Effect UI site, now React-free) from a Cloudflare Worker,
deployed by an Alchemy stack. This replaces GitHub Pages.

This is the first step of the Azure → Cloudflare move. It touches no Azure resource. Those
are the later phases at the end of this plan.

## Where things stand

- `.github/workflows/deploy.yml` deploys GitHub Pages at <https://opsydyn.github.io/planetnik/>.
  It runs on every push to `main` and every Monday at 06:00 UTC. Each run takes about 2½
  minutes.
- The live site is still **`apps/site`, the React site**. The workflow was never switched to
  `apps/foldkit-site`.
- Each run does the same steps: it runs the analysis (landscape mode, from
  `planetnik.config.json`, for the `alanpcurrie` org), builds the site with
  `PLANETNIK_LANDSCAPE_DATA_DIR`, and uploads `dist`.
- The Effect site is fully static: no adapter and no server routes. Its `base` is hard-coded
  to `/planetnik`. Every link and asset goes through `route()` / `BASE_URL`, so the base can
  be set from the environment.
- A local build is 185 files and 116 MB. The largest file is `movie-loop.mp4` at 10 MB. The
  largest pages are about 6 MB: the Code City pages and the action queue.
- The intelligence panel renders only when `PUBLIC_COPILOT_RUNTIME_URL` is set. The runtime
  is on paused Azure hosting, so the Pages site has no panel. That stays true for this step.

## Pattern to copy: `fold-kit-experiments/infra/tech-radar`

That stack is already proven, so this plan follows it:

| | tech radar | planetnik site (this plan) |
|---|---|---|
| Alchemy | `2.0.0-beta.88` (latest on npm) | same |
| Effect | 4.2 | 4.2.1. Alchemy's peer range is `~4.2.0`, so the repo keeps one copy of Effect |
| State | `Cloudflare.state()` | same |
| Stages | `prod`, `pr-<n>` for PRs labelled `preview`, `live_$USER` | same |
| Domain | `techradar.opsydyn.xyz` on prod; workers.dev elsewhere | `planetnik.opsydyn.xyz` |
| CI secrets | `TECH_RADAR_CLOUDFLARE_{API_TOKEN,ACCOUNT_ID}` | `PLANETNIK_CLOUDFLARE_{API_TOKEN,ACCOUNT_ID}` |

There is one deliberate difference. The tech radar renders pages per request, so it uses
`Website.Astro`. This site is static, so it uses an **assets-only Worker**: no script is
uploaded, and Cloudflare's asset layer serves every request.

## Design decisions

### 1. CI builds the site; Alchemy only deploys `dist`

`Website.StaticSite` can run the build itself, but it decides whether to rebuild by hashing
the files under its `cwd`. The weekly run brings **new analysis data from outside that
folder** while the source stays the same. The build would then be skipped and the old data
would ship.

Instead:
- CI keeps the analysis and build steps it has today.
- The stack declares `Cloudflare.Worker("Site", { assets: { directory: "…/dist", … } })`.
- Alchemy hashes `dist` itself. New data changes the hash, which triggers a deploy. An
  unchanged tree is a no-op.

### 2. Serve at `/` on the custom domain

- `astro.config.mjs` reads `base` from `PLANETNIK_BASE`, defaulting to `/planetnik`, so
  local builds and Pages keep working.
- The Cloudflare build sets `PLANETNIK_BASE=/`.
- Fallback: if any part of the site turns out to assume `/planetnik`, `AssetsProps` has a
  base-path option. That would keep the old base on the custom domain.

### 3. Asset routing

- `htmlHandling: "auto-trailing-slash"`, which matches Astro's `dir/index.html` output.
- `notFoundHandling: "404-page"`, which serves the site's own `404.html`.
- There is no Worker script, so nothing runs per request, and nothing is billed per request
  beyond the free asset serving.

### 4. Previews

- Same as the tech radar: a PR labelled `preview` gets stage `pr-<n>` on workers.dev, and a
  comment with its URL.
- Removing the label or closing the PR destroys the stage. The destroy job refuses any stage
  that isn't `pr-<n>`.
- Previews analyse **planetnik itself** (`single_repository`), not the landscape. That avoids
  needing `LANDSCAPE_GITHUB_TOKEN` and the org-wide run on PRs.

### 5. Cutover, then retire Pages

- Run both deploys side by side for one cycle and compare them.
- Then switch off the Pages deployment and unpublish the Pages site.
  `opsydyn.github.io/planetnik/` goes away; it gets no redirect page.

## Limits checked

Cloudflare's Workers static assets limits (checked 2026-12-14):
- 20,000 files per version on Free, 100,000 on Paid. The site is at 185.
- 25 MiB per file. The largest is 10 MB.

There is headroom, but page size grows with the landscape. The pages that grow (Code City,
the action queue) are 6 MB today. The workflow will check before deploying and fail with the
file's name if any file in `dist` is over 25 MiB.

## The stack (sketch)

`infra/site/alchemy.run.ts` goes in a new workspace (`infra/site`) that holds only the
Alchemy packages. The Azure Terraform in `infra/*.tf` stays where it is until Azure is
retired.

```ts
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect } from "effect"

const productionHost = "planetnik.opsydyn.xyz"

export default Alchemy.Stack(
  "planetnik-site",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage
    const site = yield* Cloudflare.Worker("Site", {
      // Built by CI (or `bun run deploy` locally) before Alchemy runs.
      assets: {
        directory: "../../apps/foldkit-site/dist",
        htmlHandling: "auto-trailing-slash",
        notFoundHandling: "404-page",
      },
      domain: stage === "prod" ? productionHost : null,
    })
    return { url: site.url }
  }),
)
```

Built in step 3 as sketched: the assets config sits flat beside `directory`, and the Worker's
address is `site.url`. Alchemy names the stage you deploy by hand `live_$USER`.

## CI: `deploy-site.yml` (alongside `deploy.yml`, then replacing it)

- **Triggers:** PR `labeled` / `unlabeled` / `synchronize` / `closed` events for previews,
  and `workflow_dispatch` for prod (step 4). Step 5 adds push to `main` (site, packages,
  stack, lockfile) and the Monday cron, once prod is live.
- **Steps:**
  1. Install.
  2. Analyse: landscape for prod, single repository for previews.
  3. `bun run build` in `apps/foldkit-site`, with `PLANETNIK_BASE=/`.
  4. Check file sizes.
  5. `bunx alchemy provider check-env --no-input`.
  6. `bunx alchemy deploy --stage "$STAGE" --yes --no-input`.
  7. Write the URL to the step summary, and comment it on the PR for previews.
- **Concurrency:** one group per stage, with `cancel-in-progress: false`, so two deploys
  never race for the state store.
- **Secrets:**
  - `PLANETNIK_CLOUDFLARE_ACCOUNT_ID`.
  - `PLANETNIK_CLOUDFLARE_API_TOKEN`, with the same scopes as the tech radar's token: Workers
    Scripts and Secrets Store (edit), plus Zone (read), DNS (edit) and Workers Routes (edit)
    on `opsydyn.xyz`. Make it with
    `bunx alchemy provider cloudflare token --name planetnik-ci …`.
  - `LANDSCAPE_GITHUB_TOKEN`, which already exists.

## Steps (each its own PR)

1. **Point Pages at the Effect site.**
   - `deploy.yml` builds `apps/foldkit-site` instead of `apps/site`.
   - This is useful whatever happens with Cloudflare, and it is the 1:1 port's own cutover.
2. **Make the base configurable.**
   - Add `PLANETNIK_BASE` to `astro.config.mjs`.
   - Build with `/`, then check internal links and assets across the built pages for anything
     that still assumes `/planetnik`.
3. **Add the stack.**
   - Create the `infra/site` workspace, `alchemy.run.ts`, a README (one-off profile and
     state bootstrap, as the tech radar does), an `infra` catalog, and knip/typecheck wiring.
   - First deploy by hand to `live_$USER`.
4. **Add the CI workflow and previews.**
   - Add `deploy-site.yml` and the two secrets.
   - Prove it on one PR labelled `preview`.
5. **Go live on prod.**
   - Deploy `prod` with the custom domain, by hand from the Actions tab.
   - Add push to `main` and the Monday cron to `deploy-site.yml`.
   - Run alongside Pages for a week and compare the two sites page by page.
6. **Retire Pages.** Done 2026-12-15, a week early, once both sites served the redacted build.
   - `deploy.yml` is deleted.
   - The Pages site is unpublished, so `opsydyn.github.io/planetnik/` no longer answers.
   - The site's base path defaults to `/`.

## Later phases (the rest of Azure → Cloudflare, to plan separately)

- **Copilot runtime** (`apps/copilot-runtime`): run CopilotKit's runtime as a Worker, with
  the OpenAI key in Secrets Store. The panel then returns via `PUBLIC_COPILOT_RUNTIME_URL`.
  To check: that the runtime's Node dependencies run under `nodejs_compat`.
- **Datasets** (`deploy-datasets.yml`, Azure Files): move them to R2. Previews could then
  read the latest prod dataset instead of analysing again.
- **Runtime API and hosted app** (`apps/runtime`, `apps/app`; Postgres through Drizzle,
  Better Auth): these are Container Apps today. The candidates are Workers plus Hyperdrive or
  D1, or Cloudflare Containers. This is the largest piece, and it needs its own assessment.
- **Retire** `infra/*.tf`, the ACR, and the Azure workflows.

## Decisions (2026-12-14)

1. **Hostname:** `planetnik.opsydyn.xyz`.
2. **Old Pages address:** dropped. `opsydyn.github.io/planetnik/` goes away at cutover,
   with no redirect page.
3. **PR previews:** analyse planetnik alone (`single_repository`). This is fast and needs no
   org token.
