/**
 * Line chart island.
 *
 * Replaces the React/visx `LineChart`: one line per series over a shared,
 * ordered set of labels, a dot per value, and a legend when there is more than
 * one series. The geometry copies the visx chart's: a d3 point scale with a
 * tenth of a step of padding, a value axis from zero to a tenth past the
 * highest value rounded up to a tick, and about ten x labels turned 45°.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { numericAxis } from "../scaffold/axes.js"
import { CARD_WIDTH, chartLayout, LABEL_CHAR_WIDTH } from "../scaffold/layout.js"
import { chartColors, seriesColor } from "../scaffold/palette.js"
import { axisCaption, horizontalGridLines, svgRoot, verticalAxisLabels } from "../scaffold/render.js"

const DEFAULT_HEIGHT = 280
const PADDING = 0.1
const HEADROOM = 1.1
const TICKS = 10
// A label turned 45° drops by its length times sin 45°.
const SIN_45 = Math.SQRT1_2
// Tick labels are 10px; LABEL_CHAR_WIDTH is measured at 11px.
const TICK_CHAR_WIDTH = (LABEL_CHAR_WIDTH * 10) / 11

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
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredPoint: { series: Schema.Number, index: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The point under the pointer, by series and position in that series. */
export const Model = Schema.Option(Schema.Struct({ series: Schema.Number, index: Schema.Number }))
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredPoint: ({ series, index }) => Option.some({ series, index }),
    LeftChart: () => Option.none(),
  })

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

/** d3's tick step for `[0, max]` in about `count` ticks: 1, 2 or 5 times a power of ten. */
const tickStep = (max: number, count: number): number => {
  const raw = max / count
  const power = Math.floor(Math.log10(raw))
  const error = raw / 10 ** power
  const factor = error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.SQRT2 ? 2 : 1
  return factor * 10 ** power
}

/**
 * The top of a zero-based value axis, rounded up to a tick as d3's `nice()`
 * rounds it: repeated until the step stops changing.
 */
export const niceUpper = (max: number, count = TICKS): number => {
  if (!(Number.isFinite(max) && max > 0)) return 1
  let upper = max
  let previous = Number.NaN
  for (let pass = 0; pass < 10; pass++) {
    const step = tickStep(upper, count)
    if (step === previous) break
    upper = Math.ceil(upper / step) * step
    previous = step
  }
  // Rounding through a power of ten below one can leave 0.30000000000000004.
  return Number(upper.toPrecision(12))
}

/** One line describing a value: the readout's text, reused as a native tooltip. */
const valueText = (props: Props, series: Series, point: LinePoint): string => {
  const reading = `${point.label}: ${point.value.toLocaleString()}`
  return props.series.length > 1 ? `${series.name} — ${reading}` : reading
}

const colorOf = (series: Series, index: number): string => series.color ?? seriesColor(index)

