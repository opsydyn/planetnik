import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import { Breakdown, type Props } from "../charts/breakdown.js"
import { serverRender } from "./serverRender.js"

const render = (props: Props) => serverRender(HtmlServer.renderToHtml(Breakdown, props))

describe("breakdown, server-rendered", () => {
  test("says a single part in words, never as a one-slice chart", async () => {
    const html = await render({
      title: "Age risk",
      valueLabel: "files",
      data: [
        { label: "Very High Risk", value: 193 },
        { label: "Low Risk", value: 0 },
      ],
    })

    expect(html).toContain("All 193 files: Very High Risk")
    expect(html).not.toContain("chart-segments")
    expect(html).not.toContain("chart-bars")
  })

  test("draws up to six parts as one segmented bar, in the order given, each part keyed in words", async () => {
    const html = await render({
      title: "Severity",
      valueLabel: "hotspots",
      data: [
        { label: "Critical", value: 1, color: "var(--chart-scale-5)" },
        { label: "Low", value: 99, color: "var(--chart-scale-1)" },
      ],
    })

    expect(html).toContain('class="chart-segments"')
    expect(html).toMatch(/width:1%;--segment-color:var\(--chart-scale-5\)/)
    expect(html).toMatch(/width:99%;--segment-color:var\(--chart-scale-1\)/)
    expect([...html.matchAll(/class="chart-breakdown__label">([^<]*)</g)].map((match) => match[1])).toEqual([
      "Critical",
      "Low",
    ])
    expect(html).toContain(">1.0%<")
    expect(html).toContain(">99<")
  })

  test("gives a part its tooltip on hover and focus", async () => {
    const html = await render({
      title: "Mix",
      data: [
        { label: "a", value: 3 },
        { label: "b", value: 1 },
      ],
    })

    expect(html).toContain('class="chart-tip" aria-hidden="true">a: 3 (75.0%)<')
    expect(html).toContain('tabindex="0"')
  })

  test("ranks more than six parts as bars in one colour, the share at each end, the rest as Other", async () => {
    const data = Array.from({ length: 12 }, (_, index) => ({ label: `.l${index}`, value: 120 - index * 10 }))
    const html = await render({ title: "Languages", valueLabel: "LOC", data })

    expect(html).toContain("chart-bars")
    expect(html).not.toContain("chart-segments")
    const labels = [...html.matchAll(/class="chart-bars__label">([^<]*)</g)].map((match) => match[1])
    expect(labels).toEqual([".l0", ".l1", ".l2", ".l3", ".l4", ".l5", ".l6", "Other"])
    expect(html).toContain("var(--chart-palette-1)")
    expect(html).toContain("var(--chart-other)")
    expect(html).not.toContain("var(--chart-palette-2)")
    expect(html).toMatch(/chart-bars__share">\d+\.\d%</)
  })

  test("lists every part, unfolded, in its table", async () => {
    const data = Array.from({ length: 12 }, (_, index) => ({ label: `.l${index}`, value: 12 - index }))
    const html = await render({ title: "Languages", data })

    expect(html).toContain('<div class="chart-data-table"><table data-chart-table="true">')
    expect(html).toContain('<th scope="row">.l11</th>')
  })

  test("is named by its title", async () => {
    const html = await render({
      title: "Control status",
      data: [
        { label: "OK", value: 3 },
        { label: "Failed", value: 1 },
      ],
    })

    expect(html).toContain('aria-label="Control status"')
  })
})
