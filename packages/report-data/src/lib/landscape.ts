import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { resolveDataDir } from "../loaders/planetnik-loader"

export {
  getLandscapeContributorHref,
  getLandscapeRepoRouteParam,
  getLandscapeRepositoryCodeCityHref,
  getLandscapeRepositoryCommitsHref,
  getLandscapeRepositoryComponentsHref,
  getLandscapeRepositoryContributorHref,
  getLandscapeRepositoryContributorsHref,
  getLandscapeRepositoryControlsHref,
  getLandscapeRepositoryCouplingHref,
  getLandscapeRepositoryDependenciesHref,
  getLandscapeRepositoryDuplicationHref,
  getLandscapeRepositoryFilePageHref,
  getLandscapeRepositoryHotspotsHref,
  getLandscapeRepositoryHref,
  getLandscapeRepositoryImpactHref,
  getLandscapeRepositoryMetricsHref,
  getLandscapeRepositoryUnitPageHref,
  mapLandscapeRepositoryRoute,
} from "./landscapeRoutes"

/** The files a repository's Team Topology reads, one per period, keyed by the period's label. */
export const LANDSCAPE_PEOPLE_DEPENDENCY_FILES = {
  "All Time": "people_dependencies.json",
  "1 Year": "people_dependencies_365d.json",
  "6 Months": "people_dependencies_180d.json",
  Quarter: "people_dependencies_90d.json",
  Month: "people_dependencies_30d.json",
} as const

function resolveLandscapeAnalysisRoot(dataDir = resolveDataDir()): string {
  return resolve(dataDir, "../../..")
}

function resolveLandscapeRepoDataDir(repoKey: string, dataDir = resolveDataDir()): string {
  return join(resolveLandscapeAnalysisRoot(dataDir), repoKey, "data")
}

export function readLandscapeRepoJson<T>(repoKey: string, fileName: string, dataDir = resolveDataDir()): T | null {
  const path = join(resolveLandscapeRepoDataDir(repoKey, dataDir), fileName)
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, "utf-8")) as T
}

export function readLandscapeRepoContributorDetailJson<T>(
  repoKey: string,
  email: string,
  dataDir = resolveDataDir(),
): T | null {
  const fileName = `${encodeURIComponent(email)}.json`
  const path = join(resolveLandscapeRepoDataDir(repoKey, dataDir), "contributor_details", fileName)
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, "utf-8")) as T
}

const hasTopologyCache = new Map<string, boolean>()

/**
 * Whether any period of the repository's people dependency data links two people. Every repository
 * page's sidebar asks, so the answer is kept for the build rather than read again each time.
 */
export function landscapeRepositoryHasTopology(repoKey: string, dataDir = resolveDataDir()): boolean {
  const key = `${dataDir}\0${repoKey}`
  const cached = hasTopologyCache.get(key)
  if (cached !== undefined) return cached
  const hasTopology = Object.values(LANDSCAPE_PEOPLE_DEPENDENCY_FILES).some(
    (fileName) => (readLandscapeRepoJson<unknown[]>(repoKey, fileName, dataDir)?.length ?? 0) > 0,
  )
  hasTopologyCache.set(key, hasTopology)
  return hasTopology
}
