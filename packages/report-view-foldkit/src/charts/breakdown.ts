/**
 * Breakdown: how a whole splits into its parts. It replaces the donut, and
 * picks its form from the data rather than drawing every split the same way:
 *
 * - **one part:** a sentence, "All 193 files: Very High Risk". A one-slice
 *   chart says nothing a sentence does not.
 * - **two to six parts:** one thin segmented bar, the parts in the order given
 *   (an ordered scale keeps its order), each keyed below with its count and
 *   share as text.
 * - **more than six:** ranked bars in one colour with the share at each end,
 *   the seven largest and the rest as "Other". Angles and many colours are
 *   hard to compare; lengths in one colour are not.
 *
 * HTML and CSS, so its text is set at its real size and it needs no
 * JavaScript. Each segment has a tooltip on hover and focus, and the table
 * lists every part, unfolded.
 */

import { Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"

import { chartColors, foldToOther, seriesColor } from "../scaffold/palette.js"
import { percent } from "../scaffold/plot.js"
import { accessibleName } from "../scaffold/render.js"

/** More parts than this are ranked bars rather than segments. */
const MAX_SEGMENTS = 6

export const Item = Schema.Struct({
  label: Schema.String,
  value: Schema.Number,
  /** The part's own colour: its step on an ordered scale, or its status colour. */
  color: Schema.optionalKey(Schema.String),
})
export type Item = typeof Item.Type

export const Props = Schema.Struct({
  data: Schema.Array(Item),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  /** What is counted, such as "files": "All 193 files". */
  valueLabel: Schema.optionalKey(Schema.String),
  /** One colour per part, in order, for parts without their own. */
  colors: Schema.optionalKey(Schema.Array(Schema.String)),
})
export type Props = typeof Props.Type

const shareText = (value: number, total: number): string => `${(total > 0 ? (value / total) * 100 : 0).toFixed(1)}%`

export const Breakdown = Html.component({
  name: "Breakdown",
  props: Props,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const props = h.props
    const { description, valueLabel } = props
    const title = props.title ?? "Breakdown"
    const colorOf = (item: Item, index: number): string => item.color ?? props.colors?.[index] ?? seriesColor(index)
    // Keep each part's colour from its place in the data, before empty parts drop out.
    const parts = props.data
      .map((item, index) => ({ ...item, color: colorOf(item, index) }))
      .filter((item) => item.value > 0)
    const total = parts.reduce((sum, item) => sum + item.value, 0)

    if (parts.length === 0) return h.figure.attrs({ "data-chart": "breakdown", hidden: "" })

    const table = h.div
      .class("chart-data-table")
      .children(
        h.table
          .attr("data-chart-table", "true")
          .children(
            h.caption.children(title),
            h.tbody.children(
              ...props.data.map((item) =>
                h.tr.children(
                  h.th.attr("scope", "row").children(item.label),
                  h.td.children(item.value.toLocaleString("en")),
                  h.td.children(shareText(item.value, total)),
                ),
              ),
            ),
          ),
      )

    const figure = (form: string, ...content: ReadonlyArray<View.Input<never>>) =>
      h.figure
        .class("chart-breakdown")
        .attrs({ "data-chart": "breakdown", "data-form": form })
        .children(...content, table)

    if (parts.length === 1) {
      const only = parts[0]!
      return figure(
        "single",
        h.p
          .class("chart-breakdown__single")
          .children(
            `All ${only.value.toLocaleString("en")}${valueLabel === undefined ? "" : ` ${valueLabel}`}: ${only.label}`,
          ),
      )
    }

    if (parts.length <= MAX_SEGMENTS) {
      const segments = h.div
        .class("chart-segments")
        .attrs({ role: "group", "aria-label": accessibleName(title, description) })
        .children(
          ...parts.map((item, index) => {
            const text = `${item.label}: ${item.value.toLocaleString("en")} (${shareText(item.value, total)})`
            return h.span
              .class("chart-segment")
              .attrs({
                style: `width:${percent(item.value / total)};--segment-color:${item.color}`,
                tabindex: "0",
                role: "img",
                "aria-label": text,
                "data-edge": index === 0 ? "start" : index === parts.length - 1 ? "end" : "middle",
                "data-testid": `breakdown-segment-${index}`,
              })
              .children(h.span.class("chart-tip").attr("aria-hidden", "true").children(text))
          }),
        )
      const legend = h.ul
        .class("chart-breakdown__legend")
        .children(
          ...parts.map((item) =>
            h.li
              .class("chart-breakdown__item")
              .children(
                h.span
                  .class("chart-legend__swatch")
                  .attrs({ style: `background:${item.color}`, "aria-hidden": "true" }),
                h.span.class("chart-breakdown__label").children(item.label),
                h.span.class("chart-breakdown__value").children(item.value.toLocaleString("en")),
                h.span.class("chart-breakdown__share").children(shareText(item.value, total)),
              ),
          ),
        )
      return figure("segments", segments, legend)
    }

    // Ranked: largest first, with "Other" last whatever its size.
    const folded = foldToOther(parts, MAX_SEGMENTS + 2)
    const other = folded.length < parts.length ? folded.at(-1) : undefined
    const ranked = [...folded.filter((item) => item !== other)].sort((a, b) => b.value - a.value)
    const rows = other === undefined ? ranked : [...ranked, other]
    const max = rows.reduce((running, item) => Math.max(running, item.value), 0)

    return figure(
      "bars",
      h.ol
        .class("chart-bars")
        .attrs({ "aria-label": accessibleName(title, description) })
        .children(
          ...rows.map((item, index) =>
            h.li
              .class("chart-bars__row")
              .attr("data-testid", `breakdown-bar-${index}`)
              .children(
                h.span.class("chart-bars__label").children(item.label),
                h.span
                  .class("chart-bars__track")
                  .attr("aria-hidden", "true")
                  .children(
                    h.span
                      .class("chart-bars__fill")
                      .attr(
                        "style",
                        `width:${percent(Math.max(item.value / max, 0.01))};background:${
                          item === other ? chartColors.other : seriesColor(0)
                        }`,
                      ),
                  ),
                h.span
                  .class("chart-bars__value")
                  .children(
                    `${item.value.toLocaleString("en")}${valueLabel === undefined ? "" : ` ${valueLabel}`} `,
                    h.span.class("chart-bars__share").children(shareText(item.value, total)),
                  ),
              ),
          ),
        ),
    )
  },
})
