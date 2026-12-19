/**
 * Lead insights for a repository's pages: the one thing each page found, said
 * first, under its heading. A single-repository report and a repository inside
 * a landscape show the same pages, so both use these.
 *
 * Each function takes the figures its page already computes for its tiles, and
 * says in its sentence what the page's empty tiles would have said, so the page
 * can hide them (see `shownTiles`).
 */
import { languageName } from "../languages.js"
import { countOf, formatCount, formatDay, joinList, percentOf, sentences } from "./wording.js"

export interface ExtensionLines {
  /** The extension as the analysis gives it: `ts`, `.ts` or `*.ts`. */
  readonly extension: string
  readonly linesOfCode: number
}

/**
 * Which languages most of the code is in: the fewest of the biggest, up to
 * three, that reach 60% between them. "TypeScript is 91% of the code",
 * "JavaScript and JSON are 78% of the code". Undefined when there is no code.
 */
export function languageMixClause(extensions: ReadonlyArray<ExtensionLines>, whole?: number): string | undefined {
  const byLanguage = new Map<string, number>()
  for (const { extension, linesOfCode } of extensions) {
    if (linesOfCode <= 0) continue
    const name = languageName(extension)
    byLanguage.set(name, (byLanguage.get(name) ?? 0) + linesOfCode)
  }
  const languages = [...byLanguage].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
  const total = whole ?? languages.reduce((sum, [, lines]) => sum + lines, 0)
  if (languages.length === 0 || total <= 0) return undefined

  const picked: string[] = []
  let covered = 0
  for (const [name, lines] of languages.slice(0, 3)) {
    picked.push(name)
    covered += lines
    if (covered / total >= 0.6) break
  }
  if (covered >= total) return `all the code is ${picked.length === 1 ? picked[0] : `in ${joinList(picked)}`}`
  return `${joinList(picked)} ${picked.length === 1 ? "is" : "are"} ${percentOf(covered, total)} of the code`
}

export interface CommitActivity {
  readonly commits30d: number
  readonly commits90d: number
  /** The people behind those commits, when the page knows them. */
  readonly contributors30d?: number | undefined
  readonly contributors90d?: number | undefined
  readonly latestCommitDate?: string | undefined
}

/**
 * Whether anyone is still committing: "12 commits by 3 contributors in the
 * last 30 days", or "No commits since 14 Jun 2024" when the activity tiles
 * would all be zero.
 */
export function commitActivityClause({
  commits30d,
  commits90d,
  contributors30d,
  contributors90d,
  latestCommitDate,
}: CommitActivity): string {
  const by = (people: number | undefined) => (people && people > 0 ? ` by ${countOf(people, "contributor")}` : "")
  if (commits30d > 0) return `${countOf(commits30d, "commit")}${by(contributors30d)} in the last 30 days`
  if (commits90d > 0) {
    return `${countOf(commits90d, "commit")}${by(contributors90d)} in the last 90 days, none in the last 30`
  }
  const latest = formatDay(latestCommitDate)
  return latest === undefined ? "no commits in the last 90 days" : `no commits since ${latest}`
}

export interface CommitsLeadInput extends CommitActivity {
  readonly totalCommits: number
  readonly contributors: number
}

/**
 * "No commits since 26 Sep 2024. 4 commits by 1 contributor in all." Recent
 * activity first, which says what the zero Active tiles would have, then the
 * history.
 */
export function commitsLead({ totalCommits, contributors, ...activity }: CommitsLeadInput): string {
  if (totalCommits === 0) return "No commits: the analysis found no history."
  return sentences(
    commitActivityClause(activity),
    `${countOf(totalCommits, "commit")} by ${countOf(contributors, "contributor")} in all`,
  )
}

/** The latest of some ISO dates, or undefined when there are none. */
export function latestDate(dates: ReadonlyArray<string | null | undefined>): string | undefined {
  return dates
    .filter((date): date is string => typeof date === "string" && date !== "")
    .sort()
    .at(-1)
}

export interface RepositoryDashboardLeadInput {
  readonly extensions: ReadonlyArray<ExtensionLines>
  /** The code the language shares are a share of; the extensions' sum when not given. */
  readonly linesOfCode?: number | undefined
  readonly testLinesOfCode?: number | undefined
  readonly duplicatedLines: number
  /** Recent commits, when the page shows them. */
  readonly activity?: Parameters<typeof commitActivityClause>[0] | undefined
}

/**
 * "TypeScript and Rust are 62% of the code. No commits since 2 Aug 2026. No
 * test code." The language mix first, then whether the repository is still
 * changing, then what it has none of: test code or duplication.
 */
