import { normalizeTemporalCommit } from "@planetnik/report-data/lib/temporalCommit"
import type { TemporalSection } from "@planetnik/report-view-foldkit/temporal/temporalData"
import { getCollection } from "astro:content"

/**
 * The temporal dependency rows by period, shortest period first, as the React
 * page grouped them. The page and its JSON both read them, so they are read
 * from the collection once per build.
 */
let cached: Promise<ReadonlyArray<TemporalSection>> | undefined

export const temporalSections = (): Promise<ReadonlyArray<TemporalSection>> => {
  cached ??= getCollection("temporalDeps").then((entries) => {
    const groups = new Map<string, Array<(typeof entries)[number]["data"]>>()
    for (const { data } of entries) {
      const group = groups.get(data.periodKey) ?? []
      group.push(data)
      groups.set(data.periodKey, group)
    }
    return [...groups.entries()]
      .map(([periodKey, group]) => {
        const first = group[0]!
        return {
          periodKey,
          periodLabel: first.periodLabel,
          periodDays: first.periodDays,
          rows: group
            .toSorted((left, right) => right.sameCommits - left.sameCommits)
            .map((data) => ({
              periodKey: data.periodKey,
              periodLabel: data.periodLabel,
              periodDays: data.periodDays,
              file1: data.file1,
              file2: data.file2,
              sameCommits: data.sameCommits,
              commitsFile1: data.commitsFile1,
              commitsFile2: data.commitsFile2,
              latestCommit: normalizeTemporalCommit(data.latestCommit),
            })),
        }
      })
      .toSorted((left, right) => left.periodDays - right.periodDays)
  })
  return cached
}
