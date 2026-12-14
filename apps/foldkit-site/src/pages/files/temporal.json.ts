import { encodeTemporalPayload } from "@planetnik/report-view-foldkit/temporal/temporalData"
import type { APIRoute } from "astro"

import { temporalSections } from "../../lib/temporalSections"

// The rows behind the temporal-files explorer. The React page put them in its
// HTML (105 MB for planetnik's own history); the Effect page fetches them from
// here, in a form that names each path and date once.
export const prerender = true

export const GET: APIRoute = async () =>
  Response.json(encodeTemporalPayload(await temporalSections()), {
    headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" },
  })
