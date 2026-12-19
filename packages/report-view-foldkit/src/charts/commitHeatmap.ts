/**
 * Commit heatmap: a contributor's commits per day over the last year, a column
 * per week and a row per weekday.
 *
 * Laid out as a CSS grid, so its labels are set at their real size and it needs
 * no JavaScript. Cells are at most 14px and at least 10px: a card too narrow
 * for 53 columns scrolls sideways rather than shrinking them. Each day has a
 * tooltip on hover and on tap; the 371 days stay out of the tab order, and the
 * table beside the grid lists every active day. Shades come from the
 * sequential ramp, by each day's share of the busiest.
 *
 * The weeks, month labels and counts come from report-data's
 * `buildContributorHeatmap`.
 */

import { buildContributorHeatmap } from "@planetnik/report-data/lib/contributorHeatmap"
import { Schema } from "effect"
import { Html } from "effect/ui/html"

import { chartColors, sequentialScale } from "../scaffold/palette.js"
import { edgeOf } from "../scaffold/plot.js"
import { accessibleName } from "../scaffold/render.js"

const VISIBLE_WEEKDAYS = new Set([0, 2, 4])
/** Rows above this hang their tooltip below the cell, so it stays inside the grid. */
const UPPER_ROWS = 3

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

/** A day's shade: the bar background when empty, else a step of the ramp by its share of the busiest day. */
export const cellColor = (commits: number, maxCommits: number): string => {
  if (commits <= 0 || maxCommits <= 0) return chartColors.barBg
  const step = Math.min(sequentialScale.length, Math.max(1, Math.ceil((commits / maxCommits) * sequentialScale.length)))
  return sequentialScale[step - 1]!
}

/** The legend's swatches, from an empty day through every step. */
export const legendColors = (maxCommits: number): ReadonlyArray<string> =>
  maxCommits <= 0 ? [chartColors.barBg] : [chartColors.barBg, ...sequentialScale]

const dayText = (date: string, commits: number): string =>
  `${date}: ${commits.toLocaleString("en")} ${commits === 1 ? "commit" : "commits"}`

export const CommitHeatmap = Html.component({
  name: "CommitHeatmap",
  props: Props,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const props = h.props
    const { data, description } = props
    const title = props.title ?? "Commit activity"

    // Nothing to draw without data.
    if (data.length === 0) return h.figure.attrs({ "data-chart": "heatmap", hidden: "" })

    const heatmap = buildContributorHeatmap(
      data.map((day) => ({ ...day })),
      { ...(props.endDate === undefined ? {} : { endDate: props.endDate }), weeks: props.weeks ?? 53 },
    )
    const columns = heatmap.weeks.length
    const rows = heatmap.weekdayLabels.length

    const weekdayLabels = heatmap.weekdayLabels.map((label, index) =>
      h.span
        .class("chart-heatmap__weekday")
        .attrs({ style: `grid-row:${index + 1}`, "aria-hidden": "true" })
        .children(VISIBLE_WEEKDAYS.has(index) ? label : ""),
    )

    const cells = heatmap.weeks.flatMap((week, weekIndex) =>
      week.bins.map((bin) => {
        const text = dayText(bin.date, bin.commits)
        return h.span
          .class("chart-cell")
          .attrs({
            style: `grid-column:${weekIndex + 2};grid-row:${bin.dayIndex + 1};--cell-color:${cellColor(
              bin.commits,
              heatmap.maxCommits,
            )}`,
            tabindex: "-1",
            role: "img",
            "aria-label": text,
            "data-edge": edgeOf(columns <= 1 ? 0.5 : weekIndex / (columns - 1)),
            "data-below": bin.dayIndex < UPPER_ROWS ? "true" : undefined,
            "data-testid": `heatmap-cell-${bin.date}`,
          })
          .children(h.span.class("chart-tip").attr("aria-hidden", "true").children(text))
      }),
    )

    const monthLabels = heatmap.monthLabels.map((label) =>
      h.span
        .class("chart-heatmap__month")
        .attrs({
          style: `grid-column:${label.weekIndex + 2} / span ${Math.max(1, Math.min(4, columns - label.weekIndex))};grid-row:${rows + 1}`,
          "aria-hidden": "true",
        })
        .children(label.label),
    )

    const activeDays = heatmap.weeks.flatMap((week) => week.bins).filter((bin) => bin.commits > 0)

    return h.figure.attr("data-chart", "heatmap").children(
      h.div.class("chart-heatmap__scroll").children(
        h.div
          .class("chart-heatmap__grid")
          .attrs({
            style: `--weeks:${columns};--days:${rows}`,
            role: "group",
            "aria-label": accessibleName(title, description),
          })
          .children(...weekdayLabels, ...cells, ...monthLabels),
      ),
      h.div.class("chart-heatmap__footer").children(
        h.span.children(
          `${heatmap.activeDays.toLocaleString("en")} active days from ${heatmap.startDate} to ${heatmap.endDate}`,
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
      h.div
        .class("chart-data-table")
        .children(
          h.table
            .attr("data-chart-table", "true")
            .children(
              h.caption.children(title),
              h.thead.children(
                h.tr.children(h.th.attr("scope", "col").children("Day"), h.th.attr("scope", "col").children("Commits")),
              ),
              h.tbody.children(
                ...activeDays.map((bin) =>
                  h.tr.children(
                    h.th.attr("scope", "row").children(bin.date),
                    h.td.children(bin.commits.toLocaleString("en")),
                  ),
                ),
              ),
            ),
        ),
    )
  },
})
