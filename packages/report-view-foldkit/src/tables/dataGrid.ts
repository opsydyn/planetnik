/**
 * Report data grid island.
 *
 * Replaces the React `ReportDataGrid` + `ReportDataGridInner` pair, which was
 * the one component in `apps/site` with no chart equivalent: search, column
 * filters, sortable headers, pagination and page sizing over a report dataset.
 *
 * All derivation lives in `./grid.js` and is tested there. This module is the
 * view and the state transitions, and it emits the same `report-grid-*` class
 * names as the React version so the stylesheet ports unchanged.
 */

import { Effect, Option, Schema } from "effect"
import { FetchHttpClient, HttpClient } from "effect/http"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import {
  cellClass,
  decodeGridRows,
  deriveGrid,
  formatCell,
  GridColumnConfig,
  GridColumnFilter,
  GridRow,
  GridRowsPayload,
  GridSort,
  filterRows,
  firstSortDesc,
  initialSort,
  toggleSort,
  partialPage,
  statusTone,
} from "./grid.js"

export const Props = Schema.Struct({
  /** The rows to show at once. One page of them when `rowsUrl` is given. */
  rows: Schema.Array(GridRow),
  columns: Schema.Array(GridColumnConfig),
  /**
   * Where the rest of the rows live, when `rows` is only the first page.
   *
   * The complexity report's 7,729 rows were 93% of the compressed page while
   * they travelled inline, to display 25 of them. Pointing at them instead
   * takes the page off the critical path; the grid fetches them once, right
   * after it boots, and opens its controls when they land.
   */
  rowsUrl: Schema.optionalKey(Schema.String),
  /** Rows in the complete dataset. Defaults to the rows given. */
  totalRows: Schema.optionalKey(Schema.Number),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  searchPlaceholder: Schema.optionalKey(Schema.String),
  searchHint: Schema.optionalKey(Schema.String),
  emptyMessage: Schema.optionalKey(Schema.String),
  paginationPageSize: Schema.optionalKey(Schema.Number),
  searchEnabled: Schema.optionalKey(Schema.Boolean),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  TypedQuery: { value: Schema.String },
  ToggledFilters: {},
  FilteredColumn: { field: Schema.String, value: Schema.String },
  /** `multi` is a Shift-click, which adds the column to the sort. */
  SortedByColumn: { field: Schema.String, multi: Schema.optional(Schema.Boolean) },
  ChangedPageSize: { size: Schema.String },
  WentToPage: { index: Schema.Number },
  LoadedRows: { rows: Schema.Array(GridRow) },
  FailedToLoadRows: { message: Schema.String },
  RetriedRowLoad: {},
})
export type Message = typeof Message.Type

export const ROWS_LOAD_FAILED = "Could not load the remaining rows."

/**
 * Fetches the rows the page did not inline.
 *
 * A decode failure and a transport failure are the same fact to the grid —
 * the rest of the dataset did not arrive — so both land on one message, and
 * the grid says so rather than silently showing 25 of 7,729 rows as if that
 * were all of them. The body provides its own HTTP client, so the grid needs
 * no service from the page and `astroComponent` takes it as it is.
 */
export const LoadRows = Command.make("LoadRows", { args: { url: Schema.String } }, ({ url }) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const response = yield* client.get(url)
    const payload = yield* Schema.decodeUnknownEffect(GridRowsPayload)(yield* response.json)
    return Message.LoadedRows({ rows: decodeGridRows(payload) })
  }).pipe(
    // Errors and defects both become a fact the Model can act on, so a failed
    // load shows rather than leaving the grid waiting forever. Interruption is
    // deliberately not caught: it is the runtime taking the Command back, and
    // answering it with a Message fights the lifecycle.
    Effect.catch(() => Effect.succeed(Message.FailedToLoadRows({ message: ROWS_LOAD_FAILED }))),
    Effect.catchDefect(() => Effect.succeed(Message.FailedToLoadRows({ message: ROWS_LOAD_FAILED }))),
    Effect.provide(FetchHttpClient.layer),
  ),
)

