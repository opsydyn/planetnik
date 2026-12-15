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
  const render = (props: Scatter.Props) => serverRender(HtmlServer.renderToHtml(Scatter.Scatter, props))
  const base = { xLabel: "Lines of Code", yLabel: "McCabe Index" }

  test("sets its axis labels as HTML text, so they keep their size in a narrow card", async () => {
    const html = await render({ ...base, data })

    expect(html).toContain('class="chart-plot__y-tick"')
    expect(html).toContain('class="chart-plot__x-tick"')
    expect(html).toContain(">Lines of Code<")
    expect(html).not.toContain("<text")
  })

  test("colours a point past either threshold in the risk colour, and says so in a legend", async () => {
    const html = await render({ ...base, data, thresholdX: 50, thresholdY: 10 })

    const point = (index: number) => html.match(new RegExp(`<span[^>]*data-testid="scatter-point-${index}"[^>]*>`))?.[0]
    expect(point(0)).not.toContain("--chart-red")
    expect(point(1)).toContain("--chart-red")
    expect(html).toContain("Past a threshold")
    expect(html).toContain("Within thresholds")
  })

  test("keys only the colours it draws", async () => {
    const html = await render({ ...base, data: [{ x: 400, y: 30, label: "risky" }], thresholdX: 50 })

    expect(html).toContain("Past a threshold")
    expect(html).not.toContain("Within thresholds")
  })

  test("steps a whole-number axis in whole numbers", async () => {
    const html = await render({ ...base, data: [{ x: 10, y: 1, label: "a" }] })

    expect([...html.matchAll(/class="chart-plot__y-tick"[^>]*>([^<]*)</g)].map((match) => match[1])).toEqual([
      "0",
      "1",
      "2",
    ])
  })

  test("names each point in a tooltip, on hover or focus", async () => {
    const html = await render({ ...base, data })

    expect(html).toContain('class="chart-tip"')
    expect(html).toContain("risky — Lines of Code: 400, McCabe Index: 30")
    expect(html).toContain('aria-label="risky — Lines of Code: 400, McCabe Index: 30"')
  })

  test("switches to a log x axis when the values span two decades or more", async () => {
    const wide = [
      { x: 3, y: 1, label: "a" },
      { x: 4_200, y: 9, label: "b" },
    ]
    const html = await render({ ...base, data: wide })

    expect(html).toContain(">10<")
    expect(html).toContain(">1,000<")
    expect(html).toContain("(log scale)")
  })

  test("keeps a linear axis when asked to", async () => {
    const wide = [
      { x: 3, y: 1, label: "a" },
      { x: 4_200, y: 9, label: "b" },
    ]
    const html = await render({ ...base, data: wide, logX: false })

    expect(html).not.toContain("(log scale)")
  })

  test("draws points at the same place as one mark that names them all", async () => {
    const stacked = [
      { x: 10, y: 2, label: "first" },
      { x: 10, y: 2, label: "second" },
      { x: 90, y: 7, label: "alone" },
    ]
    const html = await render({ ...base, data: stacked })

    expect(html).toContain('data-testid="scatter-point-0"')
    expect(html).toContain('data-testid="scatter-point-1"')
    expect(html).not.toContain('data-testid="scatter-point-2"')
    expect(html).toContain("2 at Lines of Code: 10, McCabe Index: 2 — first, second")
  })

  test("keeps dense points out of the tab order, and lists every point in its table", async () => {
    const many = Array.from({ length: 80 }, (_, index) => ({ x: index + 1, y: index % 7, label: `u${index}` }))
    const html = await render({ ...base, data: many })

    expect(html).toContain('tabindex="-1"')
    expect(html).not.toContain('tabindex="0"')
    expect(html).toContain('data-chart-table="true"')
    expect(html).toContain(">u79<")
  })

  test("titles itself from its axes when no title is given", async () => {
    const html = await render({ ...base, data })

    expect(html).toContain('aria-label="McCabe Index against Lines of Code"')
  })
})
