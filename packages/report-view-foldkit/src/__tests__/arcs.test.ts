import { describe, expect, test } from "bun:test"
import { arc } from "@opsydyn/foldkit-viz/shape/arc"
import { pie } from "@opsydyn/foldkit-viz/shape/pie"

import { slicePad } from "../scaffold/arcs.js"

/** The large-arc flag of a slice's outer edge, the first arc in its path. */
const outerLargeArc = (d: string): string | undefined => d.match(/A[\d.]+,[\d.]+,0,([01]),/)?.[1]

describe("slicePad", () => {
  test("keeps the full gap for a slice wide enough to spare it", () => {
    const pad = slicePad({ startAngle: 0, endAngle: 1, padAngle: 0.02 }, { innerRadius: 90, outerRadius: 130 })
    expect(pad).toBe(0.02)
  })

  test("narrows the gap for a sliver, but never closes it", () => {
    const pad = slicePad({ startAngle: 0, endAngle: 0.021, padAngle: 0.02 }, { innerRadius: 90, outerRadius: 130 })
    expect(pad).toBeGreaterThan(0)
    expect(pad).toBeLessThan(0.02)
  })

  // Thin, typical and thick rings: a thicker ring cuts a wider angle at its inner edge.
  for (const ring of [
    { innerRadius: 110, outerRadius: 130 },
    { innerRadius: 90, outerRadius: 130 },
    { innerRadius: 30, outerRadius: 130 },
  ]) {
    test(`draws every slice of a skewed mix the short way round (inner radius ${ring.innerRadius})`, () => {
      const values = [3_000, 2_800, 300, 40, 9, 3, 1, 0.1]
      const slices = pie(values, { sort: null, padAngle: 0.03 })
      const flags = slices.map((slice) =>
        outerLargeArc(
          arc({ ...ring, startAngle: slice.startAngle, endAngle: slice.endAngle, padAngle: slicePad(slice, ring) }),
        ),
      )
      // The two largest are each under half the ring, so no slice should take the long way.
      expect(flags.every((flag) => flag === undefined || flag === "0")).toBe(true)
    })
  }
})