export const Model = Schema.Struct({
  /**
   * The whole dataset, once fetched. `None` while the grid shows only the
   * rows its props carry, which is always when there is no `rowsUrl`.
   */
  loaded: Schema.Option(Schema.Array(GridRow)),
  loadError: Schema.Option(Schema.String),
  query: Schema.String,
  columnFilters: Schema.Array(GridColumnFilter),
  sort: Schema.Array(GridSort),
  showFilters: Schema.Boolean,
  pageIndex: Schema.Number,
  pageSize: Schema.Number,
})
export type Model = typeof Model.Type

const DEFAULT_PAGE_SIZE = 25

const initialModel = (props: Props): Model => ({
  loaded: Option.none(),
  loadError: Option.none(),
  query: "",
  columnFilters: [],
  sort: initialSort(props.columns),
  showFilters: false,
  pageIndex: 0,
  pageSize: props.paginationPageSize ?? DEFAULT_PAGE_SIZE,
})

/** True until the rows behind `rowsUrl` are in hand. */
const isPending = (props: Props, model: Model): boolean => props.rowsUrl !== undefined && Option.isNone(model.loaded)

const withFilter = (
  filters: ReadonlyArray<GridColumnFilter>,
  field: string,
  value: string,
): ReadonlyArray<GridColumnFilter> => {
  const without = filters.filter((filter) => filter.field !== field)
  return value.trim() === "" ? without : [...without, { field, value }]
}

const columnStyle = (column: GridColumnConfig): string => {
  const width = column.minWidth ?? 140
  return `min-width:${width}px;width:${width}px`
}

const sortIndicator = (sort: ReadonlyArray<GridSort>, field: string): string => {
  const current = sort.find((entry) => entry.field === field)
  return current === undefined ? "↕" : current.desc ? "↓" : "↑"
}

const ariaSort = (sort: ReadonlyArray<GridSort>, field: string): "none" | "ascending" | "descending" => {
  const current = sort.find((entry) => entry.field === field)
  return current === undefined ? "none" : current.desc ? "descending" : "ascending"
}

/**
 * `disabled` as an attribute, so the served HTML has it: the server renders
 * attributes and controlled properties only. Leaving it out when the control
 * is live matters, since `disabled=""` is still a disabled control.
 */
const disabledWhen = (disabled: boolean) => (disabled ? "" : undefined)

/** What a cell shows, as a table cell or as a value behind a card's More details. */
const cellContent = (h: Html.H<Message>, column: GridColumnConfig, row: GridRow) => {
  const text = formatCell(column, row)

  if (column.type === "link") {
    const href = column.hrefField === undefined ? null : row[column.hrefField]
    const body =
      typeof href === "string" && href !== ""
        ? h.a.class("report-grid__link").attr("href", href).children(text)
        : h.span.class("report-grid__link-fallback").children(text)
    const secondary = column.secondaryField === undefined ? null : row[column.secondaryField]
    return h.div
      .class("report-grid__link-wrap")
      .children(
        body,
        secondary == null || secondary === ""
          ? null
          : h.div.class("report-grid__secondary").children(String(secondary)),
      )
  }

  if (column.type === "code") return h.code.class("report-grid__code").children(text)

  if (column.type === "status") {
    return h.span
      .class(`report-grid__status report-grid__status--${statusTone(row[column.field] ?? null)}`)
      .children(text)
  }

  // The title carries the full value, because these columns are the ones the
  // stylesheet truncates.
  if (column.type === "path") return h.span.class("report-grid__path").attr("title", text).children(text)
  if (column.type === "multiline") {
    return h.div.class("report-grid__multiline-value").attr("title", text).children(text)
  }

  return text
}

