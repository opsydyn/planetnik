/**
 * Horizontal bar chart island.
 *
 * Replaces the React/visx `HorizontalBarChart`, the most-used island in
 * `apps/site` (15 call sites). Astro prepares the rows in frontmatter and
 * passes them as props, exactly as the React version receives them.
 *
 * The rows stay in props, which the server serialises once for the island;
 * the Model holds only which bar the pointer is over.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { categoryBands, numericAxis } from "../scaffold/axes.js"
import { CARD_WIDTH, chartLayout, DEFAULT_MARGINS, heightForRows, LABEL_CHAR_WIDTH } from "../scaffold/layout.js"
import { categoryAxisLabels, gridLines, numericAxisLabels, svgRoot } from "../scaffold/render.js"

const ROW_HEIGHT = 26
// The label column is sized to the longest label shown, as the distribution
// chart's is: an SVG clips to its viewport, and a fixed column cut long paths
// off at the left edge.
const MIN_LABEL_WIDTH = 110
const LABEL_GAP = 12
const BAR = "var(--chart-bar, #6366f1)"
const BAR_ACTIVE = "var(--chart-bar-active, #4338ca)"
/** A label as the React chart shows it: past 20 characters, its first 18 and an ellipsis. */
const displayLabel = (label: string): string => (label.length > 20 ? `${label.slice(0, 18)}…` : label)

/** The React chart's default: a bar chart is a top-N view, not a full list. */
const DEFAULT_MAX_ITEMS = 15

export const Row = Schema.Struct({ label: Schema.String, value: Schema.Number })
export type Row = typeof Row.Type

export const Props = Schema.Struct({
  title: Schema.String,
  rows: Schema.Array(Row),
  description: Schema.optionalKey(Schema.String),
  /** The unit after each value in its tooltip, such as "commits". */
  valueLabel: Schema.optionalKey(Schema.String),
  /** How many rows to show, from the first. Defaults to 15. */
  maxItems: Schema.optionalKey(Schema.Number),
  /** One colour for every bar, as the React chart's `barColor` set; the theme's otherwise. */
  barColor: Schema.optionalKey(Schema.String),
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredBar: { index: Schema.Number },
  LeftBar: {},
})
export type Message = typeof Message.Type

/** The bar under the pointer, if any. */
export const Model = Schema.Option(Schema.Number)
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredBar: ({ index }) => Option.some(index),
    LeftBar: () => Option.none(),
  })

export const HorizontalBar = Html.component({
  name: "HorizontalBar",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const { title, description, valueLabel, barColor } = h.props
    const width = h.props.width ?? CARD_WIDTH
    const rows = h.props.rows.slice(0, h.props.maxItems ?? DEFAULT_MAX_ITEMS)
    const withUnit = (value: number) => (valueLabel === undefined ? String(value) : `${value} ${valueLabel}`)
    const height = heightForRows(rows.length, ROW_HEIGHT)
    const labels = rows.map((row) => displayLabel(row.label))
    const longestLabel = labels.reduce((running, label) => Math.max(running, label.length), 0)
    const layout = chartLayout(
      { width, height },
      { ...DEFAULT_MARGINS, left: Math.max(MIN_LABEL_WIDTH, longestLabel * LABEL_CHAR_WIDTH + LABEL_GAP) },
    )
    const max = rows.reduce((m, r) => Math.max(m, r.value), 0)
    const axis = numericAxis(max, layout.plot.width)
    const bands = categoryBands(labels, layout.plot.height)

    const bars = rows.flatMap((row, index) => {
      const slot = bands[index]
      if (slot === undefined) return []
      const isActive = Option.contains(active, index)
      return [
        h
          .el("rect")
          .attrs({
            x: "0",
            y: String(slot.start),
            width: String(axis.scale(row.value)),
            height: String(slot.size),
            rx: "2",
            fill: barColor ?? (isActive ? BAR_ACTIVE : BAR),
            // A given colour has no darker shade to hover to, so it dims instead.
            "fill-opacity": barColor !== undefined && isActive ? "0.8" : undefined,
            "data-testid": `bar-${index}`,
          })
          .on("pointerenter", Message.HoveredBar({ index }))
          .on("pointerleave", Message.LeftBar())
          // A native tooltip, so the bar still names itself when the chart is
          // server-rendered and ships without a runtime.
          .children(h.el("title").children(`${row.label}: ${withUnit(row.value)}`)),
        h
          .el("text")
          .attrs({
            x: String(axis.scale(row.value) + 6),
            y: String(slot.centre + 4),
            "font-size": "10",
            fill: "currentColor",
            "aria-hidden": "true",
          })
          .children(String(row.value)),
      ]
    })

    return h.figure.attr("data-chart", "horizontal-bar").children(
      svgRoot(h, { layout, title, responsive: true, ...(description === undefined ? {} : { description }) }, [
        ...gridLines(h, axis.ticks, layout.plot.height),
        ...numericAxisLabels(h, axis.ticks, layout.plot.height),
        ...categoryAxisLabels(h, bands),
        ...bars,
      ]),
      // The accessible table carries the same data for screen readers and for
      // anyone who needs the exact values rather than the shape.
      h.table
        .class("chart-data-table")
        .attr("data-chart-table", "true")
        .children(
          h.caption.children(title),
          h.tbody.children(
            ...rows.map((row) =>
              h.tr.children(h.th.attr("scope", "row").children(row.label), h.td.children(String(row.value))),
            ),
          ),
        ),
    )
  },
})
