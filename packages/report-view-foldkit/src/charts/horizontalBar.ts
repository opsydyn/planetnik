/**
 * Horizontal bar chart island: the site's top-N chart (30 call sites).
 *
 * The rows are laid out in HTML and CSS, not drawn into a scaled SVG. An SVG
 * drawn at one width and scaled to fit its card scaled its text with it, down
 * to 6px in a half-width card. In HTML the text is set at its size whatever
 * the card's width, long labels wrap instead of being cut, and every label and
 * value is visible text, so nothing depends on a hover tooltip.
 *
 * The bars are ranked largest first: this chart answers "which are the
 * biggest", and every call site shows unordered things (files, people,
 * languages). An ordered scale belongs in the distribution chart instead.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { seriesColor } from "../scaffold/palette.js"
import { accessibleName } from "../scaffold/render.js"

/** One series, so one hue: the first series colour. */
const BAR = seriesColor(0)

/** A bar chart is a top-N view, not a full list. */
const DEFAULT_MAX_ITEMS = 15

export const Row = Schema.Struct({ label: Schema.String, value: Schema.Number })
export type Row = typeof Row.Type

export const Props = Schema.Struct({
  title: Schema.String,
  rows: Schema.Array(Row),
  description: Schema.optionalKey(Schema.String),
  /** The values' unit, such as "commits", read to screen readers after each value. */
  valueLabel: Schema.optionalKey(Schema.String),
  /** How many of the largest to show. Defaults to 15. */
  maxItems: Schema.optionalKey(Schema.Number),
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
    const { title, description, valueLabel } = h.props
    const rows = [...h.props.rows].sort((a, b) => b.value - a.value).slice(0, h.props.maxItems ?? DEFAULT_MAX_ITEMS)
    const max = rows.reduce((running, row) => Math.max(running, row.value), 0)
    const share = (value: number): number => (max > 0 ? Math.round((value / max) * 100) : 0)

    return h.figure.attr("data-chart", "horizontal-bar").children(
      h.ol
        .class("chart-bars")
        .attrs({ "aria-label": accessibleName(title, description) })
        .on("pointerleave", Message.LeftBar())
        .children(
          ...rows.map((row, index) =>
            h.li
              .class("chart-bars__row")
              .attrs({
                "data-testid": `bar-${index}`,
                "data-active": Option.contains(active, index) ? "true" : undefined,
              })
              .on("pointerenter", Message.HoveredBar({ index }))
              .children(
                h.span.class("chart-bars__label").children(row.label),
                h.span
                  .class("chart-bars__track")
                  .attr("aria-hidden", "true")
                  .children(
                    h.span
                      .class("chart-bars__fill")
                      .attr("style", `width:${Math.max(share(row.value), 1)}%;background:${BAR}`),
                  ),
                h.span.class("chart-bars__value").children(row.value.toLocaleString("en")),
                valueLabel === undefined ? null : h.span.class("chart-sr").children(` ${valueLabel}`),
              ),
          ),
        ),
    )
  },
})
