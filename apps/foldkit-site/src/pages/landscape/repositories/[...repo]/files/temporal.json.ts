import { getLandscapeRepoRouteParam } from "@planetnik/report-data/lib/landscape"
import { encodeTemporalPayload } from "@planetnik/report-view-foldkit/temporal/temporalData"
import type { APIRoute } from "astro"
import { getCollection } from "astro:content"

import { landscapeTemporalSections } from "../../../../../lib/landscapeTemporalSections"

// A landscape repository's temporal rows, fetched by its files page as the
// single-repository explorer fetches /files/temporal.json.
export const prerender = true

export async function getStaticPaths() {
  const repositories = await getCollection("landscapeRepositories")
  return repositories.map((repository) => ({
    params: { repo: getLandscapeRepoRouteParam(repository.data.repoKey) },
    props: { repoKey: repository.data.repoKey },
  }))
}

export const GET: APIRoute = ({ props }) =>
  Response.json(encodeTemporalPayload(landscapeTemporalSections((props as { repoKey: string }).repoKey)), {
    headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" },
  })