const cell = (h: Html.H<Message>, column: GridColumnConfig, row: GridRow) => {
  const className =
    column.phone === "details" ? `${cellClass(column)} report-grid__cell--phone-details` : cellClass(column)
  // The column's name goes on each cell, for the stacked card a narrow screen shows.
  return h.td
    .class(className.trim())
    .attrs({ style: columnStyle(column), "data-label": column.headerName })
    .children(cellContent(h, column, row))
}

/**
 * A phone's card keeps its main columns and puts the rest behind More details.
 * The cell is hidden on a wider screen, where those columns have their own cells.
 */
const phoneMore = (h: Html.H<Message>, columns: ReadonlyArray<GridColumnConfig>, row: GridRow) => {
  const detailed = columns.filter((column) => column.phone === "details")
  if (detailed.length === 0) return null
  return h.td
    .class("report-grid-table__phone-more")
    .children(
      h.details.children(
        h.summary.children("More details"),
        h.dl.children(
          ...detailed.map((column) =>
            h.div.children(h.dt.children(column.headerName), h.dd.children(cellContent(h, column, row))),
          ),
        ),
      ),
    )
}

/**
 * What the columns' terms mean, under the title and closed until asked for.
 * A tip in a header would be clipped by the table's scroll box, and a phone's
 * card layout hides the headers, so the definitions sit outside the table.
 */
const columnTerms = (h: Html.H<Message>, columns: ReadonlyArray<GridColumnConfig>) => {
  const described = columns.filter((column) => column.description !== undefined)
  if (described.length === 0) return null
  return h.details
    .class("report-grid-panel__terms")
    .children(
      h.summary.children("What the columns mean"),
      h.dl.children(
        ...described.map((column) =>
          h.div.children(h.dt.children(column.headerName), h.dd.children(column.description!)),
        ),
      ),
    )
}

const toolbar = (h: Html.H<Message>, props: Props, model: Model, filteredCount: number, busy: boolean) => {
  const title = props.title ?? ""
  const description = props.description ?? ""
  const searchEnabled = props.searchEnabled ?? true
  if (title === "" && description === "" && !searchEnabled) return null

  return h.div.class("report-grid-panel__toolbar").children(
    h.div
      .class("report-grid-panel__copy")
      .children(title === "" ? null : h.h3.children(title), description === "" ? null : h.p.children(description)),
    h.div.class("report-grid-panel__controls").children(
      searchEnabled
        ? h.label
            .class("report-grid-panel__search")
            .attr("for", "report-grid-search")
            .children(
              h.span.children("Search rows"),
              h.input
                .attrs({
                  id: "report-grid-search",
                  type: "search",
                  placeholder: props.searchPlaceholder ?? "Search rows",
                  disabled: disabledWhen(busy),
                })
                .value(model.query)
                .on("input", ({ value }) => Message.TypedQuery({ value })),
            )
        : null,
      h.button
        .class("report-grid-panel__toggle")
        .attrs({ type: "button", "aria-pressed": `${model.showFilters}`, disabled: disabledWhen(busy) })
        .on("click", Message.ToggledFilters())
        .children(model.showFilters ? "Hide filters" : "Column filters"),
      h.div.class("report-grid-panel__count").children(`${filteredCount.toLocaleString()} rows`),
    ),
  )
}

const filterRow = (h: Html.H<Message>, props: Props, model: Model, busy: boolean) =>
  model.showFilters
    ? h.tr.class("report-grid-table__filters").children(
        ...props.columns.map((column) =>
          h.th.attr("style", columnStyle(column)).children(
            h.input
              .attrs({
                type: "search",
                "aria-label": `Filter ${column.headerName.toLowerCase()}`,
                placeholder: `Filter ${column.headerName.toLowerCase()}`,
                disabled: disabledWhen(busy),
              })
              .value(model.columnFilters.find((filter) => filter.field === column.field)?.value ?? "")
              .on("input", ({ value }) => Message.FilteredColumn({ field: column.field, value })),
          ),
        ),
      )
    : null

