/**
 * The plot frame shared by the scatter plot and the line chart.
 *
 * Laid out in HTML and CSS, so every label is set at its real size whatever the
 * card's width, and with no JavaScript, so a page can ship the chart as static
 * HTML. Positions are fractions of the plot, written as CSS percentages:
 *
 * - axis labels and captions are HTML text in a grid around the plot;
 * - gridlines, guides and lines are an SVG layer stretched over the plot, with
 *   strokes that keep their width (`vector-effect: non-scaling-stroke`);
 * - marks (points, dots) are HTML, so they stay round, each with a tooltip
 *   that shows on hover and on focus, styled in charts.css.
 *
 * A mark the keyboard can reach has `tabindex="0"`. Dense marks, such as two
 * hundred points, take `tabindex="-1"`: a tap or click still focuses one and
 * shows its tooltip, but tabbing does not step through them all. The data
 * table beside the chart carries every value for keyboard and screen readers.
 */

import { linearTicks } from "@opsydyn/foldkit-viz/math/scale"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

import { accessibleName } from "./render.js"

export type AxisTick = Readonly<{
  value: number
  fraction: number
  label: string
  /** Dropped in a narrow card, so the labels left do not run together. */
  minor?: boolean
}>

export type Scale = Readonly<{
  /** The value at the far end of the axis. */
  upper: number
  ticks: ReadonlyArray<AxisTick>
  /** Where a value sits along the axis, from 0 at the start to 1 at the end. */
  fraction: (value: number) => number
}>

