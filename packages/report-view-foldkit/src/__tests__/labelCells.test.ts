import { describe, expect, test } from "bun:test"

import { labelCells } from "../tables/labelCells.js"

const table = `<thead><tr><th><span>Repository</span></th><th><span>Main LOC</span></th></tr></thead>
<tbody><tr><td><a href="/r/a">a</a></td><td class="report-static-table__num">1,200</td></tr>
<tr><td>b</td><td>30</td></tr></tbody>`

describe("labelCells", () => {
  test("gives each body cell its column's header text", () => {
    const html = labelCells(table)

    expect(html).toContain('<td data-label="Repository"><a href="/r/a">a</a></td>')
    expect(html).toContain('<td data-label="Main LOC" class="report-static-table__num">1,200</td>')
    expect(html).toContain('<td data-label="Repository">b</td>')
    expect(html).toContain('<td data-label="Main LOC">30</td>')
  })

  test("escapes a header's text for the attribute, and leaves header cells alone", () => {
    const html = labelCells('<thead><tr><th>Goals &amp; "Controls"</th></tr></thead><tbody><tr><td>x</td></tr></tbody>')

    expect(html).toContain('<td data-label="Goals &amp; &quot;Controls&quot;">x</td>')
    expect(html).toContain('<th>Goals &amp; "Controls"</th>')
  })

  test("leaves a table without a header as it is", () => {
    const plain = "<tbody><tr><td>x</td></tr></tbody>"
    expect(labelCells(plain)).toBe(plain)
  })
})
