/**
 * Lead insights for a repository's file and unit pages: sizes, complexity, age,
 * churn and the files that change together. See `repository.ts` for the rest.
 */
import { countOf, formatCount, percentOf, sentences } from "./wording.js"

/** "5 of the 12 files are", "1 of the 3 files is", "all 4 files are", "the one file is". */
function someAre(count: number, whole: number, singular: string, plural = `${singular}s`): string {
  if (count < whole)
    return `${formatCount(count)} of the ${formatCount(whole)} ${count === 1 ? `${plural} is` : `${plural} are`}`
  return whole === 1 ? `the one ${singular} is` : `all ${formatCount(whole)} ${plural} are`
}

/** The last segment of a path: what a reader calls the file. */
export function baseName(path: string): string {
  return path.split("/").pop() || path
}

/**
 * Two paths cut to the fewest trailing segments that tell them apart, so two
 * files of one name stay two: "report-view-foldkit/package.json" and
 * "foldkit-site/package.json", not "package.json" twice.
 */
export function distinctNames(left: string, right: string): readonly [string, string] {
  const leftParts = left.split("/")
  const rightParts = right.split("/")
  for (let take = 1; take <= Math.max(leftParts.length, rightParts.length); take++) {
    const leftName = leftParts.slice(-take).join("/")
    const rightName = rightParts.slice(-take).join("/")
    if (leftName !== rightName) return [leftName, rightName]
  }
  return [left, right]
}

export interface Sized {
  /** A file's path, or a unit's name. */
  readonly name: string
  readonly linesOfCode: number
}

interface SizeScale {
  readonly singular: string
  readonly plural: string
  /** Longer than this many lines is very long: the scale's top band. */
  readonly veryLong: number
  /** Longer than this many lines is long: the band below it. */
  readonly long: number
  /** What the very long ones' lines are a share of. */
  readonly whole: string
  /** How an item is named in the sentence. */
  readonly show: (name: string) => string
}

function sizeLead(items: ReadonlyArray<Sized>, scale: SizeScale): string {
  if (items.length === 0) return `No ${scale.plural} were found.`
  const total = items.reduce((sum, item) => sum + item.linesOfCode, 0)
  const longest = items.reduce((max, item) => (item.linesOfCode > max.linesOfCode ? item : max))
  const longestClause = `the longest is ${scale.show(longest.name)}, at ${countOf(longest.linesOfCode, "line")}`
  const veryLong = items.filter((item) => item.linesOfCode > scale.veryLong)
  if (veryLong.length > 0) {
    const lines = veryLong.reduce((sum, item) => sum + item.linesOfCode, 0)
    return sentences(
      `${someAre(veryLong.length, items.length, scale.singular, scale.plural)} longer than ${formatCount(scale.veryLong)} lines, with ${percentOf(lines, total)} ${scale.whole}`,
      longestClause,
    )
  }
  const long = items.filter((item) => item.linesOfCode > scale.long).length
  if (long > 0) {
    return sentences(
      `no ${scale.singular} is longer than ${formatCount(scale.veryLong)} lines, but ${someAre(long, items.length, scale.singular, scale.plural)} longer than ${formatCount(scale.long)}`,
      longestClause,
    )
  }
  return sentences(
    `${someAre(items.length, items.length, scale.singular, scale.plural)} ${formatCount(scale.long)} lines or shorter`,
  )
}

/**
 * "4 of the 312 files are longer than 1,000 lines, with 22% of the code. The
 * longest is report-datasets.ts, at 2,345 lines." The bands are the file size
 * page's: over 1,000 lines is its top one, over 500 the next.
 */
export function fileSizeLead(files: ReadonlyArray<Sized>): string {
  return sizeLead(files, {
    singular: "file",
    plural: "files",
    veryLong: 1000,
    long: 500,
    whole: "of the code",
    show: baseName,
  })
}

/**
 * "12 of the 1,234 units are longer than 100 lines, with 18% of the lines in
 * units. The longest is CodeAnalyzer.analyze, at 466 lines." The bands are the
 * unit size page's: over 100 lines is very high risk, over 50 high.
 */