const formatNumber = (value: number): string => Math.round(value).toLocaleString("en")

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
export const niceUpper = (max: number, count = 10): number => {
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

export type LinearOptions = Readonly<{
  /** The values are counts: the axis steps in whole numbers, so no label repeats. */
  integer?: boolean
}>

/** A zero-based linear axis, its top rounded up to a tick. */
export const linearScale = (
  max: number,
  count = 5,
  format: (value: number) => string = formatNumber,
  options: LinearOptions = {},
): Scale => {
  const nice = niceUpper(max, count)
  const upper = options.integer === true ? Math.max(1, Math.ceil(nice)) : nice
  const fraction = (value: number): number => Math.min(1, Math.max(0, value / upper))
  const values = linearTicks([0, upper], count).filter((value) => options.integer !== true || Number.isInteger(value))
  return {
    upper,
    fraction,
    ticks: values.map((value) => ({ value, fraction: fraction(value), label: format(value) })),
  }
}

/** Whether every value is a whole number, as counts are. */
export const allIntegers = (values: ReadonlyArray<number>): boolean => values.every((value) => Number.isInteger(value))

/**
 * A logarithmic axis over whole decades around `[min, max]`, for values such
 * as lines of code, where most sit near the start and a few run far out. A
 * value of one or less sits on the floor. Two decades or fewer also take the
 * 2 and 5 steps, so the axis never has only two or three labels.
 */
export const logScale = (min: number, max: number, format: (value: number) => string = formatNumber): Scale => {
  const lower = 10 ** Math.floor(Math.log10(Math.max(min, 1)))
  const upper = Math.max(10 ** Math.ceil(Math.log10(Math.max(max, 1))), lower * 10)
  const decades = Math.log10(upper / lower)
  const fraction = (value: number): number =>
    Math.min(1, Math.max(0, (Math.log10(Math.max(value, lower)) - Math.log10(lower)) / decades))
  const steps = decades <= 2 ? [1, 2, 5] : [1]
  const values: Array<number> = []
  for (let decade = lower; decade < upper; decade *= 10) {
    for (const step of steps) values.push(decade * step)
  }
  values.push(upper)
  return { upper, fraction, ticks: values.map((value) => ({ value, fraction: fraction(value), label: format(value) })) }
}

export type Edge = "start" | "middle" | "end"

/** Which way a tooltip or label hangs, so it stays inside the card near an edge. */
export const edgeOf = (fraction: number, margin = 0.2): Edge =>
  fraction < margin ? "start" : fraction > 1 - margin ? "end" : "middle"

/** A fraction as a CSS percentage, to three decimal places. */
export const percent = (fraction: number): string => `${Number((fraction * 100).toFixed(3))}%`

/** A gridline across the plot at a height, in the SVG layer's 0–100 frame. */
export const horizontalRule = <M>(h: Html.H<M>, fraction: number, className = "chart-plot__grid") =>
  h.el("line").attrs({
    class: className,
    x1: "0",
    x2: "100",
    y1: String(100 - fraction * 100),
    y2: String(100 - fraction * 100),
  })

/** A gridline down the plot at a position along it, in the SVG layer's 0–100 frame. */
export const verticalRule = <M>(h: Html.H<M>, fraction: number, className = "chart-plot__grid") =>
  h.el("line").attrs({ class: className, x1: String(fraction * 100), x2: String(fraction * 100), y1: "0", y2: "100" })

export type MarkOptions = Readonly<{
  /** Fractions along the plot: 0 is the left and the baseline. */
  x: number
  y: number
  /** What the mark is, read by its tooltip and by screen readers. */
  text: string
  color: string
  /** In the tab order; dense marks are reached by tap or click instead. */
  focusable: boolean
  testId: string
  className?: string
  /** The dot's diameter in pixels; 8 by default. */
  size?: number
}>

/** A mark with a tooltip that shows on hover and focus. */
export const plotMark = <M>(h: Html.H<M>, mark: MarkOptions) =>
  h.span
    .class(mark.className === undefined ? "chart-mark" : `chart-mark ${mark.className}`)
    .attrs({
      style: `left:${percent(mark.x)};bottom:${percent(mark.y)};--mark-color:${mark.color}${
        mark.size === undefined ? "" : `;--mark-base:${mark.size}px`
      }`,
      tabindex: mark.focusable ? "0" : "-1",
      role: "img",
      "aria-label": mark.text,
      "data-edge": edgeOf(mark.x),
      // Near the top, the tooltip hangs below the mark rather than off the card.
      "data-below": mark.y > 0.8 ? "true" : undefined,
      "data-testid": mark.testId,
    })
    .children(h.span.class("chart-tip").attr("aria-hidden", "true").children(mark.text))

export type FrameOptions<M> = Readonly<{
  title: string
  description?: string | undefined
  /** The plot's height in pixels; its width is the card's. */
  height: number
  xTicks: ReadonlyArray<AxisTick>
  yTicks: ReadonlyArray<AxisTick>
  xCaption?: string | undefined
  yCaption?: string | undefined
  /** Drawn in the SVG layer, in a 0–100 frame with y downward. */
  layers: ReadonlyArray<View.Input<M>>
  marks: ReadonlyArray<View.Input<M>>
}>

/** The plot and its axes: a grid of HTML labels round a plot area. */
export const plotFrame = <M>(h: Html.H<M>, frame: FrameOptions<M>) => {
  const longestY = frame.yTicks.reduce(
    (longest, tick) => (tick.label.length > longest.length ? tick.label : longest),
    "",
  )
  return h.div
    .class("chart-plot__body")
    .attr("style", `--plot-height:${frame.height}px`)
    .children(
      frame.yCaption === undefined
        ? null
        : h.span.class("chart-plot__y-caption").attr("aria-hidden", "true").children(frame.yCaption),
      h.div
        .class("chart-plot__y-ticks")
        .attr("aria-hidden", "true")
        .children(
          // Sets the column's width to the longest label; the ticks themselves
          // are positioned, so they take no room of their own.
          h.span.class("chart-plot__sizer").children(longestY),
          ...frame.yTicks.map((tick) =>
            h.span
              .class("chart-plot__y-tick")
              .attr("style", `bottom:${percent(tick.fraction)}`)
              .children(tick.label),
          ),
        ),
      h.div
        .class("chart-plot__area")
        .attrs({ role: "group", "aria-label": accessibleName(frame.title, frame.description) })
        .children(
          h
            .el("svg")
            .attrs({
              class: "chart-plot__svg",
              viewBox: "0 0 100 100",
              preserveAspectRatio: "none",
              "aria-hidden": "true",
            })
            .children(...frame.layers),
          ...frame.marks,
        ),
      h.div
        .class("chart-plot__x-ticks")
        .attr("aria-hidden", "true")
        .children(
          ...frame.xTicks.map((tick) =>
            h.span
              .class(tick.minor === true ? "chart-plot__x-tick chart-plot__x-tick--minor" : "chart-plot__x-tick")
              .attrs({ style: `left:${percent(tick.fraction)}`, "data-edge": edgeOf(tick.fraction, 0.04) })
              .children(tick.label),
          ),
        ),
      frame.xCaption === undefined
        ? null
        : h.span.class("chart-plot__x-caption").attr("aria-hidden", "true").children(frame.xCaption),
    )
}