export function repositoryDashboardLead({
  extensions,
  linesOfCode,
  testLinesOfCode,
  duplicatedLines,
  activity,
}: RepositoryDashboardLeadInput): string {
  const missing = [testLinesOfCode === 0 && "no test code", duplicatedLines === 0 && "no duplicated code"].filter(
    (item): item is string => typeof item === "string",
  )
  return sentences(
    languageMixClause(extensions, linesOfCode),
    activity && commitActivityClause(activity),
    missing.length > 0 && joinList(missing),
  )
}

export interface DuplicationLeadInput {
  /** The share the analysis reports; 0 when it did not compute one. */
  readonly percentage: number
  readonly duplicatedLines: number
  readonly blocks: number
  /**
   * The file in the most duplicate blocks. Leave out `blocks` when the blocks
   * were counted from a truncated list, where the count would be short.
   */
  readonly mostDuplicatedFile?: { readonly name: string; readonly blocks?: number | undefined } | undefined
}

/**
 * "4% of the code is duplicated: 812 lines in 31 blocks. The most duplicated
 * file is theme.ts, in 12 blocks." The share is left out when the analysis gave none,
 * rather than saying 0% beside lines that are duplicated.
 */
export function duplicationLead({
  percentage,
  duplicatedLines,
  blocks,
  mostDuplicatedFile,
}: DuplicationLeadInput): string {
  if (duplicatedLines === 0 && blocks === 0) return "No duplicated code: no block of six or more lines appears twice."
  const inBlocks = `in ${countOf(blocks, "block")}`
  const share =
    percentage > 0
      ? `${percentage < 1 ? "under 1" : Math.round(percentage)}% of the code is duplicated: ${countOf(duplicatedLines, "line")} ${inBlocks}`
      : `${countOf(duplicatedLines, "duplicated line")} ${inBlocks}`
  const fileBlocks = mostDuplicatedFile?.blocks
  const most =
    mostDuplicatedFile && blocks > 1 && (fileBlocks === undefined || fileBlocks > 1)
      ? `the most duplicated file is ${mostDuplicatedFile.name}${fileBlocks === undefined ? "" : `, in ${countOf(fileBlocks, "block")}`}`
      : undefined
  return sentences(share, most)
}

export type HotspotDimension = "structuralRisk" | "changePressure" | "coordinationCost" | "knowledgeRisk"

/** What leading on each risk means, after "Knowledge risk leads 28 of them: ". */
const HOTSPOT_DIMENSION_LEAD: Record<HotspotDimension, { name: string; meaning: string }> = {
  structuralRisk: { name: "structural risk", meaning: "code that is large, complex or duplicated" },
  changePressure: { name: "change pressure", meaning: "code that changes often" },
  coordinationCost: { name: "coordination cost", meaning: "changes that pull in other files and people" },
  knowledgeRisk: { name: "knowledge risk", meaning: "code that too few people know" },
}

export interface HotspotsLeadInput {
  readonly total: number
  readonly severity: { readonly critical: number; readonly high: number }
  readonly dominant: Readonly<Record<HotspotDimension, number>>
}

/**
 * "33 hotspots, none critical or high. Knowledge risk leads 28 of them: code
 * that too few people know."
 */
export function hotspotsLead({ total, severity, dominant }: HotspotsLeadInput): string {
  if (total === 0) return "No hotspots were ranked."
  const { critical, high } = severity
  const urgent = [critical > 0 && `${formatCount(critical)} critical`, high > 0 && `${formatCount(high)} high`].filter(
    Boolean,
  )
  const severityClause =
    urgent.length === 0
      ? `${countOf(total, "hotspot")}, ${total === 1 ? "not" : "none"} critical or high`
      : `${countOf(total, "hotspot")}, ${urgent.join(" and ")}`

  const [leading, leadCount] = (Object.entries(dominant) as Array<[HotspotDimension, number]>).reduce(
    (best, entry) => (entry[1] > best[1] ? entry : best),
    ["knowledgeRisk", 0] as [HotspotDimension, number],
  )
  const { name, meaning } = HOTSPOT_DIMENSION_LEAD[leading]
  const leadClause =
    leadCount === 0
      ? undefined
      : leadCount === total
        ? `${name} leads ${total === 1 ? "it" : `all ${formatCount(total)}`}: ${meaning}`
        : `${name} leads ${formatCount(leadCount)} of them: ${meaning}`

  return sentences(severityClause, leadClause)
}

