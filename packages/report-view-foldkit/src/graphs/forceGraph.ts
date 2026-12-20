/**
 * A force-directed graph: nodes pulled together by their links and pushed
 * apart by each other, drawn as SVG.
 *
 * Replaces the React `ForceGraph`, which drew with sigma.js in WebGL. SVG
 * cannot draw the hundred thousand links WebGL could, so this draws the
 * strongest `maxEdges` links (they arrive strongest first) and the nodes they
 * touch, and says so under the graph. The layout is foldkit-viz's force
 * simulation, seeded, so the same graph always lands the same way.
 *
 * Its behaviour follows the React graph: hovering a node or link names it
 * under the graph, a node with an `href` opens it, and the graph zooms with
 * the +/−/reset controls and pans by dragging.
 */

import { runForceLayout } from "@opsydyn/foldkit-viz/simulation"
import { Effect, Option, Queue, Schema, Stream } from "effect"
import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { CARD_WIDTH } from "../scaffold/layout.js"
import { accessibleName } from "../scaffold/render.js"

const FOOTER_HEIGHT = 54
const PADDING = 32
const DEFAULT_MAX_EDGES = 400
// A small graph labels every node whose label fits; a larger one, only the biggest.
const LABEL_ALL_UP_TO = 40
const LABELLED_IN_LARGE = 15
const MIN_SCALE = 0.25
const MAX_SCALE = 4
const ZOOM_STEP = 1.5

export const ForceGraphNode = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  meta: Schema.optional(Schema.String),
  size: Schema.Number,
  color: Schema.String,
  href: Schema.optional(Schema.String),
})
export type ForceGraphNode = typeof ForceGraphNode.Type

export const ForceGraphEdge = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  target: Schema.String,
  weight: Schema.Number,
  size: Schema.Number,
  color: Schema.String,
  label: Schema.String,
  meta: Schema.optional(Schema.String),
})
export type ForceGraphEdge = typeof ForceGraphEdge.Type

export const Props = Schema.Struct({
  nodes: Schema.Array(ForceGraphNode),
  edges: Schema.Array(ForceGraphEdge),
  height: Schema.optionalKey(Schema.Number),
  emptyMessage: Schema.optionalKey(Schema.String),
  footerNote: Schema.optionalKey(Schema.String),
  /** The most links to draw, strongest first. */
  maxEdges: Schema.optionalKey(Schema.Number),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredNode: { id: Schema.String },
  HoveredEdge: { id: Schema.String },
  LeftItem: {},
  ClickedZoomIn: {},
  ClickedZoomOut: {},
  ClickedResetView: {},
  PressedCanvas: { x: Schema.Number, y: Schema.Number },
  MovedPointer: { x: Schema.Number, y: Schema.Number },
  ReleasedCanvas: {},
  MeasuredScale: { scale: Schema.Number },
})
export type Message = typeof Message.Type

const Hovered = Schema.Struct({ kind: Schema.Literals(["node", "edge"]), id: Schema.String })

export const Model = Schema.Struct({
  hovered: Schema.Option(Hovered),
  scale: Schema.Number,
  panX: Schema.Number,
  panY: Schema.Number,
  /** Where the last drag step was, while the canvas is held. */
  dragFrom: Schema.Option(Schema.Struct({ x: Schema.Number, y: Schema.Number })),
  /** Screen pixels per layout unit, as the browser draws the graph: 1 until it is measured. */
  drawnScale: Schema.Number,
  /** Whether the browser has measured the graph; until then the stylesheet picks the labels shown. */
  measured: Schema.Boolean,
})
export type Model = typeof Model.Type

export const initialModel: Model = {
  hovered: Option.none(),
  scale: 1,
  panX: 0,
  panY: 0,
  dragFrom: Option.none(),
  drawnScale: 1,
  measured: false,
}

const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))

