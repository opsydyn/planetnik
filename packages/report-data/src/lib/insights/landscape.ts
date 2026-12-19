/**
 * Lead insights for a landscape's own pages: the portfolio across its
 * repositories. A repository's pages inside a landscape use `repository.ts`.
 */
import { languageMixClause, type ExtensionLines } from "./repository.js"
import { countOf, formatCount, formatDay, percentOf, sentences } from "./wording.js"

/** "2 of the 43 repositories", "both repositories", "all 5 repositories", "the one repository". */
function someOf(count: number, whole: number, singular: string, plural: string): string {
  if (count < whole) return `${formatCount(count)} of the ${formatCount(whole)} ${plural}`
  if (whole === 1) return `the one ${singular}`
  return whole === 2 ? `both ${plural}` : `all ${formatCount(whole)} ${plural}`
}

export interface PortfolioActivity {
  readonly repositories: number
  /** Repositories with a commit in the last 30 and 90 days. */
  readonly changed30d: number
  readonly changed90d: number
  /** The latest commit in any repository. */
  readonly latestCommitDate?: string | undefined
}

/**
 * How many repositories are still changing: "1 of the 43 repositories changed
 * in the last 30 days", "no repository changed in the last 30 days, but 3 did
 * in the last 90", "no repository has changed since 2 Jun 2026".
 */
export function portfolioActivityClause({
  repositories,
  changed30d,
  changed90d,
  latestCommitDate,
}: PortfolioActivity): string {
  if (changed30d > 0)
    return `${someOf(changed30d, repositories, "repository", "repositories")} changed in the last 30 days`
  if (changed90d > 0)
    return `no repository changed in the last 30 days, but ${formatCount(changed90d)} did in the last 90`
  const latest = formatDay(latestCommitDate)
  return latest ? `no repository has changed since ${latest}` : "no repository changed in the last 90 days"
}

export interface LandscapeDashboardLeadInput extends PortfolioActivity {
  readonly contributors: number
  readonly languages: ReadonlyArray<ExtensionLines>
  readonly totalLinesOfCode?: number | undefined
}

/**
 * "43 repositories and 68 contributors. TypeScript and JavaScript are 78% of
 * the code. No repository has changed since 2 Jun 2026."
 */
export function landscapeDashboardLead({
  contributors,
  languages,
  totalLinesOfCode,
  ...activity
}: LandscapeDashboardLeadInput): string {
  if (activity.repositories === 0) return "No repositories were analysed."
  return sentences(
    `${countOf(activity.repositories, "repository", "repositories")} and ${countOf(contributors, "contributor")}`,
    languageMixClause(languages, totalLinesOfCode),
    portfolioActivityClause(activity),
  )
}

export interface PortfolioRepository {
  readonly name: string
  readonly mainLinesOfCode: number
  readonly commits30d: number
  readonly commits90d: number
  readonly latestCommitDate?: string | null | undefined
}

/**
 * "The biggest of the 43 repositories is planetnik, with 23% of the main code.
 * No repository has changed since 2 Jun 2026."
 */
export function landscapeRepositoriesLead(repositories: ReadonlyArray<PortfolioRepository>): string {
  if (repositories.length === 0) return "No repositories were analysed."
  const total = repositories.reduce((sum, repository) => sum + repository.mainLinesOfCode, 0)
  const biggest = repositories.reduce((max, repository) =>
    repository.mainLinesOfCode > max.mainLinesOfCode ? repository : max,
  )
  const latest = repositories
    .map((repository) => repository.latestCommitDate)
    .filter((date): date is string => typeof date === "string" && date.length > 0)
    .sort()
    .at(-1)
  return sentences(
    repositories.length > 1 &&
      total > 0 &&
      `the biggest of the ${formatCount(repositories.length)} repositories is ${biggest.name}, with ${percentOf(biggest.mainLinesOfCode, total)} of the main code`,
    portfolioActivityClause({
      repositories: repositories.length,
      changed30d: repositories.filter((repository) => repository.commits30d > 0).length,
      changed90d: repositories.filter((repository) => repository.commits90d > 0).length,
      latestCommitDate: latest,
    }),
  )
}

export interface LandscapeContributorsLeadInput {
  readonly contributors: number
  /** Contributors with commits in more than one repository. */
  readonly multiRepository: number
  /** Contributors with a commit in the last 30 days. */
  readonly active30d: number
}

/**
 * "68 contributors, 12 of them in more than one repository. None has
 * committed in the last 30 days." Bots go unmentioned: they are counted only
 * when the configuration names them.
 */
