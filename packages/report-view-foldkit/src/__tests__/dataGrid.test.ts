import { describe, expect, test } from "bun:test"
import { Effect, Option } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import { DataGrid, LoadRows, Message, type Props, ROWS_LOAD_FAILED } from "../tables/dataGrid.js"
import type { GridColumnConfig, GridRow } from "../tables/grid.js"
import { serverRender } from "./serverRender.js"

const columns: ReadonlyArray<GridColumnConfig> = [
  { field: "unit", headerName: "Unit" },
  { field: "mcCabeIndex", headerName: "McCabe", type: "number", sort: "desc" },
]

const rows = (count: number): ReadonlyArray<GridRow> =>
  Array.from({ length: count }, (_, index) => ({ unit: `unit-${index}`, mcCabeIndex: index }))

const story = <A>(props: Props, run: (s: Story.Steps<typeof DataGrid>) => A): A =>
  Effect.runSync(Effect.scoped(Effect.map(Story.make(DataGrid, props), run)))

describe("data grid with every row inline", () => {
  const props: Props = { rows: rows(3), columns }

  test("issues no fetch and starts on the first page, sorted by the column's default", () => {
    const model = story(props, (s) => s.model)

    expect(Option.isNone(model.loaded)).toBe(true)
    expect(model.pageIndex).toBe(0)
    expect(model.pageSize).toBe(25)
    expect(model.sort).toEqual([{ field: "mcCabeIndex", desc: true }])
  })

  test("searching and filtering return to the first page", () => {
    const model = story(
      props,
      (s) => s.send(Message.WentToPage({ index: 2 })).send(Message.TypedQuery({ value: "unit-1" })).model,
    )
    expect(model.query).toBe("unit-1")
    expect(model.pageIndex).toBe(0)

    const filtered = story(
      props,
      (s) => s.send(Message.WentToPage({ index: 2 })).send(Message.FilteredColumn({ field: "unit", value: "2" })).model,
    )
    expect(filtered.columnFilters).toEqual([{ field: "unit", value: "2" }])
    expect(filtered.pageIndex).toBe(0)
  })

  test("a text header cycles ascending, descending, unsorted, replacing the sort", () => {
    const sorts = story(props, (s) => {
      const seen = [s.send(Message.SortedByColumn({ field: "unit" })).model.sort]
      seen.push(s.send(Message.SortedByColumn({ field: "unit" })).model.sort)
      seen.push(s.send(Message.SortedByColumn({ field: "unit" })).model.sort)
      return seen
    })
    expect(sorts).toEqual([[{ field: "unit", desc: false }], [{ field: "unit", desc: true }], []])
  })

  // TanStack, behind the React grid, starts a column of numbers descending.
  test("a number header cycles descending, ascending, unsorted", () => {
    const unsorted: ReadonlyArray<GridColumnConfig> = [
      { field: "unit", headerName: "Unit" },
      { field: "mcCabeIndex", headerName: "McCabe", type: "number" },
    ]
    const sorts = story({ rows: rows(3), columns: unsorted }, (s) => {
      const seen = [s.send(Message.SortedByColumn({ field: "mcCabeIndex" })).model.sort]
      seen.push(s.send(Message.SortedByColumn({ field: "mcCabeIndex" })).model.sort)
      seen.push(s.send(Message.SortedByColumn({ field: "mcCabeIndex" })).model.sort)
      return seen
    })
    expect(sorts).toEqual([[{ field: "mcCabeIndex", desc: true }], [{ field: "mcCabeIndex", desc: false }], []])
  })

  test("a Shift-click adds to the sort the columns declared", () => {
    const sort = story(props, (s) => s.send(Message.SortedByColumn({ field: "unit", multi: true })).model.sort)
    expect(sort).toEqual([
      { field: "mcCabeIndex", desc: true },
      { field: "unit", desc: false },
    ])
  })

  test("ignores a page size that is not a positive number", () => {
    const sizes = story(props, (s) => [
      s.send(Message.ChangedPageSize({ size: "50" })).model.pageSize,
      s.send(Message.ChangedPageSize({ size: "zero" })).model.pageSize,
    ])
    expect(sizes).toEqual([50, 50])
  })
})

describe("data grid with its rows behind a URL", () => {
  const props: Props = { rows: rows(2), columns, rowsUrl: "/data/rows.json", totalRows: 7729 }

  test("fetches the rest as it starts, and holds the whole dataset once they land", () => {
    const model = story(
      props,
      (s) =>
        s
          .expectExact(LoadRows.make({ url: "/data/rows.json" }))
          .resolve(LoadRows, Message.LoadedRows({ rows: rows(40) })).model,
    )
    expect(Option.map(model.loaded, (loaded) => loaded.length)).toEqual(Option.some(40))
    expect(Option.isNone(model.loadError)).toBe(true)
  })

  test("says when the rows did not arrive, and fetches them again on retry", () => {
    const model = story(props, (s) => {
      s.expectExact(LoadRows.make({ url: "/data/rows.json" })).resolve(
        LoadRows,
        Message.FailedToLoadRows({ message: ROWS_LOAD_FAILED }),
      )
      expect(s.model.loadError).toEqual(Option.some(ROWS_LOAD_FAILED))
      return s
        .send(Message.RetriedRowLoad())
        .expectExact(LoadRows.make({ url: "/data/rows.json" }))
        .resolve(LoadRows, Message.LoadedRows({ rows: rows(5) })).model
    })
    expect(Option.isNone(model.loadError)).toBe(true)
    expect(Option.map(model.loaded, (loaded) => loaded.length)).toEqual(Option.some(5))
  })
})

