import { describe, expect, test } from "bun:test"

import {
  chartColors,
  chartPalette,
  colorOnScale,
  foldToOther,
  orderedScale,
  SEVERITY_SCALE,
  seriesColor,
} from "../scaffold/palette.js"

describe("series palette", () => {
  test("has eight colours, none of them a status colour", () => {
    expect(chartPalette).toHaveLength(8)
    expect(new Set(chartPalette).size).toBe(8)
    for (const status of [chartColors.green, chartColors.yellow, chartColors.orange, chartColors.red]) {
      expect(chartPalette).not.toContain(status)
    }
  })

  test("never wraps: a ninth series is 'Other', not the first colour again", () => {
    expect(seriesColor(0)).toBe(chartPalette[0]!)
    expect(seriesColor(7)).toBe(chartPalette[7]!)
    expect(seriesColor(8)).toBe(chartColors.other)
    expect(seriesColor(20)).toBe(chartColors.other)
  })
})

describe("foldToOther", () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ label: `L${index}`, value: 10 - index }))

  test("keeps the largest seven and folds the rest into 'Other', so eight colours suffice", () => {
    const folded = foldToOther(items)
    expect(folded).toHaveLength(8)
    expect(folded.slice(0, 7).map((item) => item.label)).toEqual(["L0", "L1", "L2", "L3", "L4", "L5", "L6"])
    expect(folded[7]).toEqual({ label: "Other", value: 3 + 2 + 1 })
  })

  test("leaves eight or fewer alone, in their order", () => {
    const few = [
      { label: "b", value: 1 },
      { label: "a", value: 5 },
    ]
    expect(foldToOther(few)).toEqual(few)
  })
})

describe("orderedScale", () => {
  test("gives an ordered scale one ramp, low to high, the same for every chart", () => {
    expect(orderedScale(5)).toEqual([1, 2, 3, 4, 5].map((step) => `var(--chart-scale-${step})`))
    expect(orderedScale(4)).toEqual(orderedScale(4))
  })

  test("spreads a shorter scale across the ramp, keeping both ends", () => {
    const four = orderedScale(4)
    expect(four).toHaveLength(4)
    expect(four[0]).toBe("var(--chart-scale-1)")
    expect(four[3]).toBe("var(--chart-scale-5)")
    expect(new Set(four).size).toBe(4)
  })
})

describe("colorOnScale", () => {
  test("colours a category by its place on the whole scale, whichever others are shown", () => {
    expect(colorOnScale(SEVERITY_SCALE, "Critical")).toBe(orderedScale(4)[3]!)
    expect(colorOnScale(SEVERITY_SCALE, "Low")).toBe(orderedScale(4)[0]!)
    expect(colorOnScale(SEVERITY_SCALE, "Unknown")).toBe(chartColors.other)
  })
})
