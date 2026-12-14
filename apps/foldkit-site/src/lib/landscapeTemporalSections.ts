import { readLandscapeRepoJson } from "@planetnik/report-data/lib/landscape"
import { normalizeTemporalCommit } from "@planetnik/report-data/lib/temporalCommit"
import type { TemporalSection } from "@planetnik/report-view-foldkit/temporal/temporalData"

interface RepoTemporalDependency {
  periodKey: string
  periodLabel: string
  periodDays: number
  file1: string
  file2: string
  sameCommits: number
  commitsFile1: number
  commitsFile2: number
  latestCommit: string
}

const cache = new Map<string, ReadonlyArray<TemporalSection>>()

/**
 * A landscape repository's temporal dependency rows by period, shortest period
 * first, as the React page grouped them. The page and its JSON both read them,
 * so each repository's file is read once per build.
 */
export const landscapeTemporalSections = (repoKey: string): ReadonlyArray<TemporalSection> => {
  const cached = cache.get(repoKey)
  if (cached) return cached
  const dependencies =
    readLandscapeRepoJson<{ dependencies?: RepoTemporalDependency[] }>(repoKey, "temporal_dependencies.json")
      ?.dependencies ?? []
  const groups = new Map<string, RepoTemporalDependency[]>()
  for (const dependency of dependencies) {
    const group = groups.get(dependency.periodKey) ?? []
    group.push(dependency)
    groups.set(dependency.periodKey, group)
  }
  const sections = [...groups.entries()]
    .map(([periodKey, group]) => {
      const first = group[0]!
      return {
        periodKey,
        periodLabel: first.periodLabel,
        periodDays: first.periodDays,
        rows: group
          .toSorted((left, right) => right.sameCommits - left.sameCommits)
          .map((dependency) => ({ ...dependency, latestCommit: normalizeTemporalCommit(dependency.latestCommit) })),
      }
    })
    .toSorted((left, right) => left.periodDays - right.periodDays)
  cache.set(repoKey, sections)
  return sections
}