describe("data grid, server-rendered", () => {
  test("ships the first page with its controls shut while the rest is still to come", async () => {
    const html = await serverRender(
      HtmlServer.renderToHtml(DataGrid, {
        rows: rows(2),
        columns,
        rowsUrl: "/data/rows.json",
        totalRows: 7729,
        title: "Complexity Table",
      }),
    )

    expect(html).toContain('aria-busy="true"')
    expect(html).toContain("Loading all 7,729 rows…")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Column filters<\/button>/)
    expect(html).toContain("unit-1")
  })

  test("leaves the pagination of a single page disabled, and nothing else", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(DataGrid, { rows: rows(3), columns }))

    expect(html).not.toContain("aria-busy")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>First<\/button>/)
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Column filters<\/button>/)
    expect(html).toContain("1 to 3 of 3. Page 1 of 1")
  })

  test("names each cell's column, so a narrow screen can show a row as a card", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(DataGrid, { rows: rows(1), columns }))

    expect(html).toMatch(/<td[^>]*data-label="Unit"[^>]*>unit-0</)
    expect(html).toMatch(/<td[^>]*data-label="McCabe"[^>]*>0</)
  })

  test("defines the columns' terms in a closed list under the title, not in the headers", async () => {
    const defined: ReadonlyArray<GridColumnConfig> = [
      { field: "unit", headerName: "Unit" },
      { field: "mcCabeIndex", headerName: "McCabe", type: "number", description: "Paths through the unit." },
    ]
    const html = await serverRender(
      HtmlServer.renderToHtml(DataGrid, { rows: rows(1), columns: defined, title: "Units" }),
    )

    expect(html).toContain(
      '<details class="report-grid-panel__terms"><summary>What the columns mean</summary><dl><div><dt>McCabe</dt><dd>Paths through the unit.</dd></div></dl></details>',
    )
    expect(html).not.toContain("<dt>Unit</dt>")
    expect(html).not.toMatch(/<thead[\s\S]*Paths through the unit[\s\S]*<\/thead>/)
  })

  test("adds no list when no column is defined", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(DataGrid, { rows: rows(1), columns, title: "Units" }))
    expect(html).not.toContain("report-grid-panel__terms")
  })

  test("tints a row by its rowTone, as the React grid did", async () => {
    const toned = [
      { unit: "hot", mcCabeIndex: 9, rowTone: "critical" },
      { unit: "calm", mcCabeIndex: 1, rowTone: null },
    ]
    const html = await serverRender(HtmlServer.renderToHtml(DataGrid, { rows: toned, columns }))

    expect(html).toMatch(/<tr class="report-grid__row report-grid__row--critical"><td[^>]*>hot</)
    expect(html).toMatch(/<tr><td[^>]*>calm</)
  })
})

describe("data grid, phone cards", () => {
  const phoneColumns: ReadonlyArray<GridColumnConfig> = [
    { field: "advisory", headerName: "Advisory" },
    { field: "severity", headerName: "Severity" },
    { field: "summary", headerName: "Summary", phone: "details" },
    { field: "ecosystem", headerName: "Ecosystem", phone: "details" },
  ]
  const phoneRows: ReadonlyArray<GridRow> = [
    { advisory: "GHSA-1", severity: "high", summary: "Prototype pollution", ecosystem: "npm" },
  ]

  test("moves a column marked for details behind More details on each card", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(DataGrid, { rows: phoneRows, columns: phoneColumns }))

    expect(html).toMatch(/<td class="[^"]*report-grid__cell--phone-details[^"]*"[^>]*>Prototype pollution</)
    const more = html.match(/<td class="report-grid-table__phone-more"[^>]*>([\s\S]*?)<\/td>/)
    expect(more).not.toBeNull()
    expect(more![1]).toContain("<summary>More details</summary>")
    expect(more![1]).toMatch(/<dt>Summary<\/dt><dd>Prototype pollution<\/dd>/)
    expect(more![1]).toMatch(/<dt>Ecosystem<\/dt><dd>npm<\/dd>/)
    expect(more![1]).not.toContain("<dt>Severity</dt>")
  })

  test("adds nothing when no column is marked", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(DataGrid, { rows: rows(2), columns }))
    expect(html).not.toContain("report-grid-table__phone-more")
    expect(html).not.toContain("report-grid__cell--phone-details")
  })
})