export const update = (model: Model, message: Message): Model =>
  Message.match(message, {
    HoveredNode: ({ id }) => ({ ...model, hovered: Option.some({ kind: "node" as const, id }) }),
    HoveredEdge: ({ id }) => ({ ...model, hovered: Option.some({ kind: "edge" as const, id }) }),
    LeftItem: () => ({ ...model, hovered: Option.none() }),
    ClickedZoomIn: () => ({ ...model, scale: clampScale(model.scale * ZOOM_STEP) }),
    ClickedZoomOut: () => ({ ...model, scale: clampScale(model.scale / ZOOM_STEP) }),
    ClickedResetView: () => ({ ...model, scale: 1, panX: 0, panY: 0 }),
    PressedCanvas: ({ x, y }) => ({ ...model, dragFrom: Option.some({ x, y }) }),
    MovedPointer: ({ x, y }) =>
      Option.match(model.dragFrom, {
        onNone: () => model,
        // The pointer moves in screen pixels; the pan is in layout units.
        onSome: (from) => ({
          ...model,
          panX: model.panX + (x - from.x) / model.drawnScale,
          panY: model.panY + (y - from.y) / model.drawnScale,
          dragFrom: Option.some({ x, y }),
        }),
      }),
    ReleasedCanvas: () => ({ ...model, dragFrom: Option.none() }),
    MeasuredScale: ({ scale }) => ({ ...model, drawnScale: scale, measured: true }),
  })

export type PlacedNode = ForceGraphNode & { readonly x: number; readonly y: number; readonly radius: number }

export type GraphLayout = Readonly<{
  nodes: ReadonlyArray<PlacedNode>
  edges: ReadonlyArray<ForceGraphEdge>
  /** Links left out to keep the graph drawable. */
  hiddenEdges: number
}>

/** sigma sizes were radii in its own units; these are drawn a little smaller in SVG. */
const radiusOf = (size: number): number => Math.max(3, size * 0.6)

/**
 * The strongest `maxEdges` links that join two known nodes, the nodes they
 * touch, and where each node lands, fitted into `width` by `height`.
 */
