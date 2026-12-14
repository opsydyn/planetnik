/**
 * Distribution chart island.
 *
 * Replaces the React/visx `DistributionChart`: a labelled row per bucket, a
 * track, a bar and a detail column. Hover state lives in the Model, so the
 * highlight and the readout are derived from it rather than from a tooltip
 * library's imperative handle.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { numericAxis } from "../scaffold/axes.js"
import { CARD_WIDTH, chartLayout, LABEL_CHAR_WIDTH } from "../scaffold/layout.js"
import { chartColors } from "../scaffold/palette.js"
import { svgRoot } from "../scaffold/render.js"

const MIN_LABEL_WIDTH = 110
const LABEL_GAP = 12
const DETAIL_WIDTH = 80
const DETAIL_SECONDARY_WIDTH = 100
/** Details are set at 12px rather than the labels' 11. */
const DETAIL_CHAR_WIDTH = (LABEL_CHAR_WIDTH * 12) / 11
const ROW_HEIGHT = 32
const BAR_HEIGHT = 18
const BAR_PADDING = (ROW_HEIGHT - BAR_HEIGHT) / 2

export const Item = Schema.Struct({
  label: Schema.String,
  value: Schema.Number,
  detail: Schema.String,
  detailSecondary: Schema.optionalKey(Schema.String),
  color: Schema.optionalKey(Schema.String),
})
export type Item = typeof Item.Type

export const Props = Schema.Struct({
  data: Schema.Array(Item),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  barColor: Schema.optionalKey(Schema.String),
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredRow: { index: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The row under the pointer, if any. */
export const Model = Schema.Option(Schema.Number)
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredRow: ({ index }) => Option.some(index),
    LeftChart: () => Option.none(),
  })

/** One line describing a row: the readout's text, reused as a native tooltip. */
const readoutText = (item: Item): string =>
  `${item.label}: ${item.detail}${item.detailSecondary === undefined ? "" : ` · ${item.detailSecondary}`}`

export const Distribution = Html.component({
  name: "Distribution",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const { data, description } = h.props
    const width = h.props.width ?? CARD_WIDTH
    const title = h.props.title ?? "Distribution"
    const barColor = h.props.barColor ?? chartColors.accent
    const hasSecondary = data.some((item) => item.detailSecondary !== undefined)
    // Each detail column is at least its old fixed width, and wide enough for
    // its longest text: "balanced contributors" overran 80px into the second
    // column, and "2808 hotspots" ran off the chart's right edge.
    const columnFor = (texts: ReadonlyArray<string>, minimum: number) =>
      Math.max(minimum, texts.reduce((running, text) => Math.max(running, text.length), 0) * DETAIL_CHAR_WIDTH + 8)
    const detailColumn = columnFor(
      data.map((item) => item.detail),
      DETAIL_WIDTH,
    )
    const secondaryColumn = hasSecondary
      ? columnFor(
          data.flatMap((item) => (item.detailSecondary === undefined ? [] : [item.detailSecondary])),
          DETAIL_SECONDARY_WIDTH,
        )
      : 0
    const detailWidth = detailColumn + secondaryColumn
    const height = data.length * ROW_HEIGHT
    // The label column is sized to its longest label. A fixed width clipped
    // "26+ (very complex)" against the viewBox edge, because an SVG clips to its
    // viewport and the label is anchored at the plot's left edge.
    const longestLabel = data.reduce((running, item) => Math.max(running, item.label.length), 0)
    const labelWidth = Math.max(MIN_LABEL_WIDTH, longestLabel * LABEL_CHAR_WIDTH + LABEL_GAP)
    const layout = chartLayout({ width, height }, { top: 0, right: detailWidth + 16, bottom: 0, left: labelWidth })
    const trackWidth = Math.max(layout.plot.width, 40)
    const max = data.reduce((running, item) => Math.max(running, item.value), 0)
    const axis = numericAxis(max, trackWidth)

    const label = (x: number, text: string, anchor: "start" | "end", size: string) =>
      h
        .el("text")
        .attrs({
          x: String(x),
          y: String(ROW_HEIGHT / 2),
          "text-anchor": anchor,
          "dominant-baseline": "central",
          "font-size": size,
          fill: chartColors.textMuted,
          "aria-hidden": "true",
        })
        .children(text)

    const rows = data.map((item, index) =>
      h
        .el("g")
        .attrs({ transform: `translate(0, ${index * ROW_HEIGHT})` })
        .children(
          label(-8, item.label, "end", "11"),
          h.el("rect").attrs({
            x: "0",
            y: String(BAR_PADDING),
            width: String(trackWidth),
            height: String(BAR_HEIGHT),
            fill: chartColors.barBg,
            "aria-hidden": "true",
          }),
          h
            .el("rect")
            .attrs({
              x: "0",
              y: String(BAR_PADDING),
              width: String(Math.max(axis.scale(item.value), 2)),
              height: String(BAR_HEIGHT),
              fill: item.color ?? barColor,
              opacity: Option.contains(active, index) ? "1" : "0.85",
              "data-testid": `distribution-bar-${index}`,
            })
            .on("pointerenter", Message.HoveredRow({ index }))
            .on("pointerleave", Message.LeftChart())
            // The same text the readout shows, as a native tooltip, so the bar
            // still says what it is when the chart ships without a runtime.
            .children(h.el("title").children(readoutText(item))),
          label(trackWidth + 8, item.detail, "start", "12"),
          hasSecondary && item.detailSecondary !== undefined
            ? label(trackWidth + detailColumn + 8, item.detailSecondary, "start", "12")
            : null,
        ),
    )

    const readout = Option.match(
      Option.flatMap(active, (index) => Option.fromUndefinedOr(data[index])),
      {
        onNone: () => null,
        onSome: (item) =>
          h.p
            .class("chart-readout")
            .attrs({ "aria-live": "polite", "data-testid": "chart-readout" })
            .children(readoutText(item)),
      },
    )

    return h.figure.attr("data-chart", "distribution").children(
      svgRoot(h, { layout, title, responsive: true, ...(description === undefined ? {} : { description }) }, rows),
      readout,
      h.table
        .class("chart-data-table")
        .attr("data-chart-table", "true")
        .children(
          h.caption.children(title),
          h.tbody.children(
            ...data.map((item) =>
              h.tr.children(h.th.attr("scope", "row").children(item.label), h.td.children(item.detail)),
            ),
          ),
        ),
    )
  },
})
