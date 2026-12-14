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

    expect(html).toMatch(/<svg[^>]* viewBox="0 0 460 /)
  })

  test("carries the same data in an accessible table", async () => {
    const html = await render({ title: "Largest units", rows, description: "Lines per unit" })

    expect(html).toContain('aria-label="Largest units. Lines per unit"')
    expect(html).toMatch(/<th scope="row">parse<\/th><td>420<\/td>/)
  })
})
