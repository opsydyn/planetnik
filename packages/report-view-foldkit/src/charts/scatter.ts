/**
 * Scatter plot: one value against another, with threshold guides. A point
 * past either threshold is drawn in the risk colour, which is how the
 * complexity report flags units that are both long and branchy.
 *
 * Laid out in HTML and CSS round an SVG layer (scaffold/plot.ts), so its text
 * is set at its real size in any card and it needs no JavaScript. Three things
 * keep a few hundred points readable:
 *
 * - the x axis turns logarithmic when the values span two decades or more, as
 *   lines of code and commit counts do, so most points are not squeezed into
 *   the left edge;
 * - points at exactly the same place are one mark, larger, that names them
 *   all, rather than a stack that reads as one;
 * - every point is a little transparent, so dense areas read darker.
 */

import { Schema } from "effect"
import { Html } from "effect/ui/html"

import { chartColors, seriesColor } from "../scaffold/palette.js"
import {
  allIntegers,
  horizontalRule,
  linearScale,
  logScale,
  plotFrame,
  plotMark,
  verticalRule,
} from "../scaffold/plot.js"

const HEIGHT = 320
/** The span of x values, as a ratio of largest to smallest, past which the axis turns logarithmic. */
const LOG_RATIO = 100
/** More marks than this stay out of the tab order. */
const DENSE = 40
/** A stacked mark names this many points before it counts the rest. */
const NAMED = 3
const POINT = seriesColor(0)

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
  /** A logarithmic x axis; by default, when the values span two decades or more. */
  logX: Schema.optionalKey(Schema.Boolean),
})
export type Props = typeof Props.Type

/** A point is at risk when it is past either threshold. */
const atRisk = (props: Props, point: Point): boolean =>
  (props.thresholdX !== undefined && point.x > props.thresholdX) ||
  (props.thresholdY !== undefined && point.y > props.thresholdY)

type Stack = Readonly<{ x: number; y: number; points: ReadonlyArray<Point> }>

/** Points at the same place, in the order their first point appears. */
const stacks = (data: ReadonlyArray<Point>): ReadonlyArray<Stack> => {
  const byPlace = new Map<string, Array<Point>>()
  for (const point of data) {
    const key = `${point.x}:${point.y}`
    byPlace.set(key, [...(byPlace.get(key) ?? []), point])
  }
  return [...byPlace.values()].map((points) => ({ x: points[0]!.x, y: points[0]!.y, points }))
}

const reading = (props: Props, x: number, y: number): string =>
  `${props.xLabel}: ${x.toLocaleString("en")}, ${props.yLabel}: ${y.toLocaleString("en")}`

/** What a mark says: its point, or how many share its place and which. */
const stackText = (props: Props, stack: Stack): string => {
  if (stack.points.length === 1) return `${stack.points[0]!.label} — ${reading(props, stack.x, stack.y)}`
  const named = stack.points.slice(0, NAMED).map((point) => point.label)
  const rest = stack.points.length - named.length
  return `${stack.points.length} at ${reading(props, stack.x, stack.y)} — ${named.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`
}

const legendItem = <M>(h: Html.H<M>, color: string, label: string) =>
  h.li
    .class("chart-legend__item")
    .children(
      h.span
        .class("chart-legend__swatch chart-legend__swatch--dot")
        .attrs({ style: `background:${color}`, "aria-hidden": "true" }),
      h.span.class("chart-legend__label").children(label),
    )

export const Scatter = Html.component({
  name: "Scatter",
  props: Props,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const props = h.props
    const { data, description, thresholdX, thresholdY } = props
    const title = props.title ?? `${props.yLabel} against ${props.xLabel}`

    const xs = data.map((point) => point.x)
    const maxX = Math.max(...xs, 1)
    const minX = Math.max(Math.min(...xs, maxX), 1)
    const log = props.logX ?? maxX / minX >= LOG_RATIO
    const ys = data.map((point) => point.y)
    const xScale = log ? logScale(minX, maxX) : linearScale(maxX * 1.05, 5, undefined, { integer: allIntegers(xs) })
    const yScale = linearScale(Math.max(...ys, 1) * 1.05, 5, undefined, { integer: allIntegers(ys) })
    const thresholds = thresholdX !== undefined || thresholdY !== undefined
    const risky = data.filter((point) => atRisk(props, point)).length

    const all = stacks(data)
    const focusable = all.length <= DENSE
    const marks = all.map((stack, index) =>
      plotMark(h, {
        x: xScale.fraction(stack.x),
        y: yScale.fraction(stack.y),
        text: stackText(props, stack),
        color: stack.points.some((point) => atRisk(props, point)) ? chartColors.red : POINT,
        focusable,
        testId: `scatter-point-${index}`,
        className: "chart-mark--scatter",
        // A stack's area grows with how many it holds.
        size: Math.min(16, Math.round(7 * Math.sqrt(stack.points.length))),
      }),
    )

    const xCaption = log ? `${props.xLabel} (log scale)` : props.xLabel

    return h.figure
      .class("chart-plot")
      .attr("data-chart", "scatter")
      .children(
        plotFrame(h, {
          title,
          description,
          height: HEIGHT,
          xTicks: xScale.ticks,
          yTicks: yScale.ticks,
          xCaption,
          yCaption: props.yLabel,
          layers: [
            ...yScale.ticks.map((tick) => horizontalRule(h, tick.fraction)),
            ...xScale.ticks.map((tick) => verticalRule(h, tick.fraction)),
            thresholdX === undefined ? null : verticalRule(h, xScale.fraction(thresholdX), "chart-plot__guide"),
            thresholdY === undefined ? null : horizontalRule(h, yScale.fraction(thresholdY), "chart-plot__guide"),
          ],
          marks,
        }),
        thresholds
          ? h.ul.class("chart-legend chart-legend--row").children(
              // Only the colours drawn.
              risky < data.length ? legendItem(h, POINT, "Within thresholds") : null,
              risky > 0 ? legendItem(h, chartColors.red, "Past a threshold") : null,
              h.li
                .class("chart-legend__item chart-legend__note")
                .children(
                  `Dashed lines: ${[
                    thresholdX === undefined ? null : `${props.xLabel} ${thresholdX.toLocaleString("en")}`,
                    thresholdY === undefined ? null : `${props.yLabel} ${thresholdY.toLocaleString("en")}`,
                  ]
                    .filter((part) => part !== null)
                    .join(", ")}`,
                ),
            )
          : null,
        h.div
          .class("chart-data-table")
          .children(
            h.table
              .attr("data-chart-table", "true")
              .children(
                h.caption.children(title),
                h.thead.children(
                  h.tr.children(
                    h.th.attr("scope", "col").children("Name"),
                    h.th.attr("scope", "col").children(props.xLabel),
                    h.th.attr("scope", "col").children(props.yLabel),
                  ),
                ),
                h.tbody.children(
                  ...data.map((point) =>
                    h.tr.children(
                      h.th.attr("scope", "row").children(point.label),
                      h.td.children(point.x.toLocaleString("en")),
                      h.td.children(point.y.toLocaleString("en")),
                    ),
                  ),
                ),
              ),
          ),
      )
  },
})
