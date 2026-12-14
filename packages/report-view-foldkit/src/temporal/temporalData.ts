/**
 * The temporal dependency rows behind the temporal-files page, in the compact
 * form the page fetches, and everything the explorer shows of them.
 *
 * The React page put every row in its HTML, which for planetnik's own history
 * is 236,147 rows and 105 MB. The Effect page fetches them instead, as a file
 * that names each path and date once and stores the rows column by column.
 */

import { buildTemporalForceGraph } from "@planetnik/report-data/lib/forceGraph"
import { Schema } from "effect"

import type { ForceGraphEdge, ForceGraphNode } from "../graphs/forceGraph.js"
import type { GridRow } from "../tables/grid.js"

export const ALL_PERIODS_KEY = "all_periods"
const CHART_ITEMS = 12

export type TemporalRow = Readonly<{
  periodKey: string
  periodLabel: string
  periodDays: number
  file1: string
  file2: string
  sameCommits: number
  commitsFile1: number
  commitsFile2: number
  /** The day of the latest shared commit, `YYYY-MM-DD`, or "" when unknown. */
  latestCommit: string
}>

export type TemporalSection = Readonly<{
  periodKey: string
  periodLabel: string
  periodDays: number
  rows: ReadonlyArray<TemporalRow>
}>

const Column = Schema.Array(Schema.Number)

export const TemporalPayload = Schema.Struct({
  files: Schema.Array(Schema.String),
  dates: Schema.Array(Schema.String),
  sections: Schema.Array(
    Schema.Struct({
      periodKey: Schema.String,
      periodLabel: Schema.String,
      periodDays: Schema.Number,
      /** Indexes into `files`. */
      file1: Column,
      file2: Column,
      sameCommits: Column,
      commitsFile1: Column,
      commitsFile2: Column,
      /** Indexes into `dates`. */
      latestCommit: Column,
    }),
  ),
})
export type TemporalPayload = typeof TemporalPayload.Type

const indexer = () => {
  const values: Array<string> = []
  const indexes = new Map<string, number>()
  const indexOf = (value: string): number => {
    const found = indexes.get(value)
    if (found !== undefined) return found
    indexes.set(value, values.length)
    values.push(value)
    return values.length - 1
  }
  return { values, indexOf }
}

export const encodeTemporalPayload = (sections: ReadonlyArray<TemporalSection>): TemporalPayload => {
  const files = indexer()
  const dates = indexer()
  return {
    sections: sections.map((section) => ({
      periodKey: section.periodKey,
      periodLabel: section.periodLabel,
      periodDays: section.periodDays,
      file1: section.rows.map((row) => files.indexOf(row.file1)),
      file2: section.rows.map((row) => files.indexOf(row.file2)),
      sameCommits: section.rows.map((row) => row.sameCommits),
      commitsFile1: section.rows.map((row) => row.commitsFile1),
      commitsFile2: section.rows.map((row) => row.commitsFile2),
      latestCommit: section.rows.map((row) => dates.indexOf(row.latestCommit)),
    })),
    files: files.values,
    dates: dates.values,
  }
}

export const decodeTemporalPayload = (payload: TemporalPayload): ReadonlyArray<TemporalSection> =>
  payload.sections.map((section) => ({
    periodKey: section.periodKey,
    periodLabel: section.periodLabel,
    periodDays: section.periodDays,
    rows: section.file1.map((file1, index) => ({
      periodKey: section.periodKey,
      periodLabel: section.periodLabel,
      periodDays: section.periodDays,
      file1: payload.files[file1] ?? "",
      file2: payload.files[section.file2[index] ?? -1] ?? "",
      sameCommits: section.sameCommits[index] ?? 0,
      commitsFile1: section.commitsFile1[index] ?? 0,
      commitsFile2: section.commitsFile2[index] ?? 0,
      latestCommit: payload.dates[section.latestCommit[index] ?? -1] ?? "",
    })),
  }))

export const shortPath = (path: string): string => {
  const parts = path.split("/")
  return parts.length > 2 ? `.../${parts.slice(-2).join("/")}` : path
}

export const overlapPercent = (row: Pick<TemporalRow, "sameCommits" | "commitsFile1" | "commitsFile2">): number => {
  const baseline = Math.min(row.commitsFile1, row.commitsFile2)
  return baseline <= 0 ? 0 : Math.round((row.sameCommits / baseline) * 100)
}

// The React explorer's order: most shared commits, then most recent, then by path.
const compareRows = (left: TemporalRow, right: TemporalRow): number =>
  right.sameCommits - left.sameCommits ||
  right.latestCommit.localeCompare(left.latestCommit) ||
  left.file1.localeCompare(right.file1) ||
  left.file2.localeCompare(right.file2)

