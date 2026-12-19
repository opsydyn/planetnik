/**
 * The words a lead insight is built from: counts, lists, shares and dates said
 * the way a reader would say them. Every page's lead uses these, so "1 file",
 * "no files", "a, b and c" and "under 1%" read the same everywhere.
 */
import { formatAnalysedDate } from "../reportDates.js"

const NUMBER = new Intl.NumberFormat("en-GB")

/** A whole number with thousands separators: 12,345. */
export function formatCount(value: number): string {
  return NUMBER.format(Math.round(value))
}

/**
 * A count and its noun: "1 file", "12 files", "no files". The plural is the
 * singular plus "s" unless given.
 */
export function countOf(value: number, singular: string, plural = `${singular}s`): string {
  if (value === 0) return `no ${plural}`
  return `${formatCount(value)} ${value === 1 ? singular : plural}`
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: ReadonlyArray<string>): string {
  if (items.length <= 1) return items[0] ?? ""
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`
}

/**
 * A part of a whole as a percentage, rounded, but never rounded into a claim
 * it does not make: a little is "under 1%", not "0%", and nearly all is
 * "over 99%", not "100%".
 */
export function percentOf(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return "0%"
  if (part >= whole) return "100%"
  const rounded = Math.round((part / whole) * 100)
  if (rounded < 1) return "under 1%"
  if (rounded > 99) return "over 99%"
  return `${rounded}%`
}

/** A day as a reader would say it, "14 Jun 2024", or undefined when unknown. */
export function formatDay(value: string | undefined | null): string | undefined {
  return formatAnalysedDate(value ?? undefined)
}

/**
 * Sentences from clauses: each clause starts with a capital and ends with a
 * full stop, and empty clauses are dropped. A clause should not start with a
 * name or a file, which this would capitalise: "the most duplicated file is
 * theme.ts", not "theme.ts is the most duplicated".
 */
export function sentences(...clauses: ReadonlyArray<string | false | null | undefined>): string {
  return clauses
    .filter((clause): clause is string => typeof clause === "string" && clause.trim() !== "")
    .map((clause) => {
      const text = clause.trim()
      const capitalised = text.charAt(0).toUpperCase() + text.slice(1)
      return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`
    })
    .join(" ")
}

const PLACEHOLDER = /^(?:|[-–—]|unknown|n\/a|none)$/i
const ZERO = /^0+(?:\.0+)?%?$/

/**
 * Whether a tile says nothing: zero, or a placeholder such as "—" or
 * "Unknown". A page hides these and says what they meant in its lead instead,
 * for example "No commits in the last 90 days".
 */
export function isEmptyTileValue(value: string | number | null | undefined): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === "number") return value === 0 || Number.isNaN(value)
  const text = value.trim().replaceAll(",", "")
  return PLACEHOLDER.test(text) || ZERO.test(text)
}

/** The tiles that say something, in their order. */
export function shownTiles<Tile extends { readonly value: string | number | null | undefined }>(
  tiles: ReadonlyArray<Tile>,
): Tile[] {
  return tiles.filter((tile) => !isEmptyTileValue(tile.value))
}
