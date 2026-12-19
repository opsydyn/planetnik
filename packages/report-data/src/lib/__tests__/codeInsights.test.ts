import { describe, expect, test } from "bun:test"
import {
  distinctNames,
  fileAgeLead,
  fileChurnLead,
  fileSizeLead,
  temporalLead,
  unitComplexityLead,
  unitSizeLead,
} from "../insights/code.js"

describe("distinctNames", () => {
  test("keeps the base names when they differ", () => {
    expect(distinctNames("src/a.ts", "lib/b.ts")).toEqual(["a.ts", "b.ts"])
  })

  test("adds folders until two files of one name differ", () => {
    expect(distinctNames("packages/report-view-foldkit/package.json", "apps/foldkit-site/package.json")).toEqual([
      "report-view-foldkit/package.json",
      "foldkit-site/package.json",
    ])
    expect(distinctNames("a/b/index.ts", "index.ts")).toEqual(["b/index.ts", "index.ts"])
  })
})

describe("fileSizeLead", () => {
  test("counts the files over 1,000 lines and their share of the code", () => {
    expect(
      fileSizeLead([
        { name: "src/big.ts", linesOfCode: 2345 },
        { name: "src/large.ts", linesOfCode: 1200 },
        { name: "src/small.ts", linesOfCode: 455 },
      ]),
    ).toBe("2 of the 3 files are longer than 1,000 lines, with 89% of the code. The longest is big.ts, at 2,345 lines.")
    expect(
      fileSizeLead([
        { name: "a.ts", linesOfCode: 1001 },
        { name: "b.ts", linesOfCode: 10 },
      ]),
    ).toBe("1 of the 2 files is longer than 1,000 lines, with 99% of the code. The longest is a.ts, at 1,001 lines.")
  })

  test("falls back to the band below, then says all are short", () => {
    expect(
      fileSizeLead([
        { name: "a.ts", linesOfCode: 812 },
        { name: "b.ts", linesOfCode: 40 },
      ]),
    ).toBe(
      "No file is longer than 1,000 lines, but 1 of the 2 files is longer than 500. The longest is a.ts, at 812 lines.",
    )
    expect(
      fileSizeLead([
        { name: "a.ts", linesOfCode: 40 },
        { name: "b.ts", linesOfCode: 12 },
      ]),
    ).toBe("All 2 files are 500 lines or shorter.")
    expect(fileSizeLead([])).toBe("No files were found.")
  })
})

describe("unitSizeLead", () => {
  test("uses the unit bands: over 100 lines, then over 50", () => {
    expect(
      unitSizeLead([
        { name: "CodeAnalyzer.analyze", linesOfCode: 466 },
        { name: "Palette.resolve", linesOfCode: 60 },
        { name: "FormattingUtils.pad", linesOfCode: 28 },
      ]),
    ).toBe(
      "1 of the 3 units is longer than 100 lines, with 84% of the lines in units. The longest is CodeAnalyzer.analyze, at 466 lines.",
    )
    expect(unitSizeLead([{ name: "Palette.resolve", linesOfCode: 60 }])).toBe(
      "No unit is longer than 100 lines, but the one unit is longer than 50. The longest is Palette.resolve, at 60 lines.",
    )
    expect(unitSizeLead([{ name: "pad", linesOfCode: 8 }])).toBe("The one unit is 50 lines or shorter.")
  })
})

describe("unitComplexityLead", () => {
  test("counts the very complex units and names the most complex", () => {
    expect(
      unitComplexityLead([
        { name: "CodeAnalyzer.analyze", mcCabeIndex: 48 },
        { name: "ForceGraph.tick", mcCabeIndex: 18 },
        { name: "Palette.resolve", mcCabeIndex: 4 },
      ]),
    ).toBe(
      "1 of the 3 units is very complex, with a McCabe index over 25. The most complex is CodeAnalyzer.analyze, at 48.",
    )
  })

  test("falls back to the complex band, then says all are simple or moderate", () => {
    expect(
      unitComplexityLead([
        { name: "ForceGraph.tick", mcCabeIndex: 18 },
        { name: "Treemap.layout", mcCabeIndex: 12 },
        { name: "Palette.resolve", mcCabeIndex: 4 },
      ]),
    ).toBe(
      "No unit is very complex, but 2 of the 3 have a McCabe index over 10. The most complex is ForceGraph.tick, at 18.",
    )
    expect(
      unitComplexityLead([
        { name: "a", mcCabeIndex: 4 },
        { name: "b", mcCabeIndex: 2 },
      ]),
    ).toBe("All 2 units have a McCabe index of 10 or under.")
    expect(unitComplexityLead([])).toBe("No units were found.")
  })
})

describe("fileAgeLead", () => {
  test("says how old the repository is and on how many days it changed", () => {
    expect(fileAgeLead({ ageDays: 276, activeDays: 36 })).toBe(
      "The repository is 276 days old and changed on 36 of those days.",
    )
    expect(fileAgeLead({ ageDays: 1, activeDays: null })).toBe("The repository is 1 day old.")
  })

  test("is undefined without a history", () => {
    expect(fileAgeLead({ ageDays: null, activeDays: null })).toBeUndefined()
    expect(fileAgeLead({ ageDays: 0, activeDays: 0 })).toBeUndefined()
  })
})

describe("fileChurnLead", () => {
  test("names the most changed file", () => {
    expect(fileChurnLead({ path: "apps/runtime/src/report-datasets.ts", commits: 45, contributors: 3 })).toBe(
      "The most changed file is report-datasets.ts: 45 commits by 3 contributors.",
    )
    expect(fileChurnLead({ path: "a.ts", commits: 1 })).toBe("The most changed file is a.ts: 1 commit.")
  })

  test("says when no file has a history", () => {
    expect(fileChurnLead(undefined)).toBe("No file has a change history.")
  })
})

describe("temporalLead", () => {
  const pair = (file1: string, file2: string, sameCommits: number) => ({ file1, file2, sameCommits })

  test("counts the pairs in the longest period and names the strongest", () => {
    expect(
      temporalLead([
        { periodDays: 30, rows: [pair("a.ts", "b.ts", 3)] },
        {
          periodDays: 180,
          rows: [pair("a.ts", "b.ts", 5), pair("packages/x/package.json", "apps/y/package.json", 12)],
        },
      ]),
    ).toBe(
      "2 pairs of files changed together in the last 180 days. The two most often changed together are x/package.json and y/package.json, in 12 commits.",
    )
  })

  test("is undefined with no pairs", () => {
    expect(temporalLead([])).toBeUndefined()
    expect(temporalLead([{ periodDays: 30, rows: [] }])).toBeUndefined()
  })
})