const matchesQuery = (row: TemporalRow, query: string): boolean =>
  [
    row.periodLabel,
    row.file1,
    row.file2,
    row.latestCommit,
    String(row.sameCommits),
    String(row.commitsFile1),
    String(row.commitsFile2),
  ]
    .join(" ")
    .toLowerCase()
    .includes(query)

export type BarItem = Readonly<{ label: string; value: number }>

export type TemporalView = Readonly<{
  periodKey: string
  periodLabel: string
  /** The rows in the period before the search. */
  totalRows: number
  rows: ReadonlyArray<TemporalRow>
  uniqueFiles: number
  strongest: TemporalRow | undefined
  averageSharedCommits: number
  latestCommit: string
  pairChart: ReadonlyArray<BarItem>
  hotspotChart: ReadonlyArray<BarItem>
  graph: Readonly<{ nodes: ReadonlyArray<ForceGraphNode>; edges: ReadonlyArray<ForceGraphEdge> }>
  gridRows: ReadonlyArray<GridRow>
}>

// Sorting the whole dataset is the slow part, and each period's order never
// changes, so it is done once per period.
const sortedPeriods = new WeakMap<ReadonlyArray<TemporalSection>, Map<string, ReadonlyArray<TemporalRow>>>()

const periodRows = (sections: ReadonlyArray<TemporalSection>, periodKey: string): ReadonlyArray<TemporalRow> => {
  const byPeriod = sortedPeriods.get(sections) ?? new Map<string, ReadonlyArray<TemporalRow>>()
  sortedPeriods.set(sections, byPeriod)
  const found = byPeriod.get(periodKey)
  if (found !== undefined) return found
  const rows =
    periodKey === ALL_PERIODS_KEY
      ? sections.flatMap((section) => section.rows)
      : (sections.find((section) => section.periodKey === periodKey)?.rows ?? [])
  const sorted = rows.toSorted(compareRows)
  byPeriod.set(periodKey, sorted)
  return sorted
}

/** Everything the explorer shows for a period and a search, as the React explorer derived it. */
export const deriveTemporalView = (
  sections: ReadonlyArray<TemporalSection>,
  periodKey: string,
  query: string,
): TemporalView => {
  const section = sections.find((candidate) => candidate.periodKey === periodKey)
  const resolvedKey = section === undefined ? ALL_PERIODS_KEY : periodKey
  const active = periodRows(sections, resolvedKey)
  const normalized = query.trim().toLowerCase()
  const rows = normalized === "" ? active : active.filter((row) => matchesQuery(row, normalized))

  const hotspots = new Map<string, number>()
  for (const row of rows) {
    hotspots.set(row.file1, (hotspots.get(row.file1) ?? 0) + row.sameCommits)
    hotspots.set(row.file2, (hotspots.get(row.file2) ?? 0) + row.sameCommits)
  }

  const graph = buildTemporalForceGraph(rows.map((row) => ({ ...row })))

  return {
    periodKey: resolvedKey,
    periodLabel: section?.periodLabel ?? "All Periods",
    totalRows: active.length,
    rows,
    uniqueFiles: hotspots.size,
    strongest: rows[0],
    averageSharedCommits:
      rows.length === 0 ? 0 : Math.round((rows.reduce((sum, row) => sum + row.sameCommits, 0) / rows.length) * 10) / 10,
    latestCommit: rows.reduce((latest, row) => (row.latestCommit > latest ? row.latestCommit : latest), "") || "—",
    pairChart: rows.slice(0, CHART_ITEMS).map((row) => ({
      label: `${shortPath(row.file1)} ↔ ${shortPath(row.file2)}`,
      value: row.sameCommits,
    })),
    hotspotChart: [...hotspots.entries()]
      .toSorted((left, right) => right[1] - left[1])
      .slice(0, CHART_ITEMS)
      .map(([path, value]) => ({ label: shortPath(path), value })),
    graph: {
      nodes: graph.nodes.map(({ meta, href, ...node }) => ({
        ...node,
        ...(meta === undefined ? {} : { meta }),
        ...(href === undefined ? {} : { href }),
      })),
      edges: graph.edges.map(({ meta, ...edge }) => ({ ...edge, ...(meta === undefined ? {} : { meta }) })),
    },
    gridRows: rows.map((row) => ({
      id: `${row.periodKey}:${row.file1}:${row.file2}`,
      periodLabel: row.periodLabel,
      file1: row.file1,
      file2: row.file2,
      sameCommits: row.sameCommits,
      overlap: overlapPercent(row),
      commitsFile1: row.commitsFile1,
      commitsFile2: row.commitsFile2,
      latestCommit: row.latestCommit,
    })),
  }
}
