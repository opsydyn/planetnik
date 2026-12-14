import { buildSearchDocuments } from "@planetnik/report-data/lib/search/buildSearchDocuments"
import type { SearchIndexPayload } from "@planetnik/report-data/lib/search/types"
import type { APIRoute } from "astro"
import { getCollection } from "astro:content"

// The index the header's search fetches. Built by the same report-data code as
// apps/site's, so both sites search the same documents.
export const prerender = true

let cachedPayload: SearchIndexPayload | null = null

export const GET: APIRoute = async () => {
  cachedPayload ??= {
    version: 1,
    generatedAt: new Date().toISOString(),
    documents: await buildSearchDocuments({ getCollection }),
  }

  return Response.json(cachedPayload, {
    headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" },
  })
}
