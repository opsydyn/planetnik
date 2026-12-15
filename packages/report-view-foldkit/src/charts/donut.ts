/**
 * Donut chart island.
 *
 * Replaces the React/visx `DonutChart`. The arc geometry comes from
 * `@opsydyn/foldkit-viz`, which publishes `shape/pie` and `shape/arc`; only
 * the legend, the centre total and the hover state are local.
 */

import { arc } from "@opsydyn/foldkit-viz/shape/arc"
import { pie } from "@opsydyn/foldkit-viz/shape/pie"
import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { slicePad } from "../scaffold/arcs.js"
import { chartColors, foldToOther, seriesColor } from "../scaffold/palette.js"
import { accessibleName } from "../scaffold/render.js"

const SIZE = 260
const THICKNESS = 40
const PAD_ANGLE = 0.02
const LEGEND_LIMIT = 10

export const Item = Schema.Struct({
  label: Schema.String,
  value: Schema.Number,
  /** The item's own colour: its step on an ordered scale, or its status colour. */
  color: Schema.optionalKey(Schema.String),
})
export type Item = typeof Item.Type

export const Props = Schema.Struct({
  data: Schema.Array(Item),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  valueLabel: Schema.optionalKey(Schema.String),
  /** One colour per item, in order: an ordered scale's from `orderedScale`. The series palette when absent. */
  colors: Schema.optionalKey(Schema.Array(Schema.String)),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredSlice: { index: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The slice under the pointer, if any. */
export const Model = Schema.Option(Schema.Number)
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredSlice: ({ index }) => Option.some(index),
    LeftChart: () => Option.none(),
  })

const share = (value: number, total: number): number => (total > 0 ? (value / total) * 100 : 0)

/** Label and value for a slice, as a native tooltip. */
const sliceText = (item: Item, valueLabel: string): string =>
  `${item.label}: ${item.value.toLocaleString()}${valueLabel === "" ? "" : ` ${valueLabel}`}`

export const Donut = Html.component({
  name: "Donut",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const { description } = h.props
    // Eight colours at most, so a ninth part and beyond are folded into "Other".
    const data = foldToOther(h.props.data)
    const title = h.props.title ?? "Breakdown"
    const valueLabel = h.props.valueLabel ?? "total"
    const total = data.reduce((running, item) => running + item.value, 0)
    const radius = SIZE / 2
    const innerRadius = Math.max(radius - THICKNESS, radius * 0.58)
    const arcs = pie([...data], { value: (item) => item.value, sort: null, padAngle: PAD_ANGLE })
    const isActive = (index: number): boolean => Option.contains(active, index)
    const folded = h.props.data.length > data.length
    const colorOf = (index: number): string => {
      const item: Item | undefined = data[index]
      if (folded && index === data.length - 1) return chartColors.other
      return item?.color ?? h.props.colors?.[index] ?? seriesColor(index)
    }

    const slices = arcs.map((datum, index) =>
      h
        .el("path")
        .attrs({
          d: arc({
            innerRadius,
            // The hovered slice lifts slightly, which is the hover affordance the
            // visx version got from its tooltip following the cursor.
            outerRadius: isActive(index) ? radius : radius - 4,
            startAngle: datum.startAngle,
            endAngle: datum.endAngle,
            padAngle: slicePad(datum, { innerRadius, outerRadius: radius }),
          }),
          fill: colorOf(index),
          "data-testid": `donut-slice-${index}`,
        })
        .on("pointerenter", Message.HoveredSlice({ index }))
        .on("pointerleave", Message.LeftChart())
        // A native tooltip, so a slice still names itself when the chart ships
        // without a runtime and the hover lift cannot happen.
        .children(h.el("title").children(sliceText(datum.data, valueLabel))),
    )

    const centreText = (text: string, attrs: Readonly<{ size: string; fill: string; dy: string; weight?: string }>) =>
      h
        .el("text")
        .attrs({
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": attrs.size,
          "font-weight": attrs.weight,
          fill: attrs.fill,
          dy: attrs.dy,
          "aria-hidden": "true",
        })
        .children(text)

    const legend = [
      ...data.slice(0, LEGEND_LIMIT).map((item, index) =>
        h.li
          .class("chart-legend__item")
          .attr("data-active", isActive(index) ? "true" : "false")
          .on("pointerenter", Message.HoveredSlice({ index }))
          .on("pointerleave", Message.LeftChart())
          .children(
            h.span.class("chart-legend__swatch").attr("style", `background:${colorOf(index)}`),
            h.span.class("chart-legend__label").children(item.label),
            h.span.class("chart-legend__value").children(`${share(item.value, total).toFixed(1)}%`),
          ),
      ),
      data.length > LEGEND_LIMIT
        ? h.li.class("chart-legend__more").children(`+${data.length - LEGEND_LIMIT} more`)
        : null,
    ]

    return h.figure
      .class("chart-donut")
      .attr("data-chart", "donut")
      .children(
        h
          .el("svg")
          .attrs({
            viewBox: `0 0 ${SIZE} ${SIZE}`,
            style: `width:100%;max-width:${SIZE}px;height:auto`,
            preserveAspectRatio: "xMidYMid meet",
            role: "img",
            "aria-label": accessibleName(title, description),
          })
          .children(
            h.el("title").children(title),
            description === undefined || description === "" ? null : h.el("desc").children(description),
            h
              .el("g")
              .attrs({ transform: `translate(${radius}, ${radius})` })
              .children(
                ...slices,
                centreText(total.toLocaleString(), { size: "18", weight: "700", fill: chartColors.text, dy: "-6" }),
                centreText(valueLabel, { size: "10", fill: chartColors.textMuted, dy: "12" }),
              ),
          ),
        h.ul.class("chart-legend").children(...legend),
        h.table
          .class("chart-data-table")
          .attr("data-chart-table", "true")
          .children(
            h.caption.children(title),
            h.tbody.children(
              // Every part, unfolded: the table is where the exact values are.
              ...h.props.data.map((item) =>
                h.tr.children(
                  h.th.attr("scope", "row").children(item.label),
                  h.td.children(item.value.toLocaleString()),
                  h.td.children(`${share(item.value, total).toFixed(1)}%`),
                ),
              ),
            ),
          ),
      )
  },
})
