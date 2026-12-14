import { describe, expect, test } from "bun:test"
import { Schema } from "effect"

import {
  ALL_PERIODS_KEY,
  decodeTemporalPayload,
  deriveTemporalView,
  encodeTemporalPayload,
  overlapPercent,
  shortPath,
  type TemporalRow,
  TemporalPayload,
  type TemporalSection,
} from "../temporal/temporalData.js"

const row = (
  periodKey: string,
  file1: string,
  file2: string,
  sameCommits: number,
  latestCommit = "2026-12-01",
): TemporalRow => ({
  periodKey,
  periodLabel: periodKey === "30_days" ? "Past 30 Days" : "Past 90 Days",
  periodDays: periodKey === "30_days" ? 30 : 90,
  file1,
  file2,
  sameCommits,
  commitsFile1: 4,
  commitsFile2: 8,
  latestCommit,
})

const sections: ReadonlyArray<TemporalSection> = [
  {
    periodKey: "30_days",
    periodLabel: "Past 30 Days",
    periodDays: 30,
    rows: [row("30_days", "apps/site/src/a.ts", "apps/site/src/b.ts", 2, "2026-12-10")],
  },
  {
    periodKey: "90_days",
    periodLabel: "Past 90 Days",
    periodDays: 90,
    rows: [
      row("90_days", "packages/x/one.ts", "packages/x/two.ts", 3, "2026-11-02"),
      row("90_days", "apps/site/src/a.ts", "apps/site/src/b.ts", 3, "2026-12-11"),
      row("90_days", "packages/x/one.ts", "apps/site/src/a.ts", 1),
    ],
  },
]

describe("temporal payload", () => {
  test("round-trips through its compact JSON form", () => {
    const payload = encodeTemporalPayload(sections)
    const json = JSON.parse(JSON.stringify(payload))
    const decoded = decodeTemporalPayload(Schema.decodeUnknownSync(TemporalPayload)(json))
    expect(decoded.map((section) => section.rows)).toEqual(sections.map((section) => section.rows))
  })

  test("names each file and date once", () => {
    const payload = encodeTemporalPayload(sections)
    expect(payload.files).toHaveLength(4)
    expect(payload.dates).toHaveLength(4)
  })
})

describe("temporal view", () => {
  test("all periods come first, sorted by shared commits, then latest commit, then path", () => {
    const view = deriveTemporalView(sections, ALL_PERIODS_KEY, "")
    expect(view.periodLabel).toBe("All Periods")
    expect(view.totalRows).toBe(4)
    expect(view.rows.map((visible) => [visible.sameCommits, visible.latestCommit])).toEqual([
      [3, "2026-12-11"],
      [3, "2026-11-02"],
      [2, "2026-12-10"],
      [1, "2026-12-01"],
    ])
  })

  test("a period shows only its own rows", () => {
    const view = deriveTemporalView(sections, "30_days", "")
    expect(view.rows).toHaveLength(1)
    expect(view.periodLabel).toBe("Past 30 Days")
  })

  test("search matches paths, period labels, dates and counts, ignoring case", () => {
    expect(deriveTemporalView(sections, ALL_PERIODS_KEY, "PACKAGES/X").rows).toHaveLength(2)
    expect(deriveTemporalView(sections, ALL_PERIODS_KEY, "past 30").rows).toHaveLength(1)
    expect(deriveTemporalView(sections, ALL_PERIODS_KEY, "2026-11").rows).toHaveLength(1)
    expect(deriveTemporalView(sections, ALL_PERIODS_KEY, "nothing").rows).toHaveLength(0)
  })

  test("sums up the visible pairs", () => {
    const view = deriveTemporalView(sections, ALL_PERIODS_KEY, "")
    expect(view.uniqueFiles).toBe(4)
    expect(view.strongest?.sameCommits).toBe(3)
    expect(view.latestCommit).toBe("2026-12-11")
    expect(view.averageSharedCommits).toBe(2.3)
  })

  test("charts the strongest pairs and the files in the most shared commits", () => {
    const view = deriveTemporalView(sections, "90_days", "")
    expect(view.pairChart[0]).toEqual({ label: ".../src/a.ts ↔ .../src/b.ts", value: 3 })
    expect(view.hotspotChart[0]).toEqual({ label: ".../src/a.ts", value: 4 })
  })

  test("builds the force graph and the table rows from the visible pairs", () => {
    const view = deriveTemporalView(sections, "90_days", "")
    expect(view.graph.nodes).toHaveLength(4)
    expect(view.graph.edges).toHaveLength(3)
    expect(view.gridRows[0]).toMatchObject({ sameCommits: 3, overlap: 75, latestCommit: "2026-12-11" })
  })
})

describe("temporal helpers", () => {
  test("shortens a path to its last two parts", () => {
    expect(shortPath("a/b/c/d.ts")).toBe(".../c/d.ts")
    expect(shortPath("c/d.ts")).toBe("c/d.ts")
  })

  test("measures overlap against the less-changed file", () => {
    expect(overlapPercent({ sameCommits: 3, commitsFile1: 4, commitsFile2: 8 })).toBe(75)
    expect(overlapPercent({ sameCommits: 3, commitsFile1: 0, commitsFile2: 8 })).toBe(0)
  })
})
