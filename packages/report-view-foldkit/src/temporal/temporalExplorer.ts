/**
 * The temporal-files explorer: file pairs that change together, by period,
 * with a search, a summary, a force graph, the strongest pairs and hotspot
 * files, and a table of every visible pair.
 *
 * Replaces the React `TemporalDependenciesExplorer`. Its period tabs and
 * search work the same way; the rows come from `dataUrl` once the page has
 * loaded rather than from the page itself (see `temporalData.ts`), and the
 * search waits for a pause in typing, as the React explorer deferred it.
 */

import { Duration, Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { FetchHttpClient, HttpClient } from "effect/http"
import { Html } from "effect/ui/html"

import { HorizontalBar } from "../charts/horizontalBar.js"
import { ForceGraph } from "../graphs/forceGraph.js"
import { DataGrid } from "../tables/dataGrid.js"
import type { GridColumnConfig } from "../tables/grid.js"
import {
  ALL_PERIODS_KEY,
  decodeTemporalPayload,
  deriveTemporalView,
  shortPath,
  TemporalPayload,
  type TemporalSection,
  type TemporalView,
} from "./temporalData.js"

const SEARCH_DELAY = Duration.millis(200)
export const LOAD_FAILED = "The file pairs could not be loaded."

export const PeriodSummary = Schema.Struct({
  periodKey: Schema.String,
  periodLabel: Schema.String,
  periodDays: Schema.Number,
  count: Schema.Number,
})
export type PeriodSummary = typeof PeriodSummary.Type

export const Props = Schema.Struct({
  /** The compact rows, from `encodeTemporalPayload`. */
  dataUrl: Schema.String,
  /** Each period and its row count, so the tabs show before the rows load. */
  periods: Schema.Array(PeriodSummary),
  forceGraphHelp: Schema.optionalKey(Schema.String),
  strongestPairsHelp: Schema.optionalKey(Schema.String),
  hotspotFilesHelp: Schema.optionalKey(Schema.String),
  /** The width of a half-page chart panel. */
  panelWidth: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

// The rows and what is derived from them are too many to validate on every
// update; the component trusts its own values, which compare by reference.
const Sections = Schema.declare((u: unknown): u is ReadonlyArray<TemporalSection> => Array.isArray(u))
const View = Schema.declare(
  (u: unknown): u is TemporalView => typeof u === "object" && u !== null && "rows" in u && "graph" in u,
)

export const Message = UiSchema.TaggedEnum({
  LoadedRows: { sections: Sections },
  FailedToLoad: { message: Schema.String },
  RetriedLoad: {},
  SelectedPeriod: { periodKey: Schema.String },
  TypedQuery: { value: Schema.String },
  SettledQuery: { value: Schema.String },
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({
  selectedPeriod: Schema.String,
  /** What is in the search box. */
  query: Schema.String,
  /** The search the view shows, once typing pauses. */
  appliedQuery: Schema.String,
  loadError: Schema.NullOr(Schema.String),
  sections: Schema.NullOr(Sections),
  view: Schema.NullOr(View),
})
export type Model = typeof Model.Type

export const LoadTemporalRows = Command.make("LoadTemporalRows", { args: { url: Schema.String } }, ({ url }) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const response = yield* client.get(url)
    const payload = yield* Schema.decodeUnknownEffect(TemporalPayload)(yield* response.json)
    return Message.LoadedRows({ sections: decodeTemporalPayload(payload) })
  }).pipe(
    Effect.catch(() => Effect.succeed(Message.FailedToLoad({ message: LOAD_FAILED }))),
    Effect.catchDefect(() => Effect.succeed(Message.FailedToLoad({ message: LOAD_FAILED }))),
    Effect.provide(FetchHttpClient.layer),
  ),
)

/** Settles the search once typing pauses. */
export const SettleQuery = Command.make("SettleQuery", { args: { value: Schema.String } }, ({ value }) =>
  Effect.sleep(SEARCH_DELAY).pipe(Effect.as(Message.SettledQuery({ value }))),
)

const withView = (model: Model): Model =>
  model.sections === null
    ? model
    : { ...model, view: deriveTemporalView(model.sections, model.selectedPeriod, model.appliedQuery) }

const COLUMNS: ReadonlyArray<GridColumnConfig> = [
  { field: "periodLabel", headerName: "Period", minWidth: 160 },
  { field: "file1", headerName: "File 1", type: "path", minWidth: 280 },
  { field: "file2", headerName: "File 2", type: "path", minWidth: 280 },
  { field: "sameCommits", headerName: "Shared", type: "number", minWidth: 120, sort: "desc" },
  { field: "overlap", headerName: "Overlap", type: "percent", minWidth: 120 },
  { field: "commitsFile1", headerName: "Commits 1", type: "number", minWidth: 130 },
  { field: "commitsFile2", headerName: "Commits 2", type: "number", minWidth: 130 },
  { field: "latestCommit", headerName: "Latest", type: "date", minWidth: 140 },
]

export const TemporalExplorer = Html.component({
  name: "TemporalExplorer",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) =>
    $.set({
      selectedPeriod: ALL_PERIODS_KEY,
      query: "",
      appliedQuery: "",
      loadError: null,
      sections: null,
      view: null,
    }).run(LoadTemporalRows.make({ url: $.props.dataUrl })),
  update: ($, message) =>
    Message.match(message, {
      LoadedRows: ({ sections }) => withView({ ...$.model, sections, loadError: null }),
      FailedToLoad: ({ message: error }) => ({ ...$.model, loadError: error }),
      RetriedLoad: () => $.set({ ...$.model, loadError: null }).run(LoadTemporalRows.make({ url: $.props.dataUrl })),
      SelectedPeriod: ({ periodKey }) => withView({ ...$.model, selectedPeriod: periodKey }),
      TypedQuery: ({ value }) => $.set({ ...$.model, query: value }).run(SettleQuery.make({ value })),
      // Only the latest search counts; one typed before it has been overtaken.
      SettledQuery: ({ value }) =>
        value === $.model.query && value !== $.model.appliedQuery
          ? withView({ ...$.model, appliedQuery: value })
          : $.model,
    }),
  view: (h, model) => {
    const props = h.props
    const allCount = props.periods.reduce((sum, period) => sum + period.count, 0)
    const tabs = [{ periodKey: ALL_PERIODS_KEY, periodLabel: "All Periods", count: allCount }, ...props.periods]
    const view = model.view

    const toolbar = h.div.class("temporal-toolbar").children(
      h.div
        .class("temporal-periods")
        .attrs({ role: "tablist", "aria-label": "Temporal dependency periods" })
        .children(
          ...tabs.map((tab) => {
            const active = tab.periodKey === model.selectedPeriod
            return h.button
              .class(active ? "temporal-period-pill is-active" : "temporal-period-pill")
              .attrs({ type: "button", role: "tab", "aria-selected": active ? "true" : "false" })
              .on("click", Message.SelectedPeriod({ periodKey: tab.periodKey }))
              .children(h.span.children(tab.periodLabel), h.strong.children(String(tab.count)))
          }),
        ),
      h.div.class("temporal-search").children(
        h.label.attr("for", "temporal-search-input").children("Search file pairs"),
        h.input
          .attrs({
            id: "temporal-search-input",
            type: "search",
            placeholder: "Filter by file path, period, date, or count",
          })
          .value(model.query)
          .on("input", ({ value }) => Message.TypedQuery({ value })),
        h.p.children(
          "Search matches the full file paths, period labels, dates, and commit counts in the visible dataset.",
        ),
      ),
    )

    if (view === null) {
      return h.div
        .class("temporal-explorer")
        .children(
          toolbar,
          model.loadError === null
            ? h.p.class("temporal-loading").attr("role", "status").children("Loading file pairs…")
            : h.div
                .class("temporal-loading")
                .attr("role", "alert")
                .children(
                  h.span.children(model.loadError),
                  h.button.attr("type", "button").on("click", Message.RetriedLoad()).children("Try again"),
                ),
        )
    }

    const count = view.rows.length
    const strongest = view.strongest
    const card = (label: string, value: string, note: string) =>
      h.article
        .class("temporal-summary-card")
        .children(h.span.children(label), h.strong.children(value), h.small.children(note))
    const panelWidth = props.panelWidth === undefined ? {} : { width: props.panelWidth }

    return h.div.class("temporal-explorer").children(
      toolbar,
      h.div
        .class("temporal-summary-grid")
        .children(
          card(
            "Visible Pairs",
            count.toLocaleString(),
            `out of ${view.totalRows.toLocaleString()} in ${view.periodLabel}`,
          ),
          card("Unique Files", view.uniqueFiles.toLocaleString(), "files participating in the filtered pairs"),
          card(
            "Strongest Pair",
            strongest === undefined ? "0" : strongest.sameCommits.toLocaleString(),
            strongest === undefined
              ? "No matching pairs"
              : `${shortPath(strongest.file1)} ↔ ${shortPath(strongest.file2)}`,
          ),
          card(
            "Latest Commit",
            view.latestCommit,
            `average shared commits ${view.averageSharedCommits.toLocaleString()}`,
          ),
        ),
      h.section.class("temporal-force-section").children(
        h.div
          .class("temporal-force-header")
          .children(
            h.h3.children("Force-Directed File Couplings"),
            h.p.children(
              "Dense clusters show files that travel together through the current filtered dataset. The graph updates with the same period and search controls as the table.",
            ),
          ),
        ForceGraph(h, {
          props: {
            nodes: view.graph.nodes,
            edges: view.graph.edges,
            height: 520,
            title: "Force-directed file couplings",
            emptyMessage: "Not enough matching file couplings to render a force graph for the current filter.",
            footerNote: `Showing ${count.toLocaleString()} filtered pair${count === 1 ? "" : "s"} in ${view.periodLabel}.`,
            ...(props.forceGraphHelp === undefined ? {} : { description: props.forceGraphHelp }),
          },
        }),
      ),
      h.div.class("temporal-chart-grid").children(
        h.section.class("temporal-chart-panel").children(
          h.h3.children("Strongest Couplings"),
          h.p.children("The highest shared-commit pairs in the current view."),
          view.pairChart.length > 0
            ? HorizontalBar(h, {
                props: {
                  title: "Strongest couplings",
                  rows: view.pairChart,
                  valueLabel: "shared commits",
                  maxItems: 12,
                  ...panelWidth,
                  ...(props.strongestPairsHelp === undefined ? {} : { description: props.strongestPairsHelp }),
                },
              })
            : h.div.class("temporal-chart-empty").children("No pairs match the current search."),
        ),
        h.section.class("temporal-chart-panel").children(
          h.h3.children("Hotspot Files"),
          h.p.children("Files that appear most often across the current coupling set."),
          view.hotspotChart.length > 0
            ? HorizontalBar(h, {
                props: {
                  title: "Hotspot files",
                  rows: view.hotspotChart,
                  valueLabel: "shared commits",
                  maxItems: 12,
                  barColor: "#8b5cf6",
                  ...panelWidth,
                  ...(props.hotspotFilesHelp === undefined ? {} : { description: props.hotspotFilesHelp }),
                },
              })
            : h.div.class("temporal-chart-empty").children("No files match the current search."),
        ),
      ),
      h.section.class("temporal-table-section").children(
        DataGrid(h, {
          props: {
            title: "Searchable Pair Table",
            description:
              "Every filtered row remains available on this page. Use search plus period filters to narrow it down.",
            searchEnabled: false,
            emptyMessage: "No temporal dependency rows match the current search.",
            paginationPageSize: 25,
            columns: COLUMNS,
            rows: view.gridRows,
          },
        }),
      ),
    )
  },
})
