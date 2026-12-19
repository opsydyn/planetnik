import { getContributorRouteParam } from "./contributors"
import { route } from "./route"

function encodeRouteSegment(value: string): string {
  return encodeURIComponent(value).replace(/%/g, "$")
}

/**
 * A repository's address reads the way its key does, `owner/repo`: each part of
 * the key is encoded on its own and the slashes kept. The pages take it as a
 * rest parameter, so a key with no owner stays one segment.
 */
export function getLandscapeRepoRouteParam(repoKey: string): string {
  return repoKey.split("/").map(encodeRouteSegment).join("/")
}

/** Before the addresses were readable, the whole key was one encoded segment: `owner$2Frepo`. */
function getLegacyLandscapeRepoRouteParam(repoKey: string): string {
  return encodeRouteSegment(repoKey)
}

/** Cloudflare reads at most this many rules with a wildcard from `_redirects`. */
const MAX_WILDCARD_REDIRECTS = 100

/**
 * The `_redirects` rules that send each repository's old address, and every page
 * under it, to the readable one with a permanent redirect. A key whose address
 * has not changed needs none. Cloudflare wants the exact rules before the
 * wildcard ones and reads at most 100 wildcards: past that, a repository keeps
 * its exact rule, and is named in `dropped` so the build can say so.
 */
export function landscapeRepositoryRedirects(repoKeys: ReadonlyArray<string>): {
  rules: string[]
  dropped: string[]
} {
  const moved = [...repoKeys]
    .sort((left, right) => left.localeCompare(right))
    .filter((repoKey) => getLegacyLandscapeRepoRouteParam(repoKey) !== getLandscapeRepoRouteParam(repoKey))
  const legacyHref = (repoKey: string) => route(`/landscape/repositories/${getLegacyLandscapeRepoRouteParam(repoKey)}`)
  const exact = moved.map((repoKey) => `${legacyHref(repoKey)} ${getLandscapeRepositoryHref(repoKey)}/ 301`)
  const wildcard = moved
    .slice(0, MAX_WILDCARD_REDIRECTS)
    .map((repoKey) => `${legacyHref(repoKey)}/* ${getLandscapeRepositoryHref(repoKey)}/:splat 301`)
  return { rules: [...exact, ...wildcard], dropped: moved.slice(MAX_WILDCARD_REDIRECTS) }
}

/**
 * A landscape build still writes the single-repository report's pages, with nothing in them. Each
 * sends the reader to the landscape's page of the same kind: its own version where it has one, the
 * list of repositories for a page every repository has, and the landscape dashboard for the rest.
 * A new page of the single-repository report belongs here too.
 */
const LANDSCAPE_PAGE_FOR_SINGLE_REPOSITORY_PAGE: Readonly<Record<string, string>> = {
  "/overview": "/landscape",
  "/metrics": "/landscape/repositories",
  "/components": "/landscape/repositories",
  "/code-city": "/landscape/repositories",
  "/coupling": "/landscape/repositories",
  "/dependencies": "/landscape/repositories",
  "/duplication": "/landscape/repositories",
  "/files/size": "/landscape/repositories",
  "/files/age": "/landscape/repositories",
  "/files/churn": "/landscape/repositories",
  "/files/temporal": "/landscape/repositories",
  "/units/size": "/landscape/repositories",
  "/units/complexity": "/landscape/repositories",
  "/units/complexity-ssr": "/landscape/repositories",
  "/contributors": "/landscape/contributors",
  "/commits": "/landscape/repositories",
  "/topology": "/landscape/topology",
  "/hotspots": "/landscape/repositories",
  "/impact": "/landscape/repositories",
  "/concerns": "/landscape",
  "/findings": "/landscape",
  "/controls": "/landscape/repositories",
  "/trends": "/landscape",
}

/**
 * The `_redirects` rules for a landscape build's single-repository pages. They are temporary,
 * because the same address is a real page in a single-repository build, and static, so they go
 * before any wildcard rule. Each address is listed with and without its trailing slash, so
 * neither depends on how Cloudflare matches the slash.
 */
export function singleRepositoryPageRedirects(): string[] {
  return Object.entries(LANDSCAPE_PAGE_FOR_SINGLE_REPOSITORY_PAGE).flatMap(([page, landscapePage]) => {
    const to = `${route(landscapePage)}/`
    return [`${route(page)} ${to} 302`, `${route(page)}/ ${to} 302`]
  })
}

