import { describe, expect, test } from "bun:test"
import { Option } from "effect"
import { HtmlServer } from "effect/ui/html"

import * as Distribution from "../charts/distribution.js"
import * as Donut from "../charts/donut.js"
import * as HorizontalBar from "../charts/horizontalBar.js"
import * as Scatter from "../charts/scatter.js"
import { CARD_WIDTH } from "../scaffold/layout.js"
import { serverRender } from "./serverRender.js"

describe("chart hover state", () => {
  test("follows the pointer onto a mark and clears when it leaves", () => {
    const hovered = HorizontalBar.update(Option.none(), HorizontalBar.Message.HoveredBar({ index: 2 }))
    expect(hovered).toEqual(Option.some(2))
    expect(HorizontalBar.update(hovered, HorizontalBar.Message.LeftBar())).toEqual(Option.none())

    expect(Donut.update(Option.none(), Donut.Message.HoveredSlice({ index: 1 }))).toEqual(Option.some(1))
    expect(Distribution.update(Option.some(1), Distribution.Message.LeftChart())).toEqual(Option.none())
    expect(Scatter.update(Option.none(), Scatter.Message.HoveredPoint({ index: 0 }))).toEqual(Option.some(0))
  })
})

describe("donut chart, server-rendered", () => {
  const data = [
    { label: "low", value: 30 },
    { label: "high", value: 10 },
  ]

  test("draws a slice per item, each named by a native tooltip", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(Donut.Donut, { data, valueLabel: "units" }))

    expect(html).toContain('data-testid="donut-slice-0"')
    expect(html).toContain('data-testid="donut-slice-1"')
    expect(html).toContain("<title>low: 30 units</title>")
  })

  test("titles itself 'Breakdown' and shows each item's share", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(Donut.Donut, { data }))

    expect(html).toContain('aria-label="Breakdown"')
    expect(html).toContain("75.0%")
    expect(html).toContain("25.0%")
  })

  test("paints slices and swatches from a given palette, cycling it", async () => {
    const three = [...data, { label: "mid", value: 5 }]
    const html = await serverRender(
      HtmlServer.renderToHtml(Donut.Donut, { data: three, colors: ["#111111", "#222222"] }),
    )

    expect(html).toMatch(/fill="#111111"[^>]*data-testid="donut-slice-0"/)
    expect(html).toMatch(/fill="#222222"[^>]*data-testid="donut-slice-1"/)
    expect(html).toMatch(/fill="#111111"[^>]*data-testid="donut-slice-2"/)
    expect(html).toContain('style="background:#222222"')
  })

  test("draws a tiny slice as a sliver, never the long way round the ring", async () => {
    // The landscape's language mix: two slices hold 78%, and the smallest are
    // narrower than the gap between slices. Each slice's outer edge is the
    // first arc in its path; only a slice over half the ring may set the
    // large-arc flag.
    const mix = [
      { label: "js", value: 76_868 },
      { label: "json", value: 72_275 },
      { label: "tsx", value: 15_957 },
      { label: "css", value: 8_057 },
      ...[941, 858, 677, 537, 300, 120, 60, 12].map((value, index) => ({ label: `tiny-${index}`, value })),
    ]
    const html = await serverRender(HtmlServer.renderToHtml(Donut.Donut, { data: mix }))

    const flags = [...html.matchAll(/<path d="M[^A]*A[\d.]+,[\d.]+,0,([01]),/g)].map((match) => match[1])
    expect(flags).toHaveLength(mix.length)
    expect(flags.every((flag) => flag === "0")).toBe(true)
  })
})

describe("distribution chart, server-rendered", () => {
  const data = [
    { label: "1-5", value: 120, detail: "120 units", detailSecondary: "40%" },
    { label: "26+ (very complex)", value: 4, detail: "4 units" },
  ]

  test("draws a bar per bucket with its readout as a tooltip", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(Distribution.Distribution, { data }))

    expect(html).toContain('data-testid="distribution-bar-0"')
    expect(html).toContain("<title>1-5: 120 units · 40%</title>")
  })

  test("shows no readout until a bucket is hovered", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(Distribution.Distribution, { data }))

    expect(html).not.toContain('data-testid="chart-readout"')
  })

  // Text x positions in a row, left to right: the label, then the details.
  const detailPositions = (html: string, first: string, second: string) => {
    const at = (text: string) => Number(html.match(new RegExp(`<text x="([\\d.]+)"[^>]*>${text}</text>`))?.[1])
    return { first: at(first), second: at(second) }
  }

  test("widens the detail column to its longest detail, so the details do not overlap or clip", async () => {
    const long = [{ label: "Balanced", value: 3, detail: "balanced contributors", detailSecondary: "2808 hotspots" }]
    const html = await serverRender(HtmlServer.renderToHtml(Distribution.Distribution, { data: long }))
    const { first, second } = detailPositions(html, "balanced contributors", "2808 hotspots")

    // 21 characters at 12px need more than the 80px the column had.
    expect(second - first).toBeGreaterThan(21 * 7.5)
    // The second detail, 13 characters, still ends inside the chart.
    const left = Number(html.match(/translate\(([\d.]+), 0\)/)?.[1])
    expect(left + second + 13 * 7.5).toBeLessThanOrEqual(CARD_WIDTH)
  })
})

describe("scatter plot, server-rendered", () => {
  const data = [
    { x: 20, y: 3, label: "small" },
    { x: 400, y: 30, label: "risky" },
  ]

  test("colours a point past either threshold in the risk colour", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(Scatter.Scatter, {
        data,
        xLabel: "Lines of Code",
        yLabel: "McCabe Index",
        thresholdX: 50,
        thresholdY: 10,
      }),
    )

    const point = (index: number) =>
      html.match(new RegExp(`<circle[^>]*data-testid="scatter-point-${index}"[^>]*>`))?.[0]
    expect(point(0)).not.toContain("--chart-red")
    expect(point(1)).toContain("--chart-red")
  })

  test("titles itself from its axes when no title is given", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(Scatter.Scatter, { data, xLabel: "Lines of Code", yLabel: "McCabe Index" }),
    )

    expect(html).toContain("<title>McCabe Index against Lines of Code</title>")
  })
})
