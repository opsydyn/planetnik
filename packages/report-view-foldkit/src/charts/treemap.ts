/**
 * Treemap island: each item a rectangle sized by its value, grouped and
 * coloured by its group when it has one.
 *
 * Replaces the React/visx `Treemap`. The layout is foldkit-viz's squarified
 * treemap, the same algorithm as the d3-hierarchy one the React chart used,
 * with its padding: two pixels round the outside and one between tiles,
 * rounded to whole pixels as d3 rounds by default.
 */

import { hierarchy, leaves, sort, sum, treemap } from "@opsydyn/foldkit-viz/hierarchy"
import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { CARD_WIDTH, chartLayout } from "../scaffold/layout.js"
import { chartColors, seriesColor } from "../scaffold/palette.js"
import { svgRoot } from "../scaffold/render.js"

const HEIGHT = 400
// The React chart fitted a label at seven pixels a character.
const LABEL_CHAR_PX = 7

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
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredTile: { index: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The tile under the pointer, if any. */
export const Model = Schema.Option(Schema.Number)
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredTile: ({ index }) => Option.some(index),
    LeftChart: () => Option.none(),
  })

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

/** A tile's label, cut to the characters that fit its width. */
export const fitLabel = (label: string, width: number): string => {
  const fits = Math.floor(width / LABEL_CHAR_PX)
  return label.length > fits ? `${label.slice(0, fits - 1)}…` : label
}

const tileText = (tile: Tile, valueLabel: string | undefined): string =>
  `${tile.label}${tile.group === undefined ? "" : ` (${tile.group})`}: ${tile.value.toLocaleString()}${
    valueLabel === undefined ? "" : ` ${valueLabel}`
  }`

export const Treemap = Html.component({
  name: "Treemap",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const props = h.props
    const { data, valueLabel, description } = props
    const title = props.title ?? "Treemap"

    // The React chart drew nothing at all without data.
    if (data.length === 0) return h.figure.attrs({ "data-chart": "treemap", hidden: "" })

    const width = props.width ?? CARD_WIDTH
    const layout = chartLayout({ width, height: HEIGHT }, { top: 0, right: 0, bottom: 0, left: 0 })
    const tiles = layoutTiles(data, width, HEIGHT)
    const grouped = data.some((item) => item.group !== undefined)

    const marks = tiles.map((tile, index) => {
      const highlighted = Option.contains(active, index)
      const showLabel = tile.width > 40 && tile.height > 20
      return h
        .el("g")
        .attrs({ transform: `translate(${tile.x}, ${tile.y})`, "data-testid": `treemap-tile-${index}` })
        .on("pointerenter", Message.HoveredTile({ index }))
        .on("pointerleave", Message.LeftChart())
        .children(
          h
            .el("rect")
            .attrs({
              width: String(tile.width),
              height: String(tile.height),
              fill: tile.color,
              "fill-opacity": highlighted ? "1" : "0.85",
              stroke: chartColors.card,
              "stroke-width": "1",
            })
            // A native tooltip, so a tile still identifies itself when the
            // chart ships without a runtime.
            .children(h.el("title").children(tileText(tile, valueLabel))),
          showLabel
            ? h
                .el("text")
                .attrs({
                  x: "4",
                  y: "14",
                  "font-size": "11",
                  "font-weight": "500",
                  fill: "#fff",
                  "pointer-events": "none",
                  "aria-hidden": "true",
                })
                .children(fitLabel(tile.label, tile.width))
            : null,
          showLabel && tile.height > 34
            ? h
                .el("text")
                .attrs({
                  x: "4",
                  y: "28",
                  "font-size": "10",
                  fill: "rgba(255,255,255,0.8)",
                  "pointer-events": "none",
                  "aria-hidden": "true",
                })
                .children(tile.value.toLocaleString())
            : null,
        )
    })

    const readout = Option.match(
      Option.flatMap(active, (index) => Option.fromUndefinedOr(tiles[index])),
      {
        onNone: () => null,
        onSome: (tile) =>
          h.p
            .class("chart-readout")
            .attrs({ "aria-live": "polite", "data-testid": "chart-readout" })
            .children(tileText(tile, valueLabel)),
      },
    )

    return h.figure.attr("data-chart", "treemap").children(
      svgRoot(h, { layout, title, responsive: true, ...(description === undefined ? {} : { description }) }, marks),
      readout,
      h.table
        .class("chart-data-table")
        .attr("data-chart-table", "true")
        .children(
          h.caption.children(title),
          h.tbody.children(
            ...tiles.map((tile) =>
              h.tr.children(
                h.th.attr("scope", "row").children(tile.label),
                grouped ? h.td.children(tile.group ?? "") : null,
                h.td.children(tile.value.toLocaleString()),
              ),
            ),
          ),
        ),
    )
  },
})
