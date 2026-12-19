/**
 * Treemap: each item a rectangle sized by its value, grouped and coloured by
 * its group when it has one.
 *
 * The layout is foldkit-viz's squarified treemap, worked out in a fixed frame
 * and placed as percentages of it, so the tiles are HTML that stretch with the
 * card while their labels stay at their real size and need no JavaScript. A
 * tile is a pale tint of its colour with a solid edge, so its label can be set
 * in the text colour; CSS cuts a label to the tile's real width and hides it
 * in a tile too small to hold one. Each tile has a tooltip on hover and focus.
 */

import { hierarchy, leaves, sort, sum, treemap } from "@opsydyn/foldkit-viz/hierarchy"
import { Schema } from "effect"
import { Html } from "effect/ui/html"

import { seriesColor } from "../scaffold/palette.js"
import { edgeOf, percent } from "../scaffold/plot.js"
import { accessibleName } from "../scaffold/render.js"

/** The frame the layout is worked out in; the tiles are placed as percentages of it. */
const FRAME_WIDTH = 900
const FRAME_HEIGHT = 400
/** More tiles than this stay out of the tab order. */
const DENSE = 40

export const TreemapItem = Schema.Struct({
  label: Schema.String,
  value: Schema.Number,
  group: Schema.optionalKey(Schema.String),
})
export type TreemapItem = typeof TreemapItem.Type

export const Props = Schema.Struct({
  data: Schema.Array(TreemapItem),
  valueLabel: Schema.optionalKey(Schema.String),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

export type Tile = Readonly<{
  label: string
  group: string | undefined
  value: number
  x: number
  y: number
  width: number
  height: number
  color: string
}>

type TreeNode = Readonly<{ name: string; value?: number; group?: string; children?: ReadonlyArray<TreeNode> }>

const leaf = (item: TreemapItem): TreeNode => ({
  name: item.label,
  value: item.value,
  ...(item.group === undefined ? {} : { group: item.group }),
})

/**
 * The tiles, largest first. Items with groups nest under one node per group,
 * so a group's tiles sit together; without groups the items lie flat.
 */
export const layoutTiles = (data: ReadonlyArray<TreemapItem>, width: number, height: number): ReadonlyArray<Tile> => {
  const groups = new Map<string, Array<TreemapItem>>()
  for (const item of data) {
    const key = item.group ?? "__root__"
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const flat = groups.size === 1 && groups.has("__root__")
  const rootNode: TreeNode = {
    name: "root",
    children: flat
      ? data.map(leaf)
      : [...groups.entries()].map(([name, items]) => ({ name, children: items.map(leaf) })),
  }

  const root = hierarchy<TreeNode>(rootNode, (node) => (node.children === undefined ? null : [...node.children]))
  sum(root, (node) => node.value ?? 0)
  sort(root, (a, b) => b.value - a.value)
  treemap(root, { width, height, paddingOuter: 2, paddingInner: 1, round: true })

  // A colour per group, or per item when ungrouped, in the order they appear.
  const keys = [...new Set(data.map((item) => item.group ?? item.label))]
  const colorOf = new Map(keys.map((key, index) => [key, seriesColor(index)]))

  return leaves(root).map((node, index) => ({
    label: node.data.name,
    group: node.data.group,
    value: node.value,
    x: node.x0,
    y: node.y0,
    width: node.x1 - node.x0,
    height: node.y1 - node.y0,
    color: colorOf.get(node.data.group ?? node.data.name) ?? seriesColor(index),
  }))
}

const tileText = (tile: Tile, valueLabel: string | undefined): string =>
  `${tile.label}${tile.group === undefined ? "" : ` (${tile.group})`}: ${tile.value.toLocaleString()}${
    valueLabel === undefined ? "" : ` ${valueLabel}`
  }`

export const Treemap = Html.component({
  name: "Treemap",
  props: Props,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const props = h.props
    const { data, valueLabel, description } = props
    const title = props.title ?? "Treemap"

    // Nothing to draw without data.
    if (data.length === 0) return h.figure.attrs({ "data-chart": "treemap", hidden: "" })

    const tiles = layoutTiles(data, FRAME_WIDTH, FRAME_HEIGHT)
    const grouped = data.some((item) => item.group !== undefined)
    const focusable = tiles.length <= DENSE

    const marks = tiles.map((tile, index) => {
      const text = tileText(tile, valueLabel)
      return h.div
        .class("chart-tile")
        .attrs({
          style: `left:${percent(tile.x / FRAME_WIDTH)};top:${percent(tile.y / FRAME_HEIGHT)};width:${percent(
            tile.width / FRAME_WIDTH,
          )};height:${percent(tile.height / FRAME_HEIGHT)};--tile-color:${tile.color}`,
          tabindex: focusable ? "0" : "-1",
          role: "img",
          "aria-label": text,
          "data-edge": edgeOf((tile.x + tile.width / 2) / FRAME_WIDTH),
          "data-testid": `treemap-tile-${index}`,
        })
        .children(
          h.span
            .class("chart-tile__label")
            .attr("aria-hidden", "true")
            .children(
              h.span.class("chart-tile__name").children(tile.label),
              h.span.class("chart-tile__value").children(tile.value.toLocaleString("en")),
            ),
          h.span.class("chart-tip").attr("aria-hidden", "true").children(text),
        )
    })

    return h.figure.attr("data-chart", "treemap").children(
      h.div
        .class("chart-treemap")
        .attrs({ role: "group", "aria-label": accessibleName(title, description) })
        .children(...marks),
      h.div
        .class("chart-data-table")
        .children(
          h.table
            .attr("data-chart-table", "true")
            .children(
              h.caption.children(title),
              h.tbody.children(
                ...tiles.map((tile) =>
                  h.tr.children(
                    h.th.attr("scope", "row").children(tile.label),
                    grouped ? h.td.children(tile.group ?? "") : null,
                    h.td.children(tile.value.toLocaleString("en")),
                  ),
                ),
              ),
            ),
        ),
    )
  },
})
