import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import { LineChart, pointPositions, shownTickIndexes, type Series } from "../charts/lineChart.js"
import { niceUpper } from "../scaffold/plot.js"
import { serverRender } from "./serverRender.js"

describe("line chart geometry", () => {
  // d3's scalePoint with padding 0.1, as the React chart's visx scale used.
  test("spaces points evenly with a tenth of a step at each end", () => {
    const positions = pointPositions(3, 420)
    const step = 420 / (3 - 1 + 0.2)
    const expected = [step * 0.1, step * 1.1, step * 2.1]
    expect(positions).toHaveLength(3)
    positions.forEach((position, index) => expect(position).toBeCloseTo(expected[index]!, 9))
  })

  test("centres a single point", () => {
    expect(pointPositions(1, 400)).toEqual([200])
  })

  // visx's AxisBottom keeps about ten labels of an ordinal axis.
  test("labels every point up to ten, then every nth from the first", () => {
    expect(shownTickIndexes(10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(shownTickIndexes(25)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24])
  })

  // The y axis reaches a tenth past the highest value, rounded up the way
  // d3's `nice()` rounds it for ten ticks.
  test("rounds the top of the value axis up to a tick", () => {
    expect(niceUpper(300 * 1.1)).toBe(350)
    expect(niceUpper(9 * 1.1)).toBe(10)
    expect(niceUpper(0)).toBe(1)
  })
})

describe("line chart, server-rendered", () => {
  const series: ReadonlyArray<Series> = [
    {
      name: "Commits",
      color: "#3b82f6",
      data: [
        { label: "2024", value: 120 },
        { label: "2025", value: 300 },
      ],
    },
    {
      name: "Contributors",
      color: "#22c55e",
      data: [
        { label: "2024", value: 2 },
        { label: "2025", value: 3 },
      ],
    },
  ]

  test("draws a line and a named point per value, in each series' colour", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(LineChart, { series, xLabel: "Year", yLabel: "Count", title: "Per year" }),
    )

    expect(html).toContain('data-chart="line"')
    expect(html.match(/data-testid="line-series-\d"/g)).toHaveLength(2)
    expect(html.match(/data-testid="line-point-\d-\d"/g)).toHaveLength(4)
    expect(html).toContain("--line-color:#3b82f6")
    expect(html).toContain('class="chart-tip" aria-hidden="true">Contributors — 2025: 3<')
    expect(html).toContain('class="chart-plot__x-caption" aria-hidden="true">Year<')
    expect(html).toContain('class="chart-plot__y-caption" aria-hidden="true">Count<')
    expect(html).not.toContain("<text")
  })

  test("keys a legend to the series when there is more than one", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LineChart, { series }))
    expect(html).toContain('class="chart-legend chart-legend--row"')

    const single = await serverRender(HtmlServer.renderToHtml(LineChart, { series: [series[0]!] }))
    expect(single).not.toContain("chart-legend")
    expect(single).toContain(">2025: 300<")
  })

  test("carries every value in a table, a column per series", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LineChart, { series, title: "Per year" }))

    expect(html).toContain('class="chart-data-table"')
    expect(html).toContain('<th scope="col">Contributors</th>')
    expect(html).toMatch(/<th scope="row">2025<\/th><td>300<\/td><td>3<\/td>/)
  })

  test("renders nothing visible when there is no data", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LineChart, { series: [{ name: "Commits", data: [] }] }))
    expect(html).toContain("hidden")
    expect(html).not.toContain("<svg")
  })

  test("puts its few points in the tab order, each with a tooltip", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LineChart, { series }))

    expect(html.match(/tabindex="0"/g)).toHaveLength(4)
  })

  test("hides every other year label in a narrow card, never the first", async () => {
    const long = Array.from({ length: 12 }, (_, index) => ({ label: String(2014 + index), value: index }))
    const html = await serverRender(HtmlServer.renderToHtml(LineChart, { series: [{ name: "Commits", data: long }] }))

    expect(html).toMatch(/class="chart-plot__x-tick"[^>]*>2014</)
    expect(html).toMatch(/class="chart-plot__x-tick chart-plot__x-tick--minor"[^>]*>2015</)
  })
})
