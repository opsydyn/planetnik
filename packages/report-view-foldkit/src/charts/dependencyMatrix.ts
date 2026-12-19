/**
 * Dependency matrix island: a row per depending component, a column per
 * component depended on, each cell shaded by the number of dependencies.
 *
 * Replaces the React/visx `DependencyMatrix`. Like it, the matrix keeps its
 * 36px cells and scrolls sideways when it is wider than its card, rather than
 * shrinking cells until they are unreadable.
 */

import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { accessibleName } from "../scaffold/render.js"
import { chartColors } from "../scaffold/palette.js"

const LABEL_AREA = 120
const CELL = 36
const LABEL_SIZE = 11
const NAME_LENGTH = 14

export const DependencyLink = Schema.Struct({ from: Schema.String, to: Schema.String, count: Schema.Number })
export type DependencyLink = typeof DependencyLink.Type

export const Props = Schema.Struct({
  data: Schema.Array(DependencyLink),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredCell: { row: Schema.Number, column: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The cell under the pointer, if any. */
export const Model = Schema.Option(Schema.Struct({ row: Schema.Number, column: Schema.Number }))
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredCell: ({ row, column }) => Option.some({ row, column }),
    LeftChart: () => Option.none(),
  })

export const truncate = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

type Rgb = readonly [number, number, number]
const PALE: Rgb = [0xf1, 0xf5, 0xf9]
const BLUE: Rgb = [0x58, 0xa6, 0xff]
const DARK: Rgb = [0x16, 0x56, 0xa8]

const mix = (from: Rgb, to: Rgb, t: number): string => {
  const channel = (index: 0 | 1 | 2) => Math.round(from[index] + (to[index] - from[index]) * t)
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`
}

/**
 * A count's shade, by the React chart's visx scale: pale at none, blue at a
 * third of the most, dark blue at the most, interpolated in RGB as d3 does.
 */
export const cellColor = (count: number, maxCount: number): string => {
  const knee = maxCount * 0.33
  if (count <= knee) return mix(PALE, BLUE, knee === 0 ? 1 : Math.max(0, count) / knee)
  return mix(BLUE, DARK, maxCount === knee ? 1 : Math.min(1, (count - knee) / (maxCount - knee)))
}

const linkText = (from: string, to: string, count: number): string =>
  `${from} → ${to}: ${count.toLocaleString()} ${count === 1 ? "dependency" : "dependencies"}`

export const DependencyMatrix = Html.component({
  name: "DependencyMatrix",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const props = h.props
    const { data, description } = props
    const title = props.title ?? "Dependency matrix"
    const names = [...new Set(data.flatMap((link) => [link.from, link.to]))].toSorted()

    // The React chart drew nothing at all without data.
    if (names.length === 0) return h.figure.attrs({ "data-chart": "matrix", hidden: "" })

    const index = new Map(names.map((name, position) => [name, position]))
    const counts = names.map(() => names.map(() => 0))
    for (const link of data) {
      const row = index.get(link.from)
      const column = index.get(link.to)
      if (row !== undefined && column !== undefined) counts[row]![column] = link.count
    }
    const maxCount = Math.max(...data.map((link) => link.count), 1)
    const size = LABEL_AREA + names.length * CELL

    const columnLabels = names.map((name, column) => {
      const x = column * CELL + CELL / 2
      return h
        .el("text")
        .attrs({
          x: String(x),
          y: "-8",
          "font-size": String(LABEL_SIZE),
          fill: chartColors.textMuted,
          transform: `rotate(-45, ${x}, -8)`,
          "aria-hidden": "true",
        })
        .children(truncate(name, NAME_LENGTH))
    })

    const rows = names.map((rowName, row) =>
      h
        .el("g")
        .attr("transform", `translate(0, ${row * CELL})`)
        .children(
          h
            .el("text")
            .attrs({
              x: "-8",
              y: String(CELL / 2),
              "text-anchor": "end",
              "dominant-baseline": "central",
              "font-size": String(LABEL_SIZE),
              fill: chartColors.textMuted,
              "aria-hidden": "true",
            })
            .children(truncate(rowName, NAME_LENGTH)),
          ...names.map((columnName, column) => {
            const count = counts[row]?.[column] ?? 0
            const highlighted = Option.exists(active, (hit) => hit.row === row && hit.column === column)
            const cell = h.el("rect").attrs({
              x: String(column * CELL + 1),
              y: "1",
              width: String(CELL - 2),
              height: String(CELL - 2),
              fill: count > 0 ? cellColor(count, maxCount) : chartColors.barBg,
              stroke: highlighted ? chartColors.text : chartColors.card,
              "stroke-width": highlighted ? "2" : "1",
              "data-testid": `matrix-cell-${row}-${column}`,
            })
            // Only a cell with dependencies says so, as the React tooltip did.
            return count > 0
              ? cell
                  .on("pointerenter", Message.HoveredCell({ row, column }))
                  .on("pointerleave", Message.LeftChart())
                  .children(h.el("title").children(linkText(rowName, columnName, count)))
              : cell
          }),
        ),
    )

    const readout = Option.match(
      Option.flatMap(active, (hit) => {
        const count = counts[hit.row]?.[hit.column] ?? 0
        const from = names[hit.row]
        const to = names[hit.column]
        return from === undefined || to === undefined || count === 0
          ? Option.none()
          : Option.some(linkText(from, to, count))
      }),
      {
        onNone: () => null,
        onSome: (text) =>
          h.p.class("chart-readout").attrs({ "aria-live": "polite", "data-testid": "chart-readout" }).children(text),
      },
    )

    const links = data.filter((link) => link.count > 0)

    return h.figure.attr("data-chart", "matrix").children(
      h.div.class("chart-matrix__scroller").children(
        h
          .el("svg")
          .attrs({
            width: String(size),
            height: String(size),
            viewBox: `0 0 ${size} ${size}`,
            role: "img",
            "aria-label": accessibleName(title, description),
          })
          .children(
            h.el("title").children(title),
            description === undefined || description === "" ? null : h.el("desc").children(description),
            h
              .el("g")
              .attr("transform", `translate(${LABEL_AREA}, ${LABEL_AREA})`)
              .children(...columnLabels, ...rows),
          ),
      ),
      readout,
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
                  h.th.attr("scope", "col").children("Dependencies"),
                ),
              ),
              h.tbody.children(
                ...links.map((link) =>
                  h.tr.children(
                    h.th.attr("scope", "row").children(link.from),
                    h.td.children(link.to),
                    h.td.children(link.count.toLocaleString()),
                  ),
                ),
              ),
            ),
        ),
    )
  },
})
