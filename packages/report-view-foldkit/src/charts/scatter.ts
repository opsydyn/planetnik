/**
 * Scatter plot island.
 *
 * Replaces the React/visx `ScatterPlot`, including its threshold guides: a
 * point past either threshold is drawn in the risk colour, which is how the
 * complexity report flags units that are both long and branchy.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { numericAxis } from "../scaffold/axes.js"
import { CARD_WIDTH, chartLayout } from "../scaffold/layout.js"
import { chartColors } from "../scaffold/palette.js"
import {
  axisCaption,
  gridLines,
  horizontalGridLines,
  numericAxisLabels,
  svgRoot,
  verticalAxisLabels,
} from "../scaffold/render.js"

const HEIGHT = 400
const MARGINS = { top: 16, right: 16, bottom: 44, left: 56 }
const HEADROOM = 1.05

export const Point = Schema.Struct({ x: Schema.Number, y: Schema.Number, label: Schema.String })
export type Point = typeof Point.Type

export const Props = Schema.Struct({
  data: Schema.Array(Point),
  xLabel: Schema.String,
  yLabel: Schema.String,
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  thresholdX: Schema.optionalKey(Schema.Number),
  thresholdY: Schema.optionalKey(Schema.Number),
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredPoint: { index: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The point under the pointer, if any. */
export const Model = Schema.Option(Schema.Number)
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredPoint: ({ index }) => Option.some(index),
    LeftChart: () => Option.none(),
  })

/** A point is at risk when it is past either threshold, matching the React rule. */
const atRisk = (props: Props, point: Point): boolean =>
  (props.thresholdX !== undefined && point.x > props.thresholdX) ||
  (props.thresholdY !== undefined && point.y > props.thresholdY)

/** One line describing a point: the readout's text, reused as a native tooltip. */
const pointText = (props: Props, point: Point): string =>
  `${point.label} — ${props.xLabel}: ${point.x.toLocaleString()}, ${props.yLabel}: ${point.y.toLocaleString()}`

export const Scatter = Html.component({
  name: "Scatter",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const props = h.props
    const { data, description, thresholdX, thresholdY } = props
    const title = props.title ?? `${props.yLabel} against ${props.xLabel}`
    const layout = chartLayout({ width: props.width ?? CARD_WIDTH, height: HEIGHT }, MARGINS)
    const maxX = data.reduce((running, point) => Math.max(running, point.x), 0) * HEADROOM
    const maxY = data.reduce((running, point) => Math.max(running, point.y), 0) * HEADROOM
    const xAxis = numericAxis(maxX, layout.plot.width, 5, (value) => Math.round(value).toLocaleString())
    const yAxis = numericAxis(maxY, layout.plot.height, 5, (value) => Math.round(value).toLocaleString())

    // The vertical scale is inverted: zero sits on the baseline, not the top.
    const yPosition = (value: number): number => layout.plot.height - yAxis.scale(value)
    const yTicks = yAxis.ticks.map((tick) => ({ ...tick, position: layout.plot.height - tick.position }))

    const guide = (x1: number, y1: number, x2: number, y2: number) =>
      h.el("line").attrs({
        x1: String(x1),
        x2: String(x2),
        y1: String(y1),
        y2: String(y2),
        stroke: chartColors.orange,
        "stroke-width": "1.5",
        "stroke-dasharray": "6,4",
        opacity: "0.6",
        "aria-hidden": "true",
      })

    const points = data.map((point, index) => {
      const highlighted = Option.contains(active, index)
      const color = atRisk(props, point) ? chartColors.red : chartColors.accent
      return (
        h
          .el("circle")
          .attrs({
            cx: String(xAxis.scale(point.x)),
            cy: String(yPosition(point.y)),
            r: highlighted ? "7" : "4",
            fill: color,
            "fill-opacity": highlighted ? "0.95" : "0.6",
            stroke: color,
            "stroke-width": "1",
            "data-testid": `scatter-point-${index}`,
          })
          .on("pointerenter", Message.HoveredPoint({ index }))
          .on("pointerleave", Message.LeftChart())
          // The readout's text as a native tooltip, so a point still identifies
          // itself when the chart ships without a runtime.
          .children(h.el("title").children(pointText(props, point)))
      )
    })

    const readout = Option.match(
      Option.flatMap(active, (index) => Option.fromUndefinedOr(data[index])),
      {
        onNone: () => null,
        onSome: (point) =>
          h.p
            .class("chart-readout")
            .attrs({ "aria-live": "polite", "data-testid": "chart-readout" })
            .children(pointText(props, point)),
      },
    )

    return h.figure
      .attr("data-chart", "scatter")
      .children(
        svgRoot(h, { layout, title, responsive: true, ...(description === undefined ? {} : { description }) }, [
          ...gridLines(h, xAxis.ticks, layout.plot.height),
          ...horizontalGridLines(h, yTicks, layout.plot.width),
          ...numericAxisLabels(h, xAxis.ticks, layout.plot.height),
          ...verticalAxisLabels(h, yTicks),
          axisCaption(h, props.xLabel, { x: layout.plot.width / 2, y: layout.plot.height + 36 }),
          axisCaption(h, props.yLabel, { x: -40, y: layout.plot.height / 2, rotate: -90 }),
          thresholdX === undefined
            ? null
            : guide(xAxis.scale(thresholdX), 0, xAxis.scale(thresholdX), layout.plot.height),
          thresholdY === undefined ? null : guide(0, yPosition(thresholdY), layout.plot.width, yPosition(thresholdY)),
          ...points,
        ]),
        readout,
      )
  },
})
