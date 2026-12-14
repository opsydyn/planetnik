import { normalizeReportDate } from "@planetnik/report-data/lib/reportDates"

export type TemporalCommitValue = string | Date | number | null | undefined

export function normalizeTemporalCommit(value: TemporalCommitValue): string {
  return normalizeReportDate(value)
}