export const LineChart = Html.component({
  name: "LineChart",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const props = h.props
    const { series, xLabel, yLabel, description } = props
    const title = props.title ?? (yLabel === undefined ? "Trend" : `${yLabel} over ${xLabel ?? "time"}`)

    // The React chart drew nothing at all without data.
    if (series.every((line) => line.data.length === 0)) {
      return h.figure.attrs({ "data-chart": "line", hidden: "" })
    }

    // Labels in the order they first appear, across every series.
    const labels = [...new Set(series.flatMap((line) => line.data.map((point) => point.label)))]
    const shown = shownTickIndexes(labels.length)
    const longestShown = shown.reduce((longest, index) => Math.max(longest, labels[index]?.length ?? 0), 0)

    const maxValue = Math.max(...series.flatMap((line) => line.data.map((point) => point.value)), 1)
    const upper = niceUpper(maxValue * HEADROOM)
    const format = (value: number) => Math.round(value).toLocaleString()
    const longestTick = format(upper).length

    // Margins grow to fit the labels, so neither the turned x labels nor the
    // y tick labels run into their axis captions.
    const labelDrop = Math.ceil(longestShown * TICK_CHAR_WIDTH * SIN_45) + 12
    const margins = {
      top: 20,
      right: 20,
      bottom: Math.max(50, labelDrop + (xLabel === undefined ? 8 : 26)),
      left: Math.max(50, Math.ceil(longestTick * TICK_CHAR_WIDTH) + 8 + (yLabel === undefined ? 8 : 20)),
    }
    const layout = chartLayout({ width: props.width ?? CARD_WIDTH, height: props.height ?? DEFAULT_HEIGHT }, margins)
    const plot = layout.plot

    const positions = pointPositions(labels.length, plot.width)
    const xOf = new Map(labels.map((label, index) => [label, positions[index] ?? 0]))
    const yAxis = numericAxis(upper, plot.height, TICKS, format)
    const yOf = (value: number): number => plot.height - yAxis.scale(value)
    const yTicks = yAxis.ticks.map((tick) => ({ ...tick, position: plot.height - tick.position }))

    const xTickLabels = shown.map((index) => {
      const x = positions[index] ?? 0
      const y = plot.height + 12
      return h
        .el("text")
        .attrs({
          x: String(x),
          y: String(y),
          "text-anchor": "end",
          "font-size": "10",
          fill: "currentColor",
          transform: `rotate(-45, ${x}, ${y})`,
          "aria-hidden": "true",
        })
        .children(labels[index] ?? "")
    })

    const lines = series.map((line, seriesIndex) => {
      const color = colorOf(line, seriesIndex)
      const path = line.data
        .map((point, index) => `${index === 0 ? "M" : "L"}${xOf.get(point.label) ?? 0},${yOf(point.value)}`)
        .join("")
      const dots = line.data.map((point, index) => {
        const highlighted = Option.exists(active, (hit) => hit.series === seriesIndex && hit.index === index)
        return (
          h
            .el("circle")
            .attrs({
              cx: String(xOf.get(point.label) ?? 0),
              cy: String(yOf(point.value)),
              r: highlighted ? "6" : "3.5",
              fill: color,
              stroke: "#fff",
              "stroke-width": "1.5",
              "data-testid": `line-point-${seriesIndex}-${index}`,
            })
            .on("pointerenter", Message.HoveredPoint({ series: seriesIndex, index }))
            .on("pointerleave", Message.LeftChart())
            // The readout's text as a native tooltip, so a dot still identifies
            // itself when the chart ships without a runtime.
            .children(h.el("title").children(valueText(props, line, point)))
        )
      })
      return h
        .el("g")
        .attr("data-testid", `line-series-${seriesIndex}`)
        .children(h.el("path").attrs({ d: path, fill: "none", stroke: color, "stroke-width": "2" }), ...dots)
    })

    const readout = Option.match(
      Option.flatMap(active, (hit) => {
        const line = series[hit.series]
        const point = line?.data[hit.index]
        return line === undefined || point === undefined ? Option.none() : Option.some(valueText(props, line, point))
      }),
      {
        onNone: () => null,
        onSome: (text) =>
          h.p.class("chart-readout").attrs({ "aria-live": "polite", "data-testid": "chart-readout" }).children(text),
      },
    )

    const legend =
      series.length > 1
        ? h.ul
            .class("chart-legend chart-legend--row")
            // As wide as the chart, so it centres under the lines rather than
            // across a card the chart stops short of.
            .attr("style", `max-width:${layout.dimensions.width}px`)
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
      return point === undefined ? "—" : point.value.toLocaleString()
    }

    return h.figure.attr("data-chart", "line").children(
      svgRoot(h, { layout, title, responsive: true, ...(description === undefined ? {} : { description }) }, [
        ...horizontalGridLines(h, yTicks, plot.width),
        h.el("line").attrs({
          x1: "0",
          x2: String(plot.width),
          y1: String(plot.height),
          y2: String(plot.height),
          stroke: chartColors.border,
          "aria-hidden": "true",
        }),
        ...verticalAxisLabels(h, yTicks),
        ...xTickLabels,
        xLabel === undefined
          ? null
          : axisCaption(h, xLabel, { x: plot.width / 2, y: plot.height + margins.bottom - 8 }),
        yLabel === undefined
          ? null
          : axisCaption(h, yLabel, { x: -(margins.left - 12), y: plot.height / 2, rotate: -90 }),
        ...lines,
      ]),
      legend,
      readout,
      h.table
        .class("chart-data-table")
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
    )
  },
})
