import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import { CommitHeatmap } from "../charts/commitHeatmap.js"
import { Distribution } from "../charts/distribution.js"
import { HorizontalBar } from "../charts/horizontalBar.js"
import { LineChart } from "../charts/lineChart.js"
import { Scatter } from "../charts/scatter.js"
import { Treemap } from "../charts/treemap.js"
import { CARD_WIDTH } from "../scaffold/layout.js"
import { serverRender } from "./serverRender.js"

// A chart is drawn at the width of the card it sits in, so its text is drawn at
// the size it was set in. It shrinks with a narrower card and stops growing at
// that width, so a wide screen never enlarges its text.
const sized = (width: number) => ({
  viewBox: new RegExp(`viewBox="0 0 ${width} `),
  style: `style="width:100%;max-width:${width}px;height:auto"`,
})

const charts = {
  "horizontal bar": (width?: number) =>
    HtmlServer.renderToHtml(HorizontalBar, {
      title: "Bars",
      rows: [{ label: "parse", value: 4 }],
      ...(width === undefined ? {} : { width }),
    }),
  distribution: (width?: number) =>
    HtmlServer.renderToHtml(Distribution, {
      data: [{ label: "Low", value: 4, detail: "4 units" }],
      ...(width === undefined ? {} : { width }),
    }),
  scatter: (width?: number) =>
    HtmlServer.renderToHtml(Scatter, {
      data: [{ x: 1, y: 2, label: "parse" }],
      xLabel: "LOC",
      yLabel: "McCabe",
      ...(width === undefined ? {} : { width }),
    }),
  line: (width?: number) =>
    HtmlServer.renderToHtml(LineChart, {
      series: [{ name: "Commits", data: [{ label: "2026", value: 3 }] }],
      ...(width === undefined ? {} : { width }),
    }),
  treemap: (width?: number) =>
    HtmlServer.renderToHtml(Treemap, {
      data: [{ label: "analyzer", value: 4 }],
      ...(width === undefined ? {} : { width }),
    }),
}

describe("chart width", () => {
  test("a full-width card gives its chart 902px on a 1280px screen", () => {
    expect(CARD_WIDTH).toBe(902)
  })

  for (const [name, render] of Object.entries(charts)) {
    test(`${name}: draws at a full card's width and grows no wider`, async () => {
      const html = await serverRender(render())
      expect(html).toMatch(sized(CARD_WIDTH).viewBox)
      expect(html).toContain(sized(CARD_WIDTH).style)
    })

    test(`${name}: draws at the width a page gives it, for a narrower card`, async () => {
      const html = await serverRender(render(418))
      expect(html).toMatch(sized(418).viewBox)
      expect(html).toContain(sized(418).style)
    })
  }

  test("a line chart's legend centres under the chart, not across a wider card", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(LineChart, {
        series: [
          { name: "Commits", data: [{ label: "2026", value: 3 }] },
          { name: "Contributors", data: [{ label: "2026", value: 1 }] },
        ],
      }),
    )
    expect(html).toContain(`class="chart-legend chart-legend--row" style="max-width:${CARD_WIDTH}px"`)
  })

  test("the commit heatmap's key ends under the heatmap, not across a wider card", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(CommitHeatmap, { data: [{ date: "2026-12-14", commits: 1 }], endDate: "2026-12-14" }),
    )
    expect(html).toContain('class="chart-heatmap__footer" style="max-width:998px"')
  })

  test("the commit heatmap grows no wider than its 14px cells need", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(CommitHeatmap, { data: [{ date: "2026-12-14", commits: 1 }], endDate: "2026-12-14" }),
    )
    expect(html).toMatch(sized(998).viewBox)
    expect(html).toContain(sized(998).style)
  })
})
