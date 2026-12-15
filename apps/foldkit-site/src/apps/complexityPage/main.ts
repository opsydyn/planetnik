/**
 * The complexity report as one component.
 *
 * The island version at /units/complexity composes the four report components
 * in Astro markup. Here one parent composes them in its view, calling each as a
 * child, so the server renders the whole report and the browser hydrates that
 * exact DOM, adopting each child's Model. Both pages run the same components,
 * with the same props, so neither can drift from the other.
 *
 * The parent holds no state: each child owns its own Model, and the grid runs
 * its own row fetch, so nothing is forwarded through the page.
 */

import * as Distribution from "@planetnik/report-view-foldkit/charts/distribution"
import * as Donut from "@planetnik/report-view-foldkit/charts/donut"
import * as Scatter from "@planetnik/report-view-foldkit/charts/scatter"
import * as DataGrid from "@planetnik/report-view-foldkit/tables/dataGrid"
import { GridColumnConfig, GridRow } from "@planetnik/report-view-foldkit/tables/grid"
import { Schema } from "effect"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"

/**
 * The public, JSON-serialisable handoff from server to browser. Astro prepares
 * it in frontmatter, exactly as it prepares the islands' props.
 */
export const Flags = Schema.Struct({
  projectName: Schema.String,
  unitCount: Schema.Number,
  risk: Schema.Array(Donut.Item),
  distribution: Schema.Array(Distribution.Item),
  scatter: Schema.Array(Scatter.Point),
  /** One page of rows; the rest are fetched from `gridRowsUrl`. */
  gridRows: Schema.Array(GridRow),
  gridTotalRows: Schema.Number,
  gridRowsUrl: Schema.String,
  gridColumns: Schema.Array(GridColumnConfig),
  riskHelp: Schema.String,
  distributionHelp: Schema.String,
  scatterHelp: Schema.String,
})
export type Flags = typeof Flags.Type

const section = (h: Html.H<never>, heading: string, content: View.Input<never>) =>
  h.section.class("section").children(h.h3.children(heading), content)

export const ComplexityPage = Html.component({
  name: "ComplexityPage",
  props: Schema.Struct({ flags: Flags }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const { flags } = h.props
    return h.div.class("complexity-report").children(
      h.h2.children("Conditional Complexity"),
      h.p.class("subtitle").children(`${flags.unitCount.toLocaleString()} units analyzed`),
      section(
        h,
        "Complexity Risk",
        Donut.Donut(h, {
          key: "complexity-risk",
          props: {
            title: "Complexity risk",
            valueLabel: "units",
            data: flags.risk,
            description: flags.riskHelp,
          },
        }),
      ),
      section(
        h,
        "McCabe Complexity Distribution",
        Distribution.Distribution(h, {
          key: "complexity-distribution",
          props: {
            title: "McCabe complexity distribution",
            data: flags.distribution,
            description: flags.distributionHelp,
          },
        }),
      ),
      section(
        h,
        "LOC vs McCabe Complexity",
        Scatter.Scatter(h, {
          key: "complexity-scatter",
          props: {
            title: "Lines of code against McCabe complexity",
            xLabel: "Lines of Code",
            yLabel: "McCabe Index",
            thresholdX: 50,
            thresholdY: 10,
            data: flags.scatter,
            description: flags.scatterHelp,
          },
        }),
      ),
      section(
        h,
        "Most Complex Units",
        DataGrid.DataGrid(h, {
          key: "complexity-grid",
          props: {
            title: "Complexity Table",
            description:
              "Search and paginate the full complexity dataset while the charts stay focused on the highest-signal views.",
            searchPlaceholder: "Search unit or file path",
            rows: flags.gridRows,
            totalRows: flags.gridTotalRows,
            rowsUrl: flags.gridRowsUrl,
            columns: flags.gridColumns,
          },
        }),
      ),
    )
  },
})
