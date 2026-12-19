import { landscapeRepositoryHasTopology } from "@planetnik/report-data/lib/landscape"
import {
  emptyRepositoryTopologyRedirects,
  landscapeRepositoryRedirects,
  singleRepositoryPageRedirects,
} from "@planetnik/report-data/lib/landscapeRoutes"
import type { APIRoute } from "astro"
import { getCollection, getEntry } from "astro:content"

// Writes dist/_redirects, which Cloudflare's asset layer reads and does not serve.
// Astro skips page files whose names start with an underscore, so the name comes
// from the parameter. Only a landscape build needs one: it sends the empty
// single-repository pages to the landscape, and each repository's old address to
// its readable one. A repository with no Team Topology has its page's address sent
// to the landscape's.
export const prerender = true

export async function getStaticPaths() {
  const reportContext = await getEntry("reportContext", "context")
  if (reportContext?.data.reportMode !== "landscape") return []

  const repositories = await getCollection("landscapeRepositories")
  const repoKeys = repositories.map((repository) => repository.data.repoKey)
  const { rules, dropped } = landscapeRepositoryRedirects(repoKeys)
  const topologyRules = emptyRepositoryTopologyRedirects(
    repoKeys.filter((repoKey) => !landscapeRepositoryHasTopology(repoKey)),
  )
  if (dropped.length > 0) {
    console.warn(
      `_redirects: Cloudflare reads at most 100 wildcard rules, so pages under the old addresses of ${dropped.length} repositories will not redirect: ${dropped.join(", ")}`,
    )
  }
  // Cloudflare wants every static rule before the wildcard ones, and the page rules are all static.
  return [
    {
      params: { redirects: "_redirects" },
      props: { rules: [...singleRepositoryPageRedirects(), ...topologyRules, ...rules] },
    },
  ]
}

export const GET: APIRoute = ({ props }) =>
  new Response(`${(props as { rules: string[] }).rules.join("\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