export interface ContributorsLeadInput {
  readonly contributors: number
  /**
   * How many are bots, when the page knows. A bot is whatever the analysis's
   * bot patterns match, and none are set by default, so 0 does not mean there
   * are none: the lead then says nothing about bots.
   */
  readonly bots?: number | undefined
  readonly totalCommits: number
  /** The contributor with the most commits. */
  readonly top?: { readonly name: string; readonly commits: number } | undefined
}

/**
 * "5 contributors, 3 of them bots. The top committer, Alan Currie, made 92% of
 * the 541 commits." How many people, then how much rests on one of them.
 */
export function contributorsLead({ contributors, bots, totalCommits, top }: ContributorsLeadInput): string {
  if (contributors === 0) return "No contributors: the analysis found no commit history."
  if (contributors === 1 && top !== undefined) {
    return sentences(`one contributor made all ${countOf(totalCommits, "commit")}: ${top.name}`)
  }
  const botClause =
    bots === undefined || bots === 0 ? "" : `, ${formatCount(bots)} of them ${bots === 1 ? "a bot" : "bots"}`
  const topClause =
    top !== undefined && totalCommits > 0
      ? `the top committer, ${top.name}, made ${percentOf(top.commits, totalCommits)} of the ${countOf(totalCommits, "commit")}`
      : undefined
  return sentences(`${countOf(contributors, "contributor")}${botClause}`, topClause)
}

/** "The number of very large files" as it reads mid-sentence; acronyms such as "API" stay. */
function midSentence(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text
}

export interface ControlsLeadInput {
  readonly total: number
  readonly failed: number
  readonly tolerant: number
  readonly ignored: number
  /** What each failed control checks, such as "The number of very large files". */
  readonly failing: ReadonlyArray<string>
}

/**
 * "1 of 3 checked controls fails: the number of very large files." Which
 * controls fail, or that none does, so the zero Failed and Tolerant tiles can
 * go.
 */
export function controlsLead({ total, failed, tolerant, ignored, failing }: ControlsLeadInput): string {
  if (total === 0) return "No controls are defined for this code."
  const checked = total - ignored
  if (checked === 0) return "No control could be checked: the metrics they need were not found."
  const checkedControls = `${formatCount(checked)}${ignored > 0 ? " checked" : ""} ${checked === 1 ? "control" : "controls"}`
  const toleranceClause =
    tolerant > 0
      ? `${tolerant === 1 ? "1 more is" : `${formatCount(tolerant)} more are`} outside the desired range but within tolerance`
      : undefined
  if (failed > 0) {
    const named = failing.slice(0, 2).map(midSentence)
    const rest = failing.length - named.length
    const what = named.length > 0 ? `: ${joinList(rest > 0 ? [...named, `${rest} more`] : named)}` : ""
    return sentences(
      `${formatCount(failed)} of ${checkedControls} ${failed === 1 ? "fails" : "fail"}${what}`,
      toleranceClause,
    )
  }
  if (tolerant > 0) {
    return sentences(
      `no control fails`,
      `${tolerant === 1 ? "1 is" : `${formatCount(tolerant)} are`} outside the desired range but within tolerance`,
    )
  }
  return sentences(checked === 1 ? "the one control passes" : `all ${checkedControls} pass`)
}

export interface MetricsLeadInput {
  readonly mainLinesOfCode: number
  readonly testLinesOfCode: number
}

/**
 * "Test code is 30% the size of the main code: 27,676 lines against 91,595."
 * Or "91,595 lines of main code and no test code", which says what a zero Test
 * LOC tile would have.
 */
export function metricsLead({ mainLinesOfCode, testLinesOfCode }: MetricsLeadInput): string {
  if (mainLinesOfCode === 0 && testLinesOfCode === 0) return "No code was measured."
  if (testLinesOfCode === 0) return sentences(`${countOf(mainLinesOfCode, "line")} of main code and no test code`)
  if (mainLinesOfCode === 0) return sentences(`${countOf(testLinesOfCode, "line")} of test code and no main code`)
  const ratio = (testLinesOfCode / mainLinesOfCode) * 100
  const size = ratio < 1 ? "under 1%" : `${Math.round(ratio)}%`
  return sentences(
    `test code is ${size} the size of the main code: ${formatCount(testLinesOfCode)} lines against ${formatCount(mainLinesOfCode)}`,
  )
}

export interface ComponentsLeadInput {
  readonly components: number
  /** Components only one person has changed. */
  readonly singleOwner: number
  /** Components one or two people have changed, the single-owner ones included. */
  readonly lowBackup: number
  readonly unassignedFiles: number
}

