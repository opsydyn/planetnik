/**
 * Distribution chart island: how many fall in each bucket of an ordered
 * scale, such as complexity bins, risk bands or file age.
 *
 * Laid out in HTML and CSS, like the horizontal bar chart, so its text is set
 * at its real size in any card and every detail is visible text. The buckets
 * keep the order they are given, which is the scale's. Colour each bucket from
 * `orderedScale` (scaffold/palette.ts), so a bucket has the same colour in
 * every chart.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { seriesColor } from "../scaffold/palette.js"
import { accessibleName } from "../scaffold/render.js"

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
  /** The colour of a bucket with none of its own: the first series colour by default. */
  barColor: Schema.optionalKey(Schema.String),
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

/** One line describing a bucket, for the readout. */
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
    const title = h.props.title ?? "Distribution"
    const barColor = h.props.barColor ?? seriesColor(0)
    const max = data.reduce((running, item) => Math.max(running, item.value), 0)
    const share = (value: number): number => (max > 0 ? Math.round((value / max) * 100) : 0)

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
      h.ol
        .class("chart-bars chart-bars--distribution")
        .attrs({ "aria-label": accessibleName(title, description) })
        .on("pointerleave", Message.LeftChart())
        .children(
          ...data.map((item, index) =>
            h.li
              .class("chart-bars__row")
              .attrs({
                "data-testid": `distribution-bar-${index}`,
                "data-active": Option.contains(active, index) ? "true" : undefined,
              })
              .on("pointerenter", Message.HoveredRow({ index }))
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
                        `width:${item.value > 0 ? Math.max(share(item.value), 1) : 0}%;background:${item.color ?? barColor}`,
                      ),
                  ),
                h.span.class("chart-bars__value").children(item.detail),
                h.span.class("chart-bars__value chart-bars__value--secondary").children(item.detailSecondary ?? ""),
              ),
          ),
        ),
      readout,
    )
  },
})
