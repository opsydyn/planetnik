import { landscapeRepositoryRedirects } from "@planetnik/report-data/lib/landscapeRoutes"
import type { APIRoute } from "astro"
import { getCollection } from "astro:content"

// Writes dist/_redirects, which Cloudflare's asset layer reads and does not serve.
// Astro skips page files whose names start with an underscore, so the name comes
// from the parameter. Only a landscape whose repository addresses moved needs one.
export const prerender = true

export async function getStaticPaths() {
  const repositories = await getCollection("landscapeRepositories")
  const { rules, dropped } = landscapeRepositoryRedirects(repositories.map((repository) => repository.data.repoKey))
  if (dropped.length > 0) {
    console.warn(
      `_redirects: Cloudflare reads at most 100 wildcard rules, so pages under the old addresses of ${dropped.length} repositories will not redirect: ${dropped.join(", ")}`,
    )
  }
  return rules.length === 0 ? [] : [{ params: { redirects: "_redirects" }, props: { rules } }]
}

export const GET: APIRoute = ({ props }) =>
  new Response(`${(props as { rules: string[] }).rules.join("\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
