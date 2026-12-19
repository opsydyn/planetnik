/**
 * Line chart: one line per series over a shared, ordered set of labels, a dot
 * per value, and a legend when there is more than one series.
 *
 * Laid out in HTML and CSS round an SVG layer (scaffold/plot.ts), so its text
 * is set at its real size in any card and it needs no JavaScript. Each dot has
 * a tooltip on hover and focus. The x positions are d3's point scale, with a
 * tenth of a step of padding at each end, and the y axis runs from zero to a
 * tenth past the highest value, rounded up to a tick.
 *
 * Every series shares one y axis. Two measures on different scales, such as
 * commits and contributors, belong in two charts, not one.
 */

import { Schema } from "effect"
import { Html } from "effect/ui/html"

import { seriesColor } from "../scaffold/palette.js"
import { allIntegers, horizontalRule, linearScale, plotFrame, plotMark } from "../scaffold/plot.js"

const DEFAULT_HEIGHT = 240
const PADDING = 0.1
const HEADROOM = 1.1
const TICKS = 10
/** More dots than this stay out of the tab order. */
const DENSE = 40

export const LinePoint = Schema.Struct({ label: Schema.String, value: Schema.Number })
export type LinePoint = typeof LinePoint.Type

export const Series = Schema.Struct({
  name: Schema.String,
  data: Schema.Array(LinePoint),
  color: Schema.optionalKey(Schema.String),
})
export type Series = typeof Series.Type

export const Props = Schema.Struct({
  series: Schema.Array(Series),
  xLabel: Schema.optionalKey(Schema.String),
  yLabel: Schema.optionalKey(Schema.String),
  height: Schema.optionalKey(Schema.Number),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

/**
 * Where `count` evenly spaced points sit along `extent`, by d3's `scalePoint`:
 * `padding` steps of space at each end, and a lone point centred.
 */
export const pointPositions = (count: number, extent: number, padding = PADDING): ReadonlyArray<number> => {
  if (count === 0) return []
  const step = extent / Math.max(1, count - 1 + padding * 2)
  const start = (extent - step * (count - 1)) / 2
  return Array.from({ length: count }, (_, index) => start + step * index)
}

/**
 * Which of `count` labels an ordinal axis shows, by visx's `getTicks`: all of
 * them up to `ticks`, otherwise every nth from the first.
 */
export const shownTickIndexes = (count: number, ticks = TICKS): ReadonlyArray<number> => {
  const indexes = Array.from({ length: count }, (_, index) => index)
  if (count <= ticks) return indexes
  const every = Math.round((count - 1) / ticks)
  return indexes.filter((index) => index % every === 0)
}

/** One line describing a value, for its tooltip. */
const valueText = (props: Props, series: Series, point: LinePoint): string => {
  const reading = `${point.label}: ${point.value.toLocaleString("en")}`
  return props.series.length > 1 ? `${series.name} — ${reading}` : reading
}

const colorOf = (series: Series, index: number): string => series.color ?? seriesColor(index)

export const LineChart = Html.component({
  name: "LineChart",
  props: Props,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const props = h.props
    const { series, xLabel, yLabel, description } = props
    const title = props.title ?? (yLabel === undefined ? "Trend" : `${yLabel} over ${xLabel ?? "time"}`)

    // Nothing to draw without data.
    if (series.every((line) => line.data.length === 0)) {
      return h.figure.attrs({ "data-chart": "line", hidden: "" })
    }

    // Labels in the order they first appear, across every series.
    const labels = [...new Set(series.flatMap((line) => line.data.map((point) => point.label)))]
    const positions = pointPositions(labels.length, 1)
    const xOf = new Map(labels.map((label, index) => [label, positions[index] ?? 0]))
    const shown = shownTickIndexes(labels.length)
    const xTicks = shown.map((index, order) => ({
      value: index,
      fraction: positions[index] ?? 0,
      label: labels[index] ?? "",
      // Every other label gives way in a narrow card; the first always stays.
      minor: order % 2 === 1,
    }))

    const values = series.flatMap((line) => line.data.map((point) => point.value))
    const yScale = linearScale(Math.max(...values, 1) * HEADROOM, 5, undefined, { integer: allIntegers(values) })
    const pointCount = series.reduce((sum, line) => sum + line.data.length, 0)

    const lines = series.map((line, seriesIndex) =>
      h.el("path").attrs({
        class: "chart-plot__line",
        style: `--line-color:${colorOf(line, seriesIndex)}`,
        d: line.data
          .map(
            (point, index) =>
              `${index === 0 ? "M" : "L"}${((xOf.get(point.label) ?? 0) * 100).toFixed(3)},${(
                100 -
                yScale.fraction(point.value) * 100
              ).toFixed(3)}`,
          )
          .join(""),
        "data-testid": `line-series-${seriesIndex}`,
      }),
    )

    const dots = series.flatMap((line, seriesIndex) =>
      line.data.map((point, index) =>
        plotMark(h, {
          x: xOf.get(point.label) ?? 0,
          y: yScale.fraction(point.value),
          text: valueText(props, line, point),
          color: colorOf(line, seriesIndex),
          focusable: pointCount <= DENSE,
          testId: `line-point-${seriesIndex}-${index}`,
          size: 7,
        }),
      ),
    )

    const legend =
      series.length > 1
        ? h.ul
            .class("chart-legend chart-legend--row")
            .children(
              ...series.map((line, index) =>
                h.li
                  .class("chart-legend__item")
                  .children(
                    h.span
                      .class("chart-legend__swatch")
                      .attrs({ style: `background:${colorOf(line, index)}`, "aria-hidden": "true" }),
                    h.span.class("chart-legend__label").children(line.name),
                  ),
              ),
            )
        : null

    const valueAt = (line: Series, label: string): string => {
      const point = line.data.find((candidate) => candidate.label === label)
      return point === undefined ? "—" : point.value.toLocaleString("en")
    }

    return h.figure
      .class("chart-plot")
      .attr("data-chart", "line")
      .children(
        plotFrame(h, {
          title,
          description,
          height: props.height ?? DEFAULT_HEIGHT,
          xTicks,
          yTicks: yScale.ticks,
          xCaption: xLabel,
          yCaption: yLabel,
          layers: [...yScale.ticks.map((tick) => horizontalRule(h, tick.fraction)), ...lines],
          marks: dots,
        }),
        legend,
        h.div
          .class("chart-data-table")
          .children(
            h.table
              .attr("data-chart-table", "true")
              .children(
                h.caption.children(title),
                h.thead.children(
                  h.tr.children(
                    h.th.attr("scope", "col").children(xLabel ?? "Label"),
                    ...series.map((line) => h.th.attr("scope", "col").children(line.name)),
                  ),
                ),
                h.tbody.children(
                  ...labels.map((label) =>
                    h.tr.children(
                      h.th.attr("scope", "row").children(label),
                      ...series.map((line) => h.td.children(valueAt(line, label))),
                    ),
                  ),
                ),
              ),
          ),
      )
  },
})
