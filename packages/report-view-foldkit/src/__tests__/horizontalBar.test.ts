import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import { HorizontalBar, type Props } from "../charts/horizontalBar.js"
import { serverRender } from "./serverRender.js"

const rows = [
  { label: "parse", value: 420 },
  { label: "render", value: 210 },
]

const render = (props: Props): Promise<string> => serverRender(HtmlServer.renderToHtml(HorizontalBar, props))

describe("horizontal bar chart, server-rendered", () => {
  test("draws one bar per row", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toContain('data-testid="bar-0"')
    expect(html).toContain('data-testid="bar-1"')
  })

  test("names each bar with a native tooltip, so it reads without a runtime", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toContain("<title>parse: 420</title>")
    expect(html).toContain("<title>render: 210</title>")
  })

  test("renders SVG attributes with their case intact", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toMatch(/<svg[^>]* viewBox="0 0 \d+ \d+"/)
  })

  test("carries the same data in an accessible table", async () => {
    const html = await render({ title: "Largest units", rows, description: "Lines per unit" })

    expect(html).toContain('aria-label="Largest units. Lines per unit"')
    expect(html).toMatch(/<th scope="row">parse<\/th><td>420<\/td>/)
  })
})

describe("horizontal bar chart, the React chart's options", () => {
  const many = Array.from({ length: 20 }, (_, index) => ({ label: `unit${index}`, value: 100 - index }))

  test("shows the first fifteen rows, as the React chart does", async () => {
    const html = await render({ title: "Largest units", rows: many })

    expect(html).toContain('data-testid="bar-14"')
    expect(html).not.toContain('data-testid="bar-15"')
    expect(html).not.toContain('<th scope="row">unit15</th>')
  })

  test("shows as many rows as maxItems asks for", async () => {
    const html = await render({ title: "Largest units", rows: many, maxItems: 5 })

    expect(html).toContain('data-testid="bar-4"')
    expect(html).not.toContain('data-testid="bar-5"')
  })

  test("names the value's unit in the tooltip", async () => {
    const html = await render({ title: "Top contributors", rows, valueLabel: "commits" })

    expect(html).toContain("<title>parse: 420 commits</title>")
  })
})

describe("horizontal bar chart, colour", () => {
  test("fills every bar with barColor when it is given", async () => {
    const html = await render({ title: "Test scope", rows, barColor: "#8b5cf6" })
    expect(html.match(/fill="#8b5cf6"/g)).toHaveLength(2)
    expect(html).not.toContain("var(--chart-bar,")
  })

  test("uses the theme's bar colour otherwise", async () => {
    const html = await render({ title: "Main scope", rows })
    expect(html).toContain('fill="var(--chart-bar, #6366f1)"')
  })
})

describe("horizontal bar chart, layout", () => {
  test("keeps its data table for screen readers, off-screen like the other charts'", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toMatch(/<table[^>]*class="chart-data-table"/)
  })

  test("shortens a long label in the chart, as the React chart does, and keeps it whole in the table", async () => {
    const label = "apps/runtime/src/lib/report-datasets.ts"
    const html = await render({ title: "Hotspots", rows: [{ label, value: 85 }] })

    expect(html).toContain(">apps/runtime/src/l…</text>")
    expect(html).toContain(`<th scope="row">${label}</th>`)
    expect(html).toContain(`<title>${label}: 85</title>`)
  })

  test("scales to its card, like the other charts", async () => {
    const html = await render({ title: "Largest units", rows })

    expect(html).toMatch(/<svg[^>]*style="width:100%/)
  })
})
