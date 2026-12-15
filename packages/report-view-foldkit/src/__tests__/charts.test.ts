import { describe, expect, test } from "bun:test"
import { Option } from "effect"
import { HtmlServer } from "effect/ui/html"

import * as Distribution from "../charts/distribution.js"
import * as Donut from "../charts/donut.js"
import * as HorizontalBar from "../charts/horizontalBar.js"
import * as Scatter from "../charts/scatter.js"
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

  test("paints slices and swatches with the colours given, one per item", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(Donut.Donut, { data, colors: ["var(--chart-scale-1)", "var(--chart-scale-5)"] }),
    )

    expect(html).toMatch(/fill="var\(--chart-scale-1\)"[^>]*data-testid="donut-slice-0"/)
    expect(html).toMatch(/fill="var\(--chart-scale-5\)"[^>]*data-testid="donut-slice-1"/)
    expect(html).toContain('style="background:var(--chart-scale-5)"')
  })

  test("paints an item its own colour, as a distribution bucket is painted", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(Donut.Donut, {
        data: [
          { label: "Low", value: 3, color: "var(--chart-scale-1)" },
          { label: "Critical", value: 1, color: "var(--chart-scale-5)" },
        ],
      }),
    )

    expect(html).toMatch(/fill="var\(--chart-scale-1\)"[^>]*data-testid="donut-slice-0"/)
    expect(html).toMatch(/fill="var\(--chart-scale-5\)"[^>]*data-testid="donut-slice-1"/)
  })

  test("folds a ninth part and beyond into 'Other', so no colour repeats", async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ label: `L${index}`, value: 12 - index }))
    const html = await serverRender(HtmlServer.renderToHtml(Donut.Donut, { data: many }))

    expect(html).toContain('data-testid="donut-slice-7"')
    expect(html).not.toContain('data-testid="donut-slice-8"')
    expect(html).toContain("<title>Other: 15 total</title>")
    expect(html).toContain('fill="var(--chart-other)"')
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
    expect(flags).toHaveLength(8)
    expect(flags.every((flag) => flag === "0")).toBe(true)
  })
})

describe("distribution chart, server-rendered", () => {
  const data = [
    { label: "1-5", value: 120, detail: "120 units", detailSecondary: "40%", color: "var(--chart-scale-1)" },
    { label: "26+ (very complex)", value: 4, detail: "4 units", color: "var(--chart-scale-5)" },
  ]
  const render = (props: Distribution.Props) => serverRender(HtmlServer.renderToHtml(Distribution.Distribution, props))

  test("draws a row per bucket, in HTML, so its text is set at its real size", async () => {
    const html = await render({ data })

    expect(html).toContain('data-testid="distribution-bar-0"')
    expect(html).toContain('data-testid="distribution-bar-1"')
    expect(html).not.toContain("<svg")
  })

  test("keeps the buckets in their order, which is the scale's", async () => {
    const html = await render({ data })

    expect([...html.matchAll(/class="chart-bars__label">([^<]*)</g)].map((match) => match[1])).toEqual([
      "1-5",
      "26+ (very complex)",
    ])
  })

  test("shows each bucket's details as text, so nothing hides behind a hover", async () => {
    const html = await render({ data })

    expect(html).toContain(">120 units<")
    expect(html).toContain(">40%<")
    expect(html).toContain(">4 units<")
  })

  test("paints each bucket its scale colour", async () => {
    const html = await render({ data })

    expect(html).toContain("background:var(--chart-scale-1)")
    expect(html).toContain("background:var(--chart-scale-5)")
  })

  test("is a list named by its title", async () => {
    const html = await render({ data, title: "McCabe distribution" })

    expect(html).toMatch(/<ol[^>]*aria-label="McCabe distribution"/)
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