/**
 * "5 of the 12 components have been changed by one person only. 40 files
 * belong to no component." How many components rest on one or two people,
 * which says what the zero Single Owner and Low Backup tiles would have.
 */
export function componentsLead({ components, singleOwner, lowBackup, unassignedFiles }: ComponentsLeadInput): string {
  if (components === 0) return "No components: no logical decomposition groups the files."
  /** "5 of the 12 components have", "all 4 components have", "the one component has". */
  const someOf = (count: number) => {
    const verb = count === 1 ? "has" : "have"
    if (count < components) return `${formatCount(count)} of the ${formatCount(components)} components ${verb}`
    return components === 1 ? "the one component has" : `all ${formatCount(components)} components have`
  }
  const them = (count: number) => (count === 1 ? "it" : "them")

  let ownership: string
  if (singleOwner > 0) ownership = `${someOf(singleOwner)} been changed by one person only`
  else if (lowBackup > 0) {
    ownership = `no component rests on one person, but ${someOf(lowBackup)} only two people who have changed ${them(lowBackup)}`
  } else ownership = `${someOf(components)} three or more people who have changed ${them(components)}`

  const unassigned =
    unassignedFiles > 0
      ? `${countOf(unassignedFiles, "file")} ${unassignedFiles === 1 ? "belongs" : "belong"} to no component`
      : undefined
  return sentences(ownership, unassigned)
}

export interface DependenciesLeadInput {
  /** Component-to-component links. */
  readonly links: number
  readonly decompositions: number
  /** The component the most references point to. */
  readonly mostDependedOn?: { readonly name: string; readonly references: number } | undefined
}

/**
 * "14 links between components. The most depended-on component is core, with
 * 212 references to it." Undefined with no links, where the page's empty state
 * already says so.
 */
export function dependenciesLead({ links, decompositions, mostDependedOn }: DependenciesLeadInput): string | undefined {
  if (links === 0) return undefined
  const across = decompositions > 1 ? ` in ${formatCount(decompositions)} decompositions` : ""
  return sentences(
    `${countOf(links, "link")} between components${across}`,
    mostDependedOn &&
      `the most depended-on component is ${mostDependedOn.name}, with ${countOf(mostDependedOn.references, "reference")} to it`,
  )
}

export interface CouplingLeadInput {
  readonly components: number
  /** Components with a systemic risk of 7.5 or more, out of 10. */
  readonly overloaded: number
  /** The component with the highest systemic risk, 0–10. */
  readonly riskiest?: { readonly name: string; readonly risk: number } | undefined
}

/**
 * "None of the 5 components is overloaded. The riskiest is core, at 6.2 out of
 * 10." Undefined with no components, where the page's empty state says so.
 */
export function couplingLead({ components, overloaded, riskiest }: CouplingLeadInput): string | undefined {
  if (components === 0) return undefined
  const overload =
    overloaded > 0
      ? `${formatCount(overloaded)} of the ${countOf(components, "component")} ${overloaded === 1 ? "is" : "are"} overloaded`
      : components === 1
        ? "the one component is not overloaded"
        : `none of the ${formatCount(components)} components is overloaded`
  const risk =
    riskiest && components > 1
      ? `the riskiest is ${riskiest.name}, at ${riskiest.risk.toFixed(1)} out of 10`
      : undefined
  return sentences(overload, risk)
}

export interface ImpactLeadInput {
  readonly opportunities: number
  /** The opportunity with the highest impact score, 0–100. */
  readonly top?:
    | {
        readonly name: string
        /** What it is: a file, a unit or a component. */
        readonly kind?: string | undefined
        readonly score: number
        readonly action?: string | undefined
      }
    | undefined
}

/**
 * "15 impact opportunities. The biggest is the file report-datasets.ts, at 81
 * out of 100: break this file down, remove duplication, and trim local
 * complexity."
 * Where to start, with what to do there.
 */
export function impactLead({ opportunities, top }: ImpactLeadInput): string {
  if (opportunities === 0) return "No impact opportunities were found."
  if (top === undefined) return sentences(countOf(opportunities, "impact opportunity", "impact opportunities"))
  const name = top.name.split("/").pop() || top.name
  const where = `${top.kind ? `the ${top.kind} ` : ""}${name}, at ${Math.round(top.score)} out of 100`
  const action = top.action?.trim()
  const what = action ? `: ${midSentence(action)}` : ""
  return opportunities === 1
    ? sentences(`one impact opportunity: ${where}${what}`)
    : sentences(
        `${countOf(opportunities, "impact opportunity", "impact opportunities")}`,
        `the biggest is ${where}${what}`,
      )
}