export function landscapeContributorsLead({
  contributors,
  multiRepository,
  active30d,
}: LandscapeContributorsLeadInput): string {
  if (contributors === 0) return "No contributors: the analysis found no commit history."
  const reach =
    multiRepository > 0
      ? `${formatCount(multiRepository)} of them in more than one repository`
      : contributors === 1
        ? "in one repository"
        : "each in one repository"
  const recent =
    active30d === 0
      ? `${contributors === 1 ? "they have not" : "none has"} committed in the last 30 days`
      : `${formatCount(active30d)} ${active30d === 1 ? "has" : "have"} committed in the last 30 days`
  return sentences(`${countOf(contributors, "contributor")}, ${reach}`, recent)
}

export interface PortfolioContributorLeadInput {
  readonly commits: number
  readonly commits30d: number
  readonly commits90d: number
  readonly latestCommitDate?: string | null | undefined
  /** The repositories they committed to, with their commits in each. */
  readonly repositories: ReadonlyArray<{ readonly name: string; readonly commits: number }>
}

/**
 * One person across the landscape, without their name, which the heading
 * gives: "541 commits across 3 repositories, 92% of them in planetnik. None
 * since 14 Dec 2025."
 */
export function portfolioContributorLead({
  commits,
  commits30d,
  commits90d,
  latestCommitDate,
  repositories,
}: PortfolioContributorLeadInput): string {
  if (commits <= 0) return "No commits were found for this contributor."
  const top = repositories.reduce<(typeof repositories)[number] | undefined>(
    (max, repository) => (max === undefined || repository.commits > max.commits ? repository : max),
    undefined,
  )
  const made = countOf(commits, "commit")
  const where =
    repositories.length > 1 && top
      ? `${made} across ${countOf(repositories.length, "repository", "repositories")}, ${percentOf(top.commits, commits)} of them in ${top.name}`
      : top
        ? `${made}, all in ${top.name}`
        : made
  const latest = formatDay(latestCommitDate ?? undefined)
  const recent =
    commits30d > 0
      ? `${commits30d >= commits ? "all" : formatCount(commits30d)} of them in the last 30 days`
      : commits90d > 0
        ? `${formatCount(commits90d)} in the last 90 days and none in the last 30`
        : latest
          ? `none since ${latest}`
          : "none in the last 90 days"
  return sentences(where, recent)
}

/**
 * "12 tags in 3 groups. 5 of the 43 repositories have no tag." Or, with none,
 * "No tags are defined for this landscape."
 */
export function landscapeTagsLead({
  tags,
  groups,
  repositories,
  untagged,
}: {
  readonly tags: number
  readonly groups: number
  readonly repositories: number
  readonly untagged: number
}): string {
  if (tags === 0) return "No tags are defined for this landscape."
  const coverage =
    untagged === 0
      ? "every repository has at least one"
      : untagged >= repositories
        ? "no repository has one yet"
        : `${formatCount(untagged)} of the ${formatCount(repositories)} repositories ${untagged === 1 ? "has" : "have"} none`
  return sentences(`${countOf(tags, "tag")} in ${countOf(groups, "group")}`, coverage)
}

/**
 * "4 teams with 31 mapped members. The biggest is Platform, with 12 members."
 * Or, with none, "No teams are defined for this landscape."
 */
export function landscapeTeamsLead(
  teams: ReadonlyArray<{ readonly name: string; readonly memberCount: number }>,
): string {
  if (teams.length === 0) return "No teams are defined for this landscape."
  const members = teams.reduce((sum, team) => sum + team.memberCount, 0)
  const biggest = teams.reduce((max, team) => (team.memberCount > max.memberCount ? team : max))
  return sentences(
    `${countOf(teams.length, "team")} with ${countOf(members, "mapped member")}`,
    teams.length > 1 &&
      biggest.memberCount > 0 &&
      `the biggest is ${biggest.name}, with ${countOf(biggest.memberCount, "member")}`,
  )
}

export interface SecurityLeadInput {
  readonly totalAlerts: number
  readonly openAlerts: number
  readonly reposWithAlerts: number
  readonly totalRepos: number
  /** Critical alerts, open or closed. */
  readonly critical: number
}

/**
 * "29 dependency alerts across both repositories: 16 still open, 8 critical."
 * The severities count every alert, open or closed, so the sentence does not
 * call the critical ones open.
 */
export function securityLead({
  totalAlerts,
  openAlerts,
  reposWithAlerts,
  totalRepos,
  critical,
}: SecurityLeadInput): string {
  if (totalAlerts === 0) return "No dependency alerts were found."
  const where =
    totalRepos <= 1
      ? ""
      : reposWithAlerts < totalRepos
        ? ` in ${formatCount(reposWithAlerts)} of the ${formatCount(totalRepos)} repositories`
        : ` across ${someOf(reposWithAlerts, totalRepos, "repository", "repositories")}`
  const open = openAlerts > 0 ? `${formatCount(openAlerts)} still open` : "none still open"
  const severe = critical > 0 ? `, ${formatCount(critical)} critical` : ""
  return sentences(`${countOf(totalAlerts, "dependency alert")}${where}: ${open}${severe}`)
}
