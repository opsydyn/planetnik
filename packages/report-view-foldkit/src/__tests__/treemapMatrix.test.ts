import { describe, expect, test } from "bun:test"
import { Option } from "effect"
import { HtmlServer } from "effect/ui/html"

import * as Matrix from "../charts/dependencyMatrix.js"
import * as Treemap from "../charts/treemap.js"
import { serverRender } from "./serverRender.js"

describe("treemap layout", () => {
  const data = [
    { label: "analyzer", value: 600, group: "packages" },
    { label: "reports", value: 300, group: "packages" },
    { label: "site", value: 100, group: "apps" },
  ]

  test("lays out a rectangle per item, largest first, filling the frame inside its padding", () => {
    const tiles = Treemap.layoutTiles(data, 960, 400)

    expect(tiles.map((tile) => tile.label)).toEqual(["analyzer", "reports", "site"])
    const area = tiles.reduce((total, tile) => total + tile.width * tile.height, 0)
    // Two pixels of outer padding and one between tiles leave a little short
    // of the whole frame.
    expect(area).toBeGreaterThan(960 * 400 * 0.95)
    expect(area).toBeLessThan(960 * 400)
    expect(tiles[0]!.width * tiles[0]!.height).toBeGreaterThan(tiles[1]!.width * tiles[1]!.height)
  })

  test("colours tiles by group, in the order groups first appear", () => {
    const tiles = Treemap.layoutTiles(data, 960, 400)
    expect(tiles.map((tile) => tile.color)).toEqual([
      "var(--chart-palette-1)",
      "var(--chart-palette-1)",
      "var(--chart-palette-2)",
    ])
  })

  test("colours ungrouped tiles one each", () => {
    const tiles = Treemap.layoutTiles(
      [
        { label: "a", value: 2 },
        { label: "b", value: 1 },
      ],
      400,
      200,
    )
    expect(tiles.map((tile) => tile.color)).toEqual(["var(--chart-palette-1)", "var(--chart-palette-2)"])
  })

  test("shortens a label to the characters that fit the tile", () => {
    expect(Treemap.fitLabel("packages/analyzer", 70)).toBe("packages/…")
    expect(Treemap.fitLabel("site", 70)).toBe("site")
  })
})

describe("treemap, server-rendered", () => {
  test("names every tile with a native tooltip and lists every item in its table", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(Treemap.Treemap, {
        data: [
          { label: "analyzer", value: 600, group: "packages" },
          { label: "site", value: 100, group: "apps" },
        ],
        valueLabel: "LOC",
        title: "Size",
      }),
    )

    expect(html).toContain('data-chart="treemap"')
    expect(html.match(/data-testid="treemap-tile-\d"/g)).toHaveLength(2)
    expect(html).toContain("<title>analyzer (packages): 600 LOC</title>")
    expect(html).toMatch(/<th scope="row">site<\/th><td>apps<\/td><td>100<\/td>/)
  })

  test("follows the pointer onto a tile and clears when it leaves", () => {
    const hovered = Treemap.update(Option.none(), Treemap.Message.HoveredTile({ index: 1 }))
    expect(hovered).toEqual(Option.some(1))
    expect(Treemap.update(hovered, Treemap.Message.LeftChart())).toEqual(Option.none())
  })
})

describe("dependency matrix", () => {
  // visx's scaleLinear over three colour stops, interpolated in RGB as d3 does.
  test("shades a count from pale through blue to dark blue", () => {
    expect(Matrix.cellColor(0, 30)).toBe("rgb(241, 245, 249)")
    expect(Matrix.cellColor(30 * 0.33, 30)).toBe("rgb(88, 166, 255)")
    expect(Matrix.cellColor(30, 30)).toBe("rgb(22, 86, 168)")
  })

  test("draws a cell for every pair of names, in sorted order, naming the links", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(Matrix.DependencyMatrix, {
        data: [
          { from: "reports", to: "analyzer", count: 4 },
          { from: "analyzer", to: "common", count: 2 },
        ],
      }),
    )

    expect(html).toContain('data-chart="matrix"')
    expect(html.match(/data-testid="matrix-cell-\d-\d"/g)).toHaveLength(9)
    expect(html).toContain("<title>reports → analyzer: 4 dependencies</title>")
    expect(html.indexOf(">analyzer</text>")).toBeLessThan(html.indexOf(">common</text>"))
    expect(html).toMatch(/<th scope="row">reports<\/th><td>analyzer<\/td><td>4<\/td>/)
  })

  test("shortens long names to fourteen characters", () => {
    expect(Matrix.truncate("report-view-foldkit", 14)).toBe("report-view-f…")
  })
})
