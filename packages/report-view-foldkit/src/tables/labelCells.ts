/**
 * Labels each body cell of a server-rendered table with its column's header
 * text, as `data-label`, so a narrow screen can show each row as a card of
 * label and value pairs with CSS alone. The DataGrid sets the same attribute
 * as it renders; this does it for tables written out as HTML.
 *
 * It expects the simple tables the report writes: one header row and no
 * spanning cells. A table without a header row is returned as it is.
 */

const HEADER_ROW = /<thead[^>]*>[\s\S]*?<tr[^>]*>([\s\S]*?)<\/tr>/
const HEADER_CELL = /<th\b[^>]*>([\s\S]*?)<\/th>/g
const BODY = /(<tbody[^>]*>)([\s\S]*?)(<\/tbody>)/g
const ROW = /(<tr\b[^>]*>)([\s\S]*?)(<\/tr>)/g
const CELL_OPEN = /<td(?=[\s>])/g

/** A header's text, already HTML-escaped as written, made safe for a double-quoted attribute. */
const attributeText = (html: string): string =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/"/g, "&quot;")

export const labelCells = (html: string): string => {
  const header = HEADER_ROW.exec(html)
  if (header === null) return html
  const labels = [...header[1]!.matchAll(HEADER_CELL)].map((cell) => attributeText(cell[1]!))
  if (labels.length === 0) return html

  return html.replace(BODY, (_, open: string, rows: string, close: string) => {
    const labelled = rows.replace(ROW, (__, rowOpen: string, cells: string, rowClose: string) => {
      let index = 0
      const withLabels = cells.replace(CELL_OPEN, () => {
        const label = labels[index++]
        return label === undefined || label === "" ? "<td" : `<td data-label="${label}"`
      })
      return `${rowOpen}${withLabels}${rowClose}`
    })
    return `${open}${labelled}${close}`
  })
}