/**
 * Every repository gets a Team Topology page only where its people dependency data links someone; the
 * others are not built. Their addresses go to the landscape's topology, which covers every repository.
 */
export function emptyRepositoryTopologyRedirects(repoKeys: ReadonlyArray<string>): string[] {
  const to = `${route("/landscape/topology")}/`
  return repoKeys.flatMap((repoKey) => {
    const from = `${getLandscapeRepositoryHref(repoKey)}/topology`
    return [`${from} ${to} 302`, `${from}/ ${to} 302`]
  })
}

export function getLandscapeRepositoryHref(repoKey: string): string {
  return route(`/landscape/repositories/${getLandscapeRepoRouteParam(repoKey)}`)
}

function getLandscapeRepositoryPageHref(repoKey: string, suffix = ""): string {
  const base = getLandscapeRepositoryHref(repoKey)
  if (!suffix || suffix === "/") return base
  return `${base}${suffix.startsWith("/") ? suffix : `/${suffix}`}`
}

export function getLandscapeContributorHref(email: string): string {
  return route(`/landscape/contributors/${getContributorRouteParam(email)}`)
}

export function getLandscapeRepositoryContributorHref(repoKey: string, email: string): string {
  return `${getLandscapeRepositoryHref(repoKey)}/contributors/${getContributorRouteParam(email)}`
}

export function getLandscapeRepositoryContributorsHref(repoKey: string): string {
  return `${getLandscapeRepositoryHref(repoKey)}/contributors`
}

export function getLandscapeRepositoryMetricsHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/metrics")
}

export function getLandscapeRepositoryCommitsHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/commits")
}

export function getLandscapeRepositoryComponentsHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/components")
}

export function getLandscapeRepositoryCodeCityHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/code-city")
}

export function getLandscapeRepositoryDuplicationHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/duplication")
}

export function getLandscapeRepositoryCouplingHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/coupling")
}

export function getLandscapeRepositoryDependenciesHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/dependencies")
}

export function getLandscapeRepositoryHotspotsHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/hotspots")
}

export function getLandscapeRepositoryImpactHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/impact")
}

export function getLandscapeRepositoryControlsHref(repoKey: string): string {
  return getLandscapeRepositoryPageHref(repoKey, "/controls")
}

export function getLandscapeRepositoryFilePageHref(
  repoKey: string,
  page: "size" | "age" | "churn" | "temporal",
): string {
  return getLandscapeRepositoryPageHref(repoKey, `/files/${page}`)
}

export function getLandscapeRepositoryUnitPageHref(repoKey: string, page: "size" | "complexity"): string {
  return getLandscapeRepositoryPageHref(repoKey, `/units/${page}`)
}

export function mapLandscapeRepositoryRoute(repoKey: string, href: string | null | undefined): string {
  if (!href) return getLandscapeRepositoryHref(repoKey)

  const directMappings: Record<string, string> = {
    "/": getLandscapeRepositoryHref(repoKey),
    "/metrics": getLandscapeRepositoryMetricsHref(repoKey),
    "/commits": getLandscapeRepositoryCommitsHref(repoKey),
    "/components": getLandscapeRepositoryComponentsHref(repoKey),
    "/code-city": getLandscapeRepositoryCodeCityHref(repoKey),
    "/duplication": getLandscapeRepositoryDuplicationHref(repoKey),
    "/coupling": getLandscapeRepositoryCouplingHref(repoKey),
    "/dependencies": getLandscapeRepositoryDependenciesHref(repoKey),
    "/hotspots": getLandscapeRepositoryHotspotsHref(repoKey),
    "/impact": getLandscapeRepositoryImpactHref(repoKey),
    "/controls": getLandscapeRepositoryControlsHref(repoKey),
    "/files/size": getLandscapeRepositoryFilePageHref(repoKey, "size"),
    "/files/age": getLandscapeRepositoryFilePageHref(repoKey, "age"),
    "/files/churn": getLandscapeRepositoryFilePageHref(repoKey, "churn"),
    "/files/temporal": getLandscapeRepositoryFilePageHref(repoKey, "temporal"),
    "/units/size": getLandscapeRepositoryUnitPageHref(repoKey, "size"),
    "/units/complexity": getLandscapeRepositoryUnitPageHref(repoKey, "complexity"),
    "/contributors": getLandscapeRepositoryPageHref(repoKey, "/contributors"),
    "/topology": getLandscapeRepositoryPageHref(repoKey, "/topology"),
  }

  return directMappings[href] ?? href
}