export function unitSizeLead(units: ReadonlyArray<Sized>): string {
  return sizeLead(units, {
    singular: "unit",
    plural: "units",
    veryLong: 100,
    long: 50,
    whole: "of the lines in units",
    show: (name) => name,
  })
}

export interface Complex {
  readonly name: string
  readonly mcCabeIndex: number
}

/**
 * "3 of the 1,234 units are very complex, with a McCabe index over 25. The
 * most complex is ForceGraph.tick, at 48." The bands are the complexity
 * page's: over 25 is very complex, 11 to 25 complex.
 */
export function unitComplexityLead(units: ReadonlyArray<Complex>): string {
  if (units.length === 0) return "No units were found."
  const most = units.reduce((max, unit) => (unit.mcCabeIndex > max.mcCabeIndex ? unit : max))
  const mostClause = `the most complex is ${most.name}, at ${formatCount(most.mcCabeIndex)}`
  const veryComplex = units.filter((unit) => unit.mcCabeIndex > 25).length
  if (veryComplex > 0) {
    return sentences(
      `${someAre(veryComplex, units.length, "unit")} very complex, with a McCabe index over 25`,
      mostClause,
    )
  }
  const complex = units.filter((unit) => unit.mcCabeIndex > 10).length
  if (complex > 0) {
    const has = complex === 1 ? "has" : "have"
    const which =
      complex < units.length ? `${formatCount(complex)} of the ${formatCount(units.length)} ${has}` : `all ${has}`
    return sentences(`no unit is very complex, but ${which} a McCabe index over 10`, mostClause)
  }
  return units.length === 1
    ? sentences("the one unit has a McCabe index of 10 or under")
    : sentences(`all ${formatCount(units.length)} units have a McCabe index of 10 or under`)
}

/**
 * "The repository is 276 days old and changed on 36 of those days." Undefined
 * without a history, where the page's empty state says so.
 */
export function fileAgeLead({
  ageDays,
  activeDays,
}: {
  readonly ageDays: number | null
  readonly activeDays: number | null
}): string | undefined {
  if (ageDays === null || ageDays <= 0) return undefined
  const age = `the repository is ${countOf(ageDays, "day")} old`
  return activeDays === null || activeDays <= 0
    ? sentences(age)
    : sentences(`${age} and changed on ${formatCount(activeDays)} of those days`)
}

export interface ChangedFile {
  readonly path: string
  readonly commits: number
  readonly contributors?: number | undefined
}

/** "The most changed file is report-datasets.ts: 45 commits by 3 contributors." */
export function fileChurnLead(mostChanged: ChangedFile | undefined): string {
  if (mostChanged === undefined || mostChanged.commits <= 0) return "No file has a change history."
  const by = mostChanged.contributors ? ` by ${countOf(mostChanged.contributors, "contributor")}` : ""
  return sentences(
    `the most changed file is ${baseName(mostChanged.path)}: ${countOf(mostChanged.commits, "commit")}${by}`,
  )
}

export interface FilePair {
  readonly file1: string
  readonly file2: string
  readonly sameCommits: number
}

export interface TemporalPeriod {
  readonly periodDays: number
  readonly rows: ReadonlyArray<FilePair>
}

/**
 * "1,364 pairs of files changed together in the last 180 days. The two most
 * often changed together are a.ts and b.ts, in 12 commits." From the longest
 * period with pairs; undefined with none, where the empty state says so.
 */
export function temporalLead(periods: ReadonlyArray<TemporalPeriod>): string | undefined {
  const period = periods
    .filter((candidate) => candidate.rows.length > 0)
    .reduce<TemporalPeriod | undefined>(
      (longest, candidate) =>
        longest === undefined || candidate.periodDays > longest.periodDays ? candidate : longest,
      undefined,
    )
  if (period === undefined) return undefined
  const top = period.rows.reduce((max, row) => (row.sameCommits > max.sameCommits ? row : max))
  const [first, second] = distinctNames(top.file1, top.file2)
  const when = period.periodDays > 0 ? ` in the last ${countOf(period.periodDays, "day")}` : ""
  return sentences(
    `${countOf(period.rows.length, "pair")} of files changed together${when}`,
    `the two most often changed together are ${first} and ${second}, in ${countOf(top.sameCommits, "commit")}`,
  )
}
