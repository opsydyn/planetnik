import type { APIRoute } from "astro"
import { getCollection } from "astro:content"
import { buildSearchDocuments } from "@planetnik/report-data/lib/search/buildSearchDocuments"
import type { SearchIndexPayload } from "@planetnik/report-data/lib/search/types"

export const prerender = true

let cachedPayload: SearchIndexPayload | null = null

export const GET: APIRoute = async () => {
  if (cachedPayload) {
    return Response.json(cachedPayload, {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    })
  }

  const documents = await buildSearchDocuments({ getCollection })

  cachedPayload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    documents,
  }

  return Response.json(cachedPayload, {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  })
}
