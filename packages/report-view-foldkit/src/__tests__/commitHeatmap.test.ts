import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import { cellColor, CommitHeatmap, legendColors } from "../charts/commitHeatmap.js"
import { serverRender } from "./serverRender.js"

describe("commit heatmap colours", () => {
  // The sequential ramp's five steps, picked by the share of the busiest day.
  test("leaves an empty day in the bar background and shades the rest by share", () => {
    expect(cellColor(0, 10)).toBe("var(--chart-bar-bg)")
    expect(cellColor(1, 10)).toBe("var(--chart-seq-1)")
    expect(cellColor(5, 10)).toBe("var(--chart-seq-3)")
    expect(cellColor(10, 10)).toBe("var(--chart-seq-5)")
  })

  test("runs the legend from empty through every step", () => {
    expect(legendColors(4)).toEqual([
      "var(--chart-bar-bg)",
      ...[1, 2, 3, 4, 5].map((step) => `var(--chart-seq-${step})`),
    ])
    expect(legendColors(0)).toEqual(["var(--chart-bar-bg)"])
  })
})

describe("commit heatmap, server-rendered", () => {
  const data = [
    { date: "2026-12-07", commits: 1 },
    { date: "2026-12-09", commits: 4 },
    { date: "2026-12-14", commits: 2 },
  ]

  test("lays out a cell for every day of the last 53 weeks in HTML, each with a tooltip", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data, endDate: "2026-12-14" }))

    expect(html).toContain('data-chart="heatmap"')
    expect(html.match(/data-testid="heatmap-cell-/g)).toHaveLength(53 * 7)
    expect(html).toContain('class="chart-tip" aria-hidden="true">2026-12-09: 4 commits<')
    expect(html).toContain('class="chart-tip" aria-hidden="true">2026-12-07: 1 commit<')
    expect(html).not.toContain("<svg")
  })

  test("keeps its 371 days out of the tab order", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data, endDate: "2026-12-14" }))

    expect(html).not.toContain('tabindex="0"')
  })

  test("labels Mon, Wed and Fri, and says how many days were active", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data, endDate: "2026-12-14" }))

    expect(html).toContain(">Mon<")
    expect(html).toContain(">Wed<")
    expect(html).not.toContain(">Tue<")
    expect(html).toMatch(/3 active days from 2025-12-15 to 2026-12-14/)
    expect(html).toContain(">Less<")
  })

  test("lists the active days in its table", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data, endDate: "2026-12-14" }))
    expect(html).toMatch(/<th scope="row">2026-12-09<\/th><td>4<\/td>/)
  })

  test("renders nothing visible without activity", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data: [] }))
    expect(html).toContain("hidden")
    expect(html).not.toContain("<svg")
  })
})
