import { describe, expect, test } from "bun:test"
import { Option } from "effect"
import { HtmlServer } from "effect/ui/html"

import { cellColor, CommitHeatmap, legendColors, Message, update } from "../charts/commitHeatmap.js"
import { serverRender } from "./serverRender.js"

describe("commit heatmap colours", () => {
  // The React chart's six blues, picked by the share of the busiest day.
  test("leaves an empty day in the bar background and shades the rest by share", () => {
    expect(cellColor(0, 10)).toBe("var(--chart-bar-bg)")
    expect(cellColor(1, 10)).toBe("#bfdbfe")
    expect(cellColor(5, 10)).toBe("#58A6FF")
    expect(cellColor(10, 10)).toBe("#1656A8")
  })

  test("runs the legend from empty to the darkest blue", () => {
    expect(legendColors(4)).toEqual(["var(--chart-bar-bg)", "#dbeafe", "#bfdbfe", "#93c5fd", "#58A6FF", "#1656A8"])
    expect(legendColors(0)).toEqual(["var(--chart-bar-bg)"])
  })
})

describe("commit heatmap hover", () => {
  test("follows the pointer onto a day and clears when it leaves", () => {
    const hovered = update(Option.none(), Message.HoveredDay({ week: 3, day: 1 }))
    expect(hovered).toEqual(Option.some({ week: 3, day: 1 }))
    expect(update(hovered, Message.LeftChart())).toEqual(Option.none())
  })
})

describe("commit heatmap, server-rendered", () => {
  const data = [
    { date: "2026-12-07", commits: 1 },
    { date: "2026-12-09", commits: 4 },
    { date: "2026-12-14", commits: 2 },
  ]

  test("draws a cell for every day of the last 53 weeks, each named by a native tooltip", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data, endDate: "2026-12-14" }))

    expect(html).toContain('data-chart="heatmap"')
    expect(html.match(/data-testid="heatmap-cell-/g)).toHaveLength(53 * 7)
    expect(html).toContain("<title>2026-12-09: 4 commits</title>")
    expect(html).toContain("<title>2026-12-07: 1 commit</title>")
  })

  test("labels Mon, Wed and Fri, and says how many days were active", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CommitHeatmap, { data, endDate: "2026-12-14" }))

    expect(html).toContain(">Mon</text>")
    expect(html).toContain(">Wed</text>")
    expect(html).not.toContain(">Tue</text>")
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