export interface TopologyLeadInput {
  /** Pairs of contributors who changed the same files. */
  readonly pairs: number
  /** The people in those pairs. */
  readonly people: number
}

/**
 * "23 pairs of contributors change the same files, linking 12 people." No names:
 * the graph's people are addresses until a page shows them, and an address must
 * not reach a sentence. Undefined with no pairs, where the empty state says so.
 */
export function topologyLead({ pairs, people }: TopologyLeadInput): string | undefined {
  if (pairs === 0) return undefined
  return sentences(
    `${countOf(pairs, "pair")} of contributors ${pairs === 1 ? "changes" : "change"} the same files, linking ${countOf(people, "person", "people")}`,
  )
}

/** The pairs and people in a set of people-dependency edges. */
export function topologyCounts(
  edges: ReadonlyArray<{ readonly from: string; readonly to: string }>,
): TopologyLeadInput {
  const people = new Set(edges.flatMap((edge) => [edge.from, edge.to]))
  return { pairs: edges.length, people: people.size }
}

export interface ContributorDetailLeadInput {
  readonly commits: number
  readonly activeDays: number
  readonly firstCommitDate?: string | undefined
  readonly latestCommitDate?: string | undefined
  readonly commits30d: number
  readonly commits90d: number
}

/**
 * One contributor's work, without their name, which the heading gives: "541
 * commits on 68 days since 2 Aug 2022, 12 of them in the last 30 days", or for
 * someone who has stopped, "541 commits on 68 days, from 2 Aug 2022 to 14 Dec
 * 2025".
 */
export function contributorDetailLead({
  commits,
  activeDays,
  firstCommitDate,
  latestCommitDate,
  commits30d,
  commits90d,
}: ContributorDetailLeadInput): string {
  if (commits <= 0) return "No commits were found for this contributor."
  const first = formatDay(firstCommitDate)
  const latest = formatDay(latestCommitDate)
  const made = countOf(commits, "commit")
  if (first !== undefined && first === latest)
    return sentences(commits === 1 ? `${made}, on ${first}` : `${made}, all on ${first}`)
  const onDays = activeDays > 0 ? ` on ${countOf(activeDays, "day")}` : ""
  const since = first === undefined ? "" : ` since ${first}`
  const ofThem = (recent: number) => (recent >= commits ? "all of them" : `${formatCount(recent)} of them`)
  if (commits30d > 0) return sentences(`${made}${onDays}${since}, ${ofThem(commits30d)} in the last 30 days`)
  if (commits90d > 0) {
    return sentences(`${made}${onDays}${since}, ${ofThem(commits90d)} in the last 90 days and none in the last 30`)
  }
  const span = first !== undefined && latest !== undefined ? `, from ${first} to ${latest}` : ""
  return sentences(`${made}${onDays}${span}`)
}

/**
 * "TypeScript is 91% of the code. Test code is 29% the size of the main code:
 * 27,676 lines against 91,595." The language mix, then the test code beside it.
 */
export function overviewLead({
  extensions,
  mainLinesOfCode,
  testLinesOfCode,
}: {
  readonly extensions: ReadonlyArray<ExtensionLines>
  readonly mainLinesOfCode: number
  readonly testLinesOfCode: number
}): string {
  const mix = languageMixClause(extensions, mainLinesOfCode)
  const tests = metricsLead({ mainLinesOfCode, testLinesOfCode })
  return mix === undefined ? tests : `${sentences(mix)} ${tests}`
}

export interface Concern {
  readonly name: string
  readonly files: number
  readonly linesOfCode: number
}

/**
 * "5 features of interest. The biggest is logging, in 12 files with 8% of the
 * code." Undefined with none, where the page's empty state says so.
 */
export function concernsLead(concerns: ReadonlyArray<Concern>, mainLinesOfCode: number): string | undefined {
  if (concerns.length === 0) return undefined
  const biggest = concerns.reduce((max, concern) => (concern.linesOfCode > max.linesOfCode ? concern : max))
  const share = mainLinesOfCode > 0 ? ` with ${percentOf(biggest.linesOfCode, mainLinesOfCode)} of the code` : ""
  return concerns.length === 1
    ? sentences(`one feature of interest, ${biggest.name}, in ${countOf(biggest.files, "file")}${share}`)
    : sentences(
        countOf(concerns.length, "feature of interest", "features of interest"),
        `the biggest is ${biggest.name}, in ${countOf(biggest.files, "file")}${share}`,
      )
}