const pageButton = (h: Html.H<Message>, label: string, target: number, disabled: boolean) =>
  h.button
    .attrs({ type: "button", disabled: disabledWhen(disabled) })
    .on("click", Message.WentToPage({ index: target }))
    .children(label)

const pageSizeOptions = (pageSize: number): ReadonlyArray<number> =>
  [...new Set([10, 25, 50, 100, pageSize])].sort((a, b) => a - b)

export const DataGrid = Html.component({
  name: "DataGrid",
  props: Props,
  model: Model,
  message: Message,
}).make({
  // Commands do not run during a server render, and hydration runs `init`'s
  // Commands once it has adopted the served Model, so this fetch belongs to
  // the browser whether the grid is an island or part of a page.
  init: ($) => {
    const model = initialModel($.props)
    return $.props.rowsUrl === undefined ? $.set(model) : $.set(model).run(LoadRows.make({ url: $.props.rowsUrl }))
  },
  update: ($, message) => {
    const model = $.model
    return Message.match(message, {
      // Searching, filtering and resizing all return to the first page: staying
      // on page 9 of a result that now has two pages shows an empty table.
      TypedQuery: ({ value }) => ({ ...model, query: value, pageIndex: 0 }),
      ToggledFilters: () => ({ ...model, showFilters: !model.showFilters }),
      FilteredColumn: ({ field, value }) => ({
        ...model,
        columnFilters: withFilter(model.columnFilters, field, value),
        pageIndex: 0,
      }),
      SortedByColumn: ({ field, multi }) => {
        const shown = filterRows(
          Option.getOrElse(model.loaded, () => $.props.rows),
          $.props.columns,
          model,
        )
        return { ...model, sort: toggleSort(model.sort, field, firstSortDesc(shown, field), multi === true) }
      },
      ChangedPageSize: ({ size }) => {
        const parsed = Number.parseInt(size, 10)
        return { ...model, pageSize: Number.isFinite(parsed) && parsed > 0 ? parsed : model.pageSize, pageIndex: 0 }
      },
      WentToPage: ({ index }) => ({ ...model, pageIndex: Math.max(0, index) }),
      // The rows that arrive are the dataset: if the count the page advertised
      // and the count delivered disagree, what is in hand is the truth.
      LoadedRows: ({ rows }) => ({ ...model, loaded: Option.some(rows), loadError: Option.none() }),
      FailedToLoadRows: ({ message }) => ({ ...model, loadError: Option.some(message) }),
      RetriedRowLoad: () =>
        $.props.rowsUrl === undefined || Option.isSome(model.loaded)
          ? $.set(model)
          : $.set({ ...model, loadError: Option.none() }).run(LoadRows.make({ url: $.props.rowsUrl })),
    })
  },
  view: (h, model) => {
    const props = h.props
    const emptyMessage = props.emptyMessage ?? "No rows available."
    // Until the whole dataset is in hand the counts come from what the page
    // advertised, so the footer tells the truth about a dataset it is still
    // downloading, and the controls stay shut rather than ordering a fraction
    // of it as though it were the whole.
    const busy = isPending(props, model)
    const rows = Option.getOrElse(model.loaded, () => props.rows)
    const totalRows = Option.match(model.loaded, {
      onNone: () => props.totalRows ?? props.rows.length,
      onSome: (loaded) => loaded.length,
    })
    const page = busy
      ? partialPage(rows, totalRows, model.pageSize)
      : deriveGrid(rows, props.columns, {
          query: model.query,
          columnFilters: model.columnFilters,
          sort: model.sort,
          pageIndex: model.pageIndex,
          pageSize: model.pageSize,
        })

    const hint =
      props.searchHint === undefined || props.searchHint === ""
        ? null
        : h.p.class("report-grid-panel__hint").children(props.searchHint)

    const status = busy
      ? Option.match(model.loadError, {
          onNone: () =>
            h.p
              .class("report-grid-panel__loading")
              .attr("aria-live", "polite")
              .children(`Loading all ${totalRows.toLocaleString()} rows…`),
          onSome: (message) =>
            h.div
              .class("report-grid-panel__load-error")
              .attr("aria-live", "polite")
              .children(
                h.span.children(
                  `${message} Showing the first ${rows.length.toLocaleString()} of ${totalRows.toLocaleString()}.`,
                ),
                h.button.attr("type", "button").on("click", Message.RetriedRowLoad()).children("Retry"),
              ),
        })
      : null

    const header = h.thead.children(
      h.tr.children(
        ...props.columns.map((column) =>
          h.th.attrs({ style: columnStyle(column), "aria-sort": ariaSort(model.sort, column.field) }).children(
            h.button
              .class("report-grid-table__sort")
              .attrs({ type: "button", disabled: disabledWhen(busy) })
              .on("click", ({ shift }) => Message.SortedByColumn({ field: column.field, multi: shift }))
              .children(
                h.span.children(column.headerName),
                h.span
                  .class("report-grid-table__sort-indicator")
                  .attr("aria-hidden", "true")
                  .children(sortIndicator(model.sort, column.field)),
              ),
          ),
        ),
      ),
      filterRow(h, props, model, busy),
    )

    const body = h.tbody.children(
      ...(page.rows.length === 0
        ? [
            h.tr.children(
              h.td
                .class("report-grid-table__empty")
                .attr("colspan", String(props.columns.length))
                .children(emptyMessage),
            ),
          ]
        : page.rows.map((row) => {
            const tone = row["rowTone"]
            // A row may name a tone, which tints it as the React grid's rows were tinted.
            const tr =
              typeof tone === "string" && tone !== "" ? h.tr.class(`report-grid__row report-grid__row--${tone}`) : h.tr
            return tr.children(...props.columns.map((column) => cell(h, column, row)), phoneMore(h, props.columns, row))
          })),
    )

    const footer = h.div.class("report-grid-footer").children(
      h.div
        .class("report-grid-footer__meta")
        .children(
          `${page.from.toLocaleString()} to ${page.to.toLocaleString()} of ${page.filteredCount.toLocaleString()}. Page ${(page.pageIndex + 1).toLocaleString()} of ${page.pageCount.toLocaleString()}`,
        ),
      h.div.class("report-grid-footer__controls").children(
        h.label.class("report-grid-footer__page-size").children(
          h.span.children("Rows"),
          h.select
            .attrs({ "aria-label": "Rows per page", disabled: disabledWhen(busy) })
            .on("change", ({ value }) => Message.ChangedPageSize({ size: value }))
            .children(
              ...pageSizeOptions(model.pageSize).map((option) =>
                h.option
                  .attr("value", String(option))
                  .selected(option === model.pageSize)
                  .children(String(option)),
              ),
            ),
        ),
        pageButton(h, "First", 0, busy || page.pageIndex === 0),
        pageButton(h, "Prev", page.pageIndex - 1, busy || page.pageIndex === 0),
        pageButton(h, "Next", page.pageIndex + 1, busy || page.pageIndex >= page.pageCount - 1),
        pageButton(h, "Last", page.pageCount - 1, busy || page.pageIndex >= page.pageCount - 1),
      ),
    )

    return h.section
      .class("report-grid-panel")
      .attr("aria-busy", busy ? "true" : undefined)
      .children(
        toolbar(h, props, model, page.filteredCount, busy),
        columnTerms(h, props.columns),
        hint,
        status,
        rows.length === 0
          ? h.div.class("report-grid-panel__empty").children(emptyMessage)
          : h.div
              .class("report-grid-panel__surface")
              .children(
                h.div
                  .class("report-grid-panel__table-wrap")
                  .children(h.table.class("report-grid-table").children(header, body)),
                footer,
              ),
      )
  },
})
