import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import { HorizontalBar, type Props } from "../charts/horizontalBar.js"
import { seriesColor } from "../scaffold/palette.js"
import { serverRender } from "./serverRender.js"

const rows = [
  { label: "render", value: 210 },
  { label: "parse", value: 4200 },
]

const render = (props: Props): Promise<string> => serverRender(HtmlServer.renderToHtml(HorizontalBar, props))

/** The row labels, top to bottom. */
const labelsOf = (html: string): Array<string> =>
  [...html.matchAll(/class="chart-bars__label">([^<]*)</g)].map((match) => match[1]!)

describe("horizontal bar chart, server-rendered", () => {
  test("draws one row per bar, in HTML, so its text is set at its real size", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toContain('data-testid="bar-0"')
    expect(html).toContain('data-testid="bar-1"')
    expect(html).not.toContain("<svg")
  })

  test("ranks the bars largest first", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(labelsOf(html)).toEqual(["parse", "render"])
  })

  test("prints each value, with thousands separated", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toMatch(/class="chart-bars__value">4,200</)
  })

  test("draws the largest bar full length and the rest in proportion", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toContain("width:100%")
    expect(html).toContain("width:5%")
  })

  test("is a list named by its title and description", async () => {
    const html = await render({ title: "Largest units", rows, description: "Lines per unit" })

    expect(html).toMatch(/<ol[^>]*aria-label="Largest units. Lines per unit"/)
  })

  test("names the value's unit for screen readers", async () => {
    const html = await render({ title: "Top contributors", rows, valueLabel: "commits" })

    expect(html).toContain('<span class="chart-sr"> commits</span>')
  })
})

describe("horizontal bar chart, how many", () => {
  const many = Array.from({ length: 20 }, (_, index) => ({ label: `unit${index}`, value: index + 1 }))

  test("shows the fifteen largest", async () => {
    const html = await render({ title: "Largest units", rows: many })

    expect(labelsOf(html)).toHaveLength(15)
    expect(labelsOf(html)[0]).toBe("unit19")
    expect(html).not.toContain(">unit4<")
  })

  test("shows as many as maxItems asks for", async () => {
    const html = await render({ title: "Largest units", rows: many, maxItems: 5 })

    expect(labelsOf(html)).toEqual(["unit19", "unit18", "unit17", "unit16", "unit15"])
  })
})

describe("horizontal bar chart, labels and colour", () => {
  test("keeps a long label whole, to wrap rather than be cut", async () => {
    const label = "apps/runtime/src/lib/report-datasets.ts"
    const html = await render({ title: "Hotspots", rows: [{ label, value: 85 }] })

    expect(labelsOf(html)).toEqual([label])
    expect(html).not.toContain("…")
  })

  test("fills every bar with the first series colour: one series, one hue", async () => {
    const html = await render({ title: "Main scope", rows })

    expect(html.match(new RegExp(`background:${seriesColor(0).replace(/[()]/g, "\\$&")}`, "g"))).toHaveLength(2)
  })
})
