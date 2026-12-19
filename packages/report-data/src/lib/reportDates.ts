export type ReportDateValue = string | number | Date | null | undefined

function formatISODate(value: Date): string {
  return value.toISOString().slice(0, 10)
}

export function normalizeReportDate(value: ReportDateValue): string {
  if (value === null || value === undefined) {
    return ""
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : formatISODate(value)
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return ""
    }

    const parsedDate = new Date(value)
    return Number.isNaN(parsedDate.getTime()) ? String(value) : formatISODate(parsedDate)
  }

  const text = String(value).trim()
  if (text.length === 0) {
    return ""
  }

  const isoDateMatch = text.match(/^(\d{4}-\d{2}-\d{2})/)
  if (isoDateMatch?.[1]) {
    return isoDateMatch[1]
  }

  const parsedDate = new Date(text)
  return Number.isNaN(parsedDate.getTime()) ? text : formatISODate(parsedDate)
}

export function formatReportDate(value: ReportDateValue, fallback = "—"): string {
  const normalized = normalizeReportDate(value)
  return normalized || fallback
}

/**
 * en-GB's short month names, written out because Intl takes them from the
 * runtime's locale data: Node and Bun on Linux say "Sept", Bun on macOS "Sep".
 */
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"] as const

/**
 * The day an analysis ran, as a reader would say it: "15 Dec 2026", in UTC.
 * Undefined when the report does not say, so a page shows no date rather than
 * a wrong one.
 */
export function formatAnalysedDate(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === "") return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return undefined
  return `${date.getUTCDate()} ${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}
