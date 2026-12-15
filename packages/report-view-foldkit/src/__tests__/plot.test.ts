import { describe, expect, test } from "bun:test"

import { edgeOf, linearScale, logScale, percent } from "../scaffold/plot.js"

describe("linearScale", () => {
  test("places zero at the baseline and the rounded-up top at the far end", () => {
    const scale = linearScale(87, 5)
    expect(scale.fraction(0)).toBe(0)
    expect(scale.fraction(scale.upper)).toBe(1)
    expect(scale.upper).toBeGreaterThanOrEqual(87)
    expect(scale.ticks.map((tick) => tick.value)).toContain(0)
  })

  test("gives each tick its fraction of the axis", () => {
    const scale = linearScale(100, 5)
    for (const tick of scale.ticks) expect(tick.fraction).toBeCloseTo(tick.value / scale.upper)
  })

  test("steps in whole numbers for counts, so no label repeats", () => {
    const scale = linearScale(1.05, 5, undefined, { integer: true })
    expect(scale.ticks.map((tick) => tick.value)).toEqual([0, 1, 2])
    const labels = scale.ticks.map((tick) => tick.label)
    expect(new Set(labels).size).toBe(labels.length)
  })

  test("still draws an axis when every value is zero", () => {
    const scale = linearScale(0, 5)
    expect(scale.upper).toBeGreaterThan(0)
    expect(scale.fraction(0)).toBe(0)
  })
})

describe("logScale", () => {
  test("spans whole decades around the data, with a tick at each", () => {
    const scale = logScale(3, 4_200)
    expect(scale.ticks.map((tick) => tick.value)).toEqual([1, 10, 100, 1_000, 10_000])
    expect(scale.fraction(1)).toBe(0)
    expect(scale.fraction(10_000)).toBe(1)
    expect(scale.fraction(100)).toBeCloseTo(0.5)
  })

  test("adds the 2 and 5 steps when the data spans two decades or fewer", () => {
    expect(logScale(10, 400).ticks.map((tick) => tick.value)).toEqual([10, 20, 50, 100, 200, 500, 1_000])
  })

  test("puts a zero or negative value on the floor rather than at minus infinity", () => {
    const scale = logScale(0, 500)
    expect(scale.fraction(0)).toBe(0)
    expect(Number.isFinite(scale.fraction(-5))).toBe(true)
  })
})

describe("edgeOf", () => {
  test("anchors a tooltip to the side it would otherwise run off", () => {
    expect(edgeOf(0.05)).toBe("start")
    expect(edgeOf(0.5)).toBe("middle")
    expect(edgeOf(0.95)).toBe("end")
  })
})

describe("percent", () => {
  test("writes a fraction as a CSS percentage, rounded to keep the markup short", () => {
    expect(percent(0.5)).toBe("50%")
    expect(percent(1 / 3)).toBe("33.333%")
  })
})
