/**
 * Effect UI rendering helpers for report charts.
 *
 * Kept separate from the pure geometry in `layout` and `axes`, mirroring how
 * `@opsydyn/foldkit-viz` splits pure modules from its `effect-ui/` adapter: the
 * geometry stays testable without a DOM or a component runtime.
 *
 * SVG elements are built with `h.el(tag)`, as foldkit-viz's renderers do, so
 * `attrs` checks each attribute name against the tag.
 */

import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

import type { CategoryBand, NumericTick } from "./axes.js"
import type { ChartLayout } from "./layout.js"

export type SvgRootOptions = Readonly<{
  layout: ChartLayout
  title: string
  description?: string
  /**
   * Scale to the container width instead of pinning the frame's pixel size.
   *
   * The React charts measured their container with a `ResizeObserver` and
   * re-rendered, which is why `ChartCard` needed a skeleton and an `aria-busy`
   * state to cover the first paint. A `viewBox` with no width/height attribute
   * scales in CSS, so there is nothing to measure and no empty first frame.
   */
  responsive?: boolean
}>

/** What a chart's label reads: its title, and its description when it has one. */
export const accessibleName = (title: string, description: string | undefined): string =>
  description === undefined || description === "" ? title : `${title}. ${description}`

/**
 * An accessible SVG root. The chart is announced as a single image with a
 * name, rather than leaving screen readers to walk hundreds of bare shapes.
 */
export const svgRoot = <M>(
  h: Html.H<M>,
  { layout, title, description, responsive }: SvgRootOptions,
  children: ReadonlyArray<View.Input<M>>,
) =>
  h
    .el("svg")
    .attrs({
      viewBox: `0 0 ${layout.dimensions.width} ${layout.dimensions.height}`,
      ...(responsive === true
        ? {
            style: `width:100%;max-width:${layout.dimensions.width}px;height:auto`,
            preserveAspectRatio: "xMinYMin meet",
          }
        : { width: String(layout.dimensions.width), height: String(layout.dimensions.height) }),
      role: "img",
      "aria-label": accessibleName(title, description),
    })
    .children(
      h.el("title").children(title),
      description === undefined || description === "" ? null : h.el("desc").children(description),
      h
        .el("g")
        .attrs({ transform: `translate(${layout.plot.left}, ${layout.plot.top})` })
        .children(...children),
    )

/** Vertical gridlines at each tick, drawn behind the data. */
export const gridLines = <M>(h: Html.H<M>, ticks: ReadonlyArray<NumericTick>, height: number) =>
  ticks.map((tick) =>
    h.el("line").attrs({
      x1: String(tick.position),
      x2: String(tick.position),
      y1: "0",
      y2: String(height),
      stroke: "currentColor",
      "stroke-width": "0.5",
      opacity: "0.2",
      "aria-hidden": "true",
    }),
  )

/** Tick labels along the bottom edge. */
export const numericAxisLabels = <M>(h: Html.H<M>, ticks: ReadonlyArray<NumericTick>, height: number) =>
  ticks.map((tick) =>
    h
      .el("text")
      .attrs({
        x: String(tick.position),
        y: String(height + 16),
        "text-anchor": "middle",
        "font-size": "10",
        fill: "currentColor",
        "aria-hidden": "true",
      })
      .children(tick.label),
  )

/**
 * Category labels down the left edge. This is the piece `foldkit-viz` has no
 * equivalent for: its `axis` helper takes `format: (value: number) => string`.
 */
export const categoryAxisLabels = <M>(h: Html.H<M>, bands: ReadonlyArray<CategoryBand>, gap = 8) =>
  bands.map((b) =>
    h
      .el("text")
      .attrs({
        x: String(-gap),
        y: String(b.centre + 4),
        "text-anchor": "end",
        "font-size": "11",
        fill: "currentColor",
        "aria-hidden": "true",
      })
      .children(b.key),
  )

/** Horizontal gridlines at each tick of a vertical axis. */
export const horizontalGridLines = <M>(h: Html.H<M>, ticks: ReadonlyArray<NumericTick>, width: number) =>
  ticks.map((tick) =>
    h.el("line").attrs({
      x1: "0",
      x2: String(width),
      y1: String(tick.position),
      y2: String(tick.position),
      stroke: "currentColor",
      "stroke-width": "0.5",
      opacity: "0.2",
      "aria-hidden": "true",
    }),
  )

/** Tick labels down the left edge of a vertical axis. */
export const verticalAxisLabels = <M>(h: Html.H<M>, ticks: ReadonlyArray<NumericTick>, gap = 8) =>
  ticks.map((tick) =>
    h
      .el("text")
      .attrs({
        x: String(-gap),
        y: String(tick.position + 3),
        "text-anchor": "end",
        "font-size": "10",
        fill: "currentColor",
        "aria-hidden": "true",
      })
      .children(tick.label),
  )

/** An axis caption, centred on the plot edge it names. */
export const axisCaption = <M>(
  h: Html.H<M>,
  text: string,
  position: Readonly<{ x: number; y: number; rotate?: number }>,
) =>
  h
    .el("text")
    .attrs({
      x: String(position.x),
      y: String(position.y),
      "text-anchor": "middle",
      "font-size": "11",
      fill: "currentColor",
      "aria-hidden": "true",
      transform: position.rotate === undefined ? undefined : `rotate(${position.rotate}, ${position.x}, ${position.y})`,
    })
    .children(text)
