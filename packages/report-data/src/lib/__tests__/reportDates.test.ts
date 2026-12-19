import { describe, expect, test } from "bun:test"
import { formatAnalysedDate, formatReportDate, normalizeReportDate } from "../reportDates.js"

describe("normalizeReportDate", () => {
  test("normalizes Date instances and date-like strings to YYYY-MM-DD", () => {
    expect(normalizeReportDate(new Date("2026-04-18T12:34:56.000Z"))).toBe("2026-04-18")
    expect(normalizeReportDate("2026-04-19T09:10:11.000Z")).toBe("2026-04-19")
    expect(normalizeReportDate("Fri Jan 10 2025 00:00:00 GMT+0000 (Greenwich Mean Time)")).toBe("2025-01-10")
  })

  test("preserves non-date strings and blanks safely", () => {
    expect(normalizeReportDate("unknown")).toBe("unknown")
    expect(normalizeReportDate("   ")).toBe("")
    expect(normalizeReportDate(null)).toBe("")
  })
})

describe("formatReportDate", () => {
  test("returns a fallback for blank values", () => {
    expect(formatReportDate(undefined)).toBe("—")
    expect(formatReportDate("", "Unknown")).toBe("Unknown")
  })
})

describe("formatAnalysedDate", () => {
  test("writes the day the analysis ran as a reader would say it, in UTC", () => {
    expect(formatAnalysedDate("2026-12-15T08:52:02.311Z")).toBe("15 Dec 2026")
    expect(formatAnalysedDate("2026-01-03T23:59:59.000Z")).toBe("3 Jan 2026")
  })

  test("names each month the same way on every runtime, as en-GB writes it", () => {
    const months = Array.from({ length: 12 }, (_, index) =>
      formatAnalysedDate(`2024-${String(index + 1).padStart(2, "0")}-26T12:00:00Z`),
    )
    expect(months).toEqual([
      "26 Jan 2024",
      "26 Feb 2024",
      "26 Mar 2024",
      "26 Apr 2024",
      "26 May 2024",
      "26 Jun 2024",
      "26 Jul 2024",
      "26 Aug 2024",
      "26 Sept 2024",
      "26 Oct 2024",
      "26 Nov 2024",
      "26 Dec 2024",
    ])
  })

  test("gives nothing for a missing or unreadable date, so the page says nothing rather than something wrong", () => {
    expect(formatAnalysedDate(undefined)).toBeUndefined()
    expect(formatAnalysedDate("")).toBeUndefined()
    expect(formatAnalysedDate("not a date")).toBeUndefined()
  })
})
