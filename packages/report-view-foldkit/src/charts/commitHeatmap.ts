/**
 * Commit heatmap island: a contributor's commits per day over the last year,
 * a column per week and a row per weekday.
 *
 * Replaces the React/visx `CommitHeatmap`, which measured its card and sized
 * its cells to fit. This draws one SVG at the 14px cells the React chart
 * reached at desktop widths and lets the `viewBox` scale it, so there is
 * nothing to measure. The weeks, month labels and counts come from
 * report-data's `buildContributorHeatmap`, the same bucketing the React
 * chart's copy did.
 */

import { buildContributorHeatmap } from "@planetnik/report-data/lib/contributorHeatmap"
import { Option, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { accessibleName } from "../scaffold/render.js"
import { chartColors } from "../scaffold/palette.js"

const DAY_LABEL_WIDTH = 40
const TOP = 4
const RIGHT = 8
const CELL = 14
const GAP = 4
const STEP = CELL + GAP
const MONTH_AXIS_GAP = 8
const MONTH_AXIS_HEIGHT = 16
const CELL_COLORS = ["#dbeafe", "#bfdbfe", "#93c5fd", "#58A6FF", "#2B7FD4", "#1656A8"] as const
const VISIBLE_WEEKDAYS = new Set([0, 2, 4])

export const DayActivity = Schema.Struct({ date: Schema.String, commits: Schema.Number })
export type DayActivity = typeof DayActivity.Type

export const Props = Schema.Struct({
  data: Schema.Array(DayActivity),
  /** The day the year ends on; the latest active day when absent. */
  endDate: Schema.optionalKey(Schema.String),
  weeks: Schema.optionalKey(Schema.Number),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  HoveredDay: { week: Schema.Number, day: Schema.Number },
  LeftChart: {},
})
export type Message = typeof Message.Type

/** The day under the pointer, by week column and weekday row. */
export const Model = Schema.Option(Schema.Struct({ week: Schema.Number, day: Schema.Number }))
export type Model = typeof Model.Type

export const update = (_active: Model, message: Message): Model =>
  Message.match(message, {
    HoveredDay: ({ week, day }) => Option.some({ week, day }),
    LeftChart: () => Option.none(),
  })

/** A day's shade: the bar background when empty, else a blue by its share of the busiest day. */
export const cellColor = (commits: number, maxCommits: number): string => {
  if (commits <= 0 || maxCommits <= 0) return chartColors.barBg
  const level = Math.min(CELL_COLORS.length - 1, Math.ceil((commits / maxCommits) * (CELL_COLORS.length - 1)))
  return CELL_COLORS[level] ?? chartColors.barBg
}

/** The legend's swatches, from an empty day to the darkest blue. */
export const legendColors = (maxCommits: number): ReadonlyArray<string> =>
  maxCommits <= 0 ? [chartColors.barBg] : [chartColors.barBg, ...CELL_COLORS.slice(0, 4), CELL_COLORS[5]]

const dayText = (date: string, commits: number): string =>
  `${date}: ${commits.toLocaleString()} ${commits === 1 ? "commit" : "commits"}`

export const CommitHeatmap = Html.component({
  name: "CommitHeatmap",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => Option.none(),
  update: ($, message) => update($.model, message),
  view: (h, active) => {
    const props = h.props
    const { data, description } = props
    const title = props.title ?? "Commit activity"

    // The React chart drew nothing at all without data.
    if (data.length === 0) return h.figure.attrs({ "data-chart": "heatmap", hidden: "" })

    const heatmap = buildContributorHeatmap(
      data.map((day) => ({ ...day })),
      { ...(props.endDate === undefined ? {} : { endDate: props.endDate }), weeks: props.weeks ?? 53 },
    )
    const columns = heatmap.weeks.length
    const rows = heatmap.weekdayLabels.length
    const gridWidth = CELL * columns + GAP * (columns - 1)
    const gridHeight = CELL * rows + GAP * (rows - 1)
    const width = DAY_LABEL_WIDTH + gridWidth + RIGHT
    const height = TOP + gridHeight + MONTH_AXIS_GAP + MONTH_AXIS_HEIGHT

    const weekdayLabels = heatmap.weekdayLabels.map((label, index) =>
      VISIBLE_WEEKDAYS.has(index)
        ? h
            .el("text")
            .attrs({
              x: String(DAY_LABEL_WIDTH - 6),
              y: String(TOP + index * STEP + CELL / 2 + 3),
              "text-anchor": "end",
              "font-size": "10",
              fill: chartColors.textMuted,
              "aria-hidden": "true",
            })
            .children(label)
        : null,
    )

    const cells = heatmap.weeks.flatMap((week, weekIndex) =>
      week.bins.map((bin) =>
        h
          .el("rect")
          .attrs({
            x: String(DAY_LABEL_WIDTH + weekIndex * STEP),
            y: String(TOP + bin.dayIndex * STEP),
            width: String(CELL),
            height: String(CELL),
            fill: cellColor(bin.commits, heatmap.maxCommits),
            stroke: bin.commits > 0 ? "rgba(255,255,255,0.32)" : chartColors.border,
            "stroke-width": Option.exists(active, (hit) => hit.week === weekIndex && hit.day === bin.dayIndex)
              ? "2"
              : "1",
            "data-testid": `heatmap-cell-${bin.date}`,
          })
          .on("pointerenter", Message.HoveredDay({ week: weekIndex, day: bin.dayIndex }))
          .on("pointerleave", Message.LeftChart())
          // A native tooltip, so a day still identifies itself when the chart
          // ships without a runtime.
          .children(h.el("title").children(dayText(bin.date, bin.commits))),
      ),
    )

    const monthLabels = heatmap.monthLabels.map((label) =>
      h
        .el("text")
        .attrs({
          x: String(DAY_LABEL_WIDTH + Math.min(label.weekIndex * STEP, Math.max(gridWidth - 24, 0))),
          y: String(TOP + gridHeight + MONTH_AXIS_GAP + 10),
          "font-size": "10",
          fill: chartColors.textMuted,
          "aria-hidden": "true",
        })
        .children(label.label),
    )

    const readout = Option.match(
      Option.flatMap(active, (hit) =>
        Option.fromUndefinedOr(heatmap.weeks[hit.week]?.bins.find((bin) => bin.dayIndex === hit.day)),
      ),
      {
        onNone: () => null,
        onSome: (bin) =>
          h.p
            .class("chart-readout")
            .attrs({ "aria-live": "polite", "data-testid": "chart-readout" })
            .children(dayText(bin.date, bin.commits)),
      },
    )

    const activeDays = heatmap.weeks.flatMap((week) => week.bins).filter((bin) => bin.commits > 0)

    return h.figure.attr("data-chart", "heatmap").children(
      h
        .el("svg")
        .attrs({
          viewBox: `0 0 ${width} ${height}`,
          // Shrinks with a narrow card; never grows past its 14px cells.
          style: `width:100%;max-width:${width}px;height:auto`,
          preserveAspectRatio: "xMinYMin meet",
          role: "img",
          "aria-label": accessibleName(title, description),
        })
        .children(
          h.el("title").children(title),
          description === undefined || description === "" ? null : h.el("desc").children(description),
          ...weekdayLabels,
          ...cells,
          ...monthLabels,
        ),
      // As wide as the heatmap, so its key ends under the last week.
      h.div
        .class("chart-heatmap__footer")
        .attr("style", `max-width:${width}px`)
        .children(
          h.span.children(
            `${heatmap.activeDays.toLocaleString()} active days from ${heatmap.startDate} to ${heatmap.endDate}`,
          ),
          h.span
            .class("chart-heatmap__scale")
            .attr("aria-hidden", "true")
            .children(
              h.span.children("Less"),
              ...legendColors(heatmap.maxCommits).map((color) =>
                h.span.class("chart-heatmap__swatch").attr("style", `background:${color}`),
              ),
              h.span.children("More"),
            ),
        ),
      readout,
      h.table
        .class("chart-data-table")
        .attr("data-chart-table", "true")
        .children(
          h.caption.children(title),
          h.thead.children(
            h.tr.children(h.th.attr("scope", "col").children("Day"), h.th.attr("scope", "col").children("Commits")),
          ),
          h.tbody.children(
            ...activeDays.map((bin) =>
              h.tr.children(h.th.attr("scope", "row").children(bin.date), h.td.children(bin.commits.toLocaleString())),
            ),
          ),
        ),
    )
  },
})