export const layoutGraph = (
  nodes: ReadonlyArray<ForceGraphNode>,
  edges: ReadonlyArray<ForceGraphEdge>,
  width: number,
  height: number,
  maxEdges = DEFAULT_MAX_EDGES,
): GraphLayout => {
  const known = new Set(nodes.map((node) => node.id))
  const seen = new Set<string>()
  const drawable = edges.filter((edge) => {
    if (!known.has(edge.source) || !known.has(edge.target) || seen.has(edge.id)) return false
    seen.add(edge.id)
    return true
  })
  const kept = drawable.slice(0, maxEdges)
  const touched = new Set(kept.flatMap((edge) => [edge.source, edge.target]))
  const shown = nodes.filter((node) => touched.has(node.id))
  const largest = shown.reduce((max, node) => Math.max(max, radiusOf(node.size)), 0)

  const layout = runForceLayout({
    nodes: shown,
    links: kept,
    width,
    height,
    strength: -60,
    linkDistance: 40,
    collideRadius: largest + 2,
  })

  // Fitted to the box, as the React graph's camera reset fitted it.
  const xs = layout.nodes.map((node) => node.x)
  const ys = layout.nodes.map((node) => node.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const spanX = Math.max(Math.max(...xs) - minX, 1)
  const spanY = Math.max(Math.max(...ys) - minY, 1)
  const inset = PADDING + largest
  const scale = Math.min((width - inset * 2) / spanX, (height - inset * 2) / spanY)
  const offsetX = (width - spanX * scale) / 2
  const offsetY = (height - spanY * scale) / 2

  const placed = shown.map((node, index) => {
    const at = layout.nodes[index]!
    return {
      ...node,
      x: shown.length === 1 ? width / 2 : offsetX + (at.x - minX) * scale,
      y: shown.length === 1 ? height / 2 : offsetY + (at.y - minY) * scale,
      radius: radiusOf(node.size),
    }
  })

  return { nodes: placed, edges: kept, hiddenEdges: drawable.length - kept.length }
}

// The layout is the costly part of a render and depends only on the data, so
// it is kept per edge list: hovering, zooming and panning reuse it.
type CachedLayout = Readonly<{ nodes: ReadonlyArray<ForceGraphNode>; key: string; layout: GraphLayout }>
const layouts = new WeakMap<ReadonlyArray<ForceGraphEdge>, CachedLayout>()

const cachedLayout = (props: Props, width: number, height: number): GraphLayout => {
  const maxEdges = props.maxEdges ?? DEFAULT_MAX_EDGES
  const key = `${width}x${height}:${maxEdges}`
  const found = layouts.get(props.edges)
  if (found !== undefined && found.nodes === props.nodes && found.key === key) return found.layout
  const layout = layoutGraph(props.nodes, props.edges, width, height, maxEdges)
  layouts.set(props.edges, { nodes: props.nodes, key, layout })
  return layout
}

// A label's box on screen: the 12px font's average character width, and its 15px line plus a gap.
const LABEL_CHAR_PX = 7
const LABEL_HEIGHT = 18
const LABEL_GAP_PX = 4

export type LabelPlacement = Readonly<{
  side: "left" | "right"
  /** Where the text is anchored: its start when it sits right of the node, its end when left. */
  x: number
  box: Readonly<{ left: number; right: number; top: number; bottom: number }>
}>

/**
 * Where a node's label goes, in layout units. Labels keep their size on screen,
 * so a graph drawn at `labelScale` screen pixels per unit gives each label
 * 1/labelScale units per pixel: smaller drawings fit fewer labels, zooming in
 * fits more. A label sits right of its node, or left of it when the right
 * would run further off the graph's `width`, as it does near the right edge
 * of a graph drawn small.
 */
export const labelPlacement = (
  node: PlacedNode,
  labelScale: number,
  width: number,
  side?: LabelPlacement["side"],
): LabelPlacement => {
  const gap = LABEL_GAP_PX / labelScale
  const textWidth = (node.label.length * LABEL_CHAR_PX) / labelScale
  const top = node.y - LABEL_HEIGHT / 2 / labelScale
  const bottom = node.y + LABEL_HEIGHT / 2 / labelScale
  const rightStart = node.x + node.radius + gap
  const leftEnd = node.x - node.radius - gap
  const rightOverflow = rightStart + textWidth - width
  const leftOverflow = textWidth - leftEnd
  const onLeft = side === undefined ? rightOverflow > 0 && leftOverflow < rightOverflow : side === "left"
  return onLeft
    ? { side: "left", x: leftEnd, box: { left: leftEnd - textWidth, right: leftEnd, top, bottom } }
    : { side: "right", x: rightStart, box: { left: rightStart, right: rightStart + textWidth, top, bottom } }
}

// The drawing scales a first paint plans for, smallest first: a phone draws a wide graph at about a third.
const FIRST_PAINT_SCALES = [0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1] as const

export type FirstPaintLabel = Readonly<{ minScale: number; placement: LabelPlacement }>

/**
 * The labels a server-rendered graph carries, before the browser has measured
 * how big it is drawn. Each gets the smallest scale it fits at, and the
 * stylesheet shows it only when the graph is drawn at least that big. The
 * choice is nested: a label chosen at one scale keeps its place at every
 * bigger one, where it is smaller, so the labels shown never overlap. Each
 * label keeps the side it was placed on at its smallest scale.
 */
export const firstPaintLabels = (
  nodes: ReadonlyArray<PlacedNode>,
  width = CARD_WIDTH,
  scales: ReadonlyArray<number> = FIRST_PAINT_SCALES,
): ReadonlyMap<string, FirstPaintLabel> => {
  const limit = nodes.length <= LABEL_ALL_UP_TO ? nodes.length : LABELLED_IN_LARGE
  const bySize = nodes.toSorted((a, b) => b.size - a.size || a.id.localeCompare(b.id))
  const chosen = new Map<string, FirstPaintLabel>()
  for (const scale of scales) {
    const placed = bySize
      .filter((node) => chosen.has(node.id))
      .map((node) => labelPlacement(node, scale, width, chosen.get(node.id)!.placement.side).box)
    for (const node of bySize) {
      if (chosen.size >= limit) break
      if (chosen.has(node.id)) continue
      const placement = labelPlacement(node, scale, width)
      const { box } = placement
      const fits = box.left >= 0 && box.right <= width
      const overlaps = placed.some(
        (other) => box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom,
      )
      if (!fits || overlaps) continue
      placed.push(box)
      chosen.set(node.id, { minScale: scale, placement })
    }
  }
  return chosen
}

/**
 * Which nodes carry a label once the graph is measured: the first paint's
 * choice for every planned scale up to `labelScale`, then any more that fit
 * at `labelScale` itself. Measuring only ever adds labels to what the first
 * paint showed. Within each scale the biggest node goes first, and a label is
 * left out if it would overlap one already chosen or run off the graph, as
 * sigma thinned its labels by density. A small graph may label every node that
 * fits; a larger one, at most the biggest few. The node under the pointer or
 * keyboard focus is always labelled. `labelScale` is how many screen pixels a
 * layout unit takes, zoom included.
 */
export const chosenLabels = (
  nodes: ReadonlyArray<PlacedNode>,
  labelScale = 1,
  width = CARD_WIDTH,
): ReadonlyMap<string, FirstPaintLabel> =>
  firstPaintLabels(nodes, width, [...FIRST_PAINT_SCALES.filter((scale) => scale < labelScale), labelScale])

export const labelledIds = (
  nodes: ReadonlyArray<PlacedNode>,
  hoveredId: string | undefined,
  labelScale = 1,
  width = CARD_WIDTH,
): ReadonlySet<string> => {
  const chosen = new Set(chosenLabels(nodes, labelScale, width).keys())
  if (hoveredId !== undefined) chosen.add(hoveredId)
  return chosen
}

const plural = (count: number, word: string): string => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`

/**
 * Measures how big the browser draws the graph. The SVG fits its layout into
 * the canvas keeping its shape, so the scale is the smaller of the canvas's
 * width and height over the layout's. It reports again whenever the canvas
 * changes size, so labels and dragging keep their size on screen at any width.
 */
const DrawnScale = Mount.makeStream(
  "ForceGraphDrawnScale",
  { args: { width: Schema.Number, height: Schema.Number } },
  (canvas: HTMLElement, args, changes) =>
    Stream.callback<Message>((queue) =>
      Effect.gen(function* () {
        let layout = args
        const measure = () => {
          const { clientWidth, clientHeight } = canvas
          if (clientWidth > 0 && clientHeight > 0) {
            const scale = Math.min(clientWidth / layout.width, clientHeight / layout.height)
            Queue.offerUnsafe(queue, Message.MeasuredScale({ scale }))
          }
        }
        measure()
        if (typeof ResizeObserver !== "undefined") {
          const observer = new ResizeObserver(measure)
          observer.observe(canvas)
          yield* Effect.addFinalizer(() => Effect.sync(() => observer.disconnect()))
        }
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            layout = next
            measure()
          }),
        ).pipe(Effect.forkScoped)
      }),
    ),
)

export const ForceGraph = Html.component({
  name: "ForceGraph",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => initialModel,
  update: ($, message) => update($.model, message),
  view: (h, model) => {
    const props = h.props
    const height = props.height ?? 540
    const emptyMessage = props.emptyMessage ?? "Not enough graph data to render this view."
    const title = props.title ?? "Force-directed graph"

    if (props.nodes.length <= 1 || props.edges.length === 0) {
      return h.div
        .class("chart-force__empty")
        .attrs({ "data-chart": "force", style: `height:${height}px` })
        .children(emptyMessage)
    }

    const width = CARD_WIDTH
    const graphHeight = Math.max(height - FOOTER_HEIGHT, 220)
    const layout = cachedLayout(props, width, graphHeight)
    const byId = new Map(layout.nodes.map((node) => [node.id, node]))
    const hovered = Option.getOrUndefined(model.hovered)
    // Labels sit inside the zoomed group, so their size on screen is the drawing's scale times the zoom.
    const labelScale = model.drawnScale * model.scale
    const chosen = chosenLabels(layout.nodes, labelScale, width)

    const edgeMarks = layout.edges.map((edge) => {
      const source = byId.get(edge.source)!
      const target = byId.get(edge.target)!
      const isHovered = hovered?.kind === "edge" && hovered.id === edge.id
      return h
        .el("line")
        .attrs({
          x1: String(source.x),
          y1: String(source.y),
          x2: String(target.x),
          y2: String(target.y),
          stroke: edge.color,
          "stroke-width": String(isHovered ? edge.size + 2 : edge.size),
          "stroke-linecap": "round",
          class: "chart-force__edge",
        })
        .on("pointerenter", Message.HoveredEdge({ id: edge.id }))
        .on("pointerleave", Message.LeftItem())
        .children(h.el("title").children(`${edge.label}: ${source.label} ↔ ${target.label}`))
    })

    const nodeMarks = layout.nodes.map((node) => {
      const isHovered = hovered?.kind === "node" && hovered.id === node.id
      const circle = h
        .el("circle")
        .attrs({
          cx: String(node.x),
          cy: String(node.y),
          r: String(isHovered ? node.radius + 2 : node.radius),
          fill: node.color,
          class: "chart-force__node",
          "aria-label": node.meta === undefined ? node.label : `${node.label}: ${node.meta}`,
          // A linked node is focused through its link.
          ...(node.href === undefined ? { tabindex: "0" } : {}),
        })
        .on("pointerenter", Message.HoveredNode({ id: node.id }))
        .on("pointerleave", Message.LeftItem())
        .on("focus", Message.HoveredNode({ id: node.id }))
        .on("blur", Message.LeftItem())
        .children(h.el("title").children(node.meta === undefined ? node.label : `${node.label}: ${node.meta}`))
      return node.href === undefined ? circle : h.el("a").attr("href", node.href).children(circle)
    })

    // Until the graph is measured, the stylesheet shows each label once the drawing is big enough for it.
    const firstPaint = model.measured ? null : firstPaintLabels(layout.nodes, width)
    const hoveredId = hovered?.kind === "node" ? hovered.id : undefined
    const labels = layout.nodes
      .filter((node) => (firstPaint === null ? chosen.has(node.id) || node.id === hoveredId : firstPaint.has(node.id)))
      .map((node) => {
        const first = firstPaint?.get(node.id)
        // A label keeps the side it was chosen on, where its overlap was checked.
        const placement =
          first?.placement ?? labelPlacement(node, labelScale, width, chosen.get(node.id)?.placement.side)
        return h
          .el("text")
          .attrs({
            x: String(placement.x),
            y: String(node.y),
            "dominant-baseline": "central",
            "text-anchor": placement.side === "left" ? "end" : undefined,
            class:
              hovered?.kind === "node" && hovered.id === node.id
                ? "chart-force__label is-hovered"
                : "chart-force__label",
            "aria-hidden": "true",
            style: first === undefined ? undefined : `--min-scale:${first.minScale}`,
          })
          .children(node.label)
      })

    const hoveredText = (): { title: string; detail: string } | undefined => {
      if (hovered === undefined) return undefined
      if (hovered.kind === "node") {
        const node = byId.get(hovered.id)
        return node === undefined ? undefined : { title: node.label, detail: node.meta ?? node.id }
      }
      const edge = layout.edges.find((candidate) => candidate.id === hovered.id)
      return edge === undefined
        ? undefined
        : { title: edge.label, detail: edge.meta ?? `${edge.source} ↔ ${edge.target}` }
    }
    const shown = hoveredText()
    const drawn =
      layout.hiddenEdges > 0
        ? ` · strongest ${plural(layout.edges.length, "link")} drawn of ${(layout.edges.length + layout.hiddenEdges).toLocaleString()}`
        : ""
    const summary =
      shown?.title ?? `${plural(props.nodes.length, "node")} · ${plural(props.edges.length, "link")}${drawn}`
    const detail =
      shown?.detail ?? props.footerNote ?? "Drag to pan, use the controls to zoom, select nodes to open linked records."

    const centerX = width / 2
    const centerY = graphHeight / 2
    const transform = `translate(${centerX + model.panX}, ${centerY + model.panY}) scale(${model.scale}) translate(${-centerX}, ${-centerY})`

    return h.figure
      .class("chart-force")
      .attr("data-chart", "force")
      .children(
        h.div
          .class("chart-force__canvas")
          // The stylesheet divides the canvas's size by these to draw labels at their real size before any script runs.
          .attr("style", `height:${graphHeight}px;--layout-w:${width}px;--layout-h:${graphHeight}px`)
          .onMount(DrawnScale({ width, height: graphHeight }))
          .children(
            h.svg
              .attrs({
                viewBox: `0 0 ${width} ${graphHeight}`,
                preserveAspectRatio: "xMidYMid meet",
                role: "group",
                "aria-label": accessibleName(title, props.description),
                "data-dragging": Option.isSome(model.dragFrom) ? "true" : "false",
              })
              .on("pointerdown", ({ x, y }) => Message.PressedCanvas({ x, y }))
              .on("pointermove", ({ x, y }) =>
                Option.isSome(model.dragFrom) ? Message.MovedPointer({ x, y }) : undefined,
              )
              .on("pointerup", Message.ReleasedCanvas())
              .on("pointerleave", Message.ReleasedCanvas())
              .children(
                h.el("title").children(title),
                props.description === undefined || props.description === ""
                  ? null
                  : h.el("desc").children(props.description),
                h
                  .el("g")
                  .attrs({
                    transform,
                    // The labels' CSS divides their 12px by the drawing's scale times the zoom, so they keep
                    // that size on screen. --label-scale is the measured scale, for browsers without the CSS one.
                    style: `--label-scale:${Math.round(labelScale * 10000) / 10000};--zoom:${model.scale}`,
                  })
                  .children(...edgeMarks, ...nodeMarks, ...labels),
              ),
            h.div
              .class("chart-force__controls")
              .children(
                h.button
                  .class("chart-force__control")
                  .attrs({ type: "button", "aria-label": "Zoom in" })
                  .on("click", Message.ClickedZoomIn())
                  .children("+"),
                h.button
                  .class("chart-force__control")
                  .attrs({ type: "button", "aria-label": "Zoom out" })
                  .on("click", Message.ClickedZoomOut())
                  .children("−"),
                h.button
                  .class("chart-force__control")
                  .attrs({ type: "button", "aria-label": "Reset the view" })
                  .on("click", Message.ClickedResetView())
                  .children("⟲"),
              ),
          ),
        h.div
          .class("chart-force__footer")
          .children(
            h.div
              .class("chart-force__text")
              .children(
                h.div.class("chart-force__summary").attr("aria-live", "polite").children(summary),
                h.div.class("chart-force__detail").children(detail),
              ),
            h.div.class("chart-force__hint").children("Force-directed"),
          ),
        h.div
          .class("chart-data-table")
          .children(
            h.table
              .attr("data-chart-table", "true")
              .children(
                h.caption.children(title),
                h.thead.children(
                  h.tr.children(
                    h.th.attr("scope", "col").children("From"),
                    h.th.attr("scope", "col").children("To"),
                    h.th.attr("scope", "col").children("Link"),
                  ),
                ),
                h.tbody.children(
                  ...layout.edges.map((edge) =>
                    h.tr.children(
                      h.th.attr("scope", "row").children(byId.get(edge.source)!.label),
                      h.td.children(byId.get(edge.target)!.label),
                      h.td.children(edge.label),
                    ),
                  ),
                ),
              ),
          ),
      )
  },
})
