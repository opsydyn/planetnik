/*
 * The Effect UI site on Cloudflare: an assets-only Worker serving apps/foldkit-site's build.
 * No script is uploaded, and Cloudflare's asset layer answers every request itself.
 *
 * The site is built before Alchemy runs, from the analysis CI has just made, and Alchemy
 * deploys whatever is in dist. It hashes dist, so new data deploys even when no source
 * changed, and an unchanged build is a no-op. check-dist.ts refuses a build made under
 * /planetnik, holding a file Cloudflare cannot serve, or holding a contributor address.
 *
 *   bun run plan      # what a deploy would change, for your dev_$USER stage
 *   bun run deploy    # build the site at / and deploy it
 *   bun run destroy   # remove the stage
 */
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect } from "effect"

/** Where production is served. */
const productionHost = "planetnik.opsydyn.xyz"

export default Alchemy.Stack(
  "planetnik-site",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    // Production answers at its own hostname on the opsydyn.xyz zone; previews and personal
    // stages keep their workers.dev addresses. Cloudflare creates the DNS record and the
    // certificate.
    const stage = yield* Alchemy.Stage
    const site = yield* Cloudflare.Worker("Site", {
      assets: {
        directory: "../../apps/foldkit-site/dist",
        // Astro writes each page as <path>/index.html.
        htmlHandling: "auto-trailing-slash",
        // An address with no file gets the site's own 404 page.
        notFoundHandling: "404-page",
      },
      domain: stage === "prod" ? productionHost : null,
    })
    return { url: site.url }
  }),
)
