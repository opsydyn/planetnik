/**
 * What the intelligence panel tells the agent about the report it sits on:
 * the page data the loader gathers, and the context entries made from it.
 * Shared by the React site's CopilotKit hooks and the Effect UI panel.
 */

export interface AnalysisSummary {
  name: string
  description?: string
  filesCount: number
  linesOfCode: number
  duplication?: {
    percentage: number
    cleanedLinesOfCode: number
    duplicatedLinesOfCode: number
  }
}

export interface HotspotItem {
  name: string
  kind: string
  score: number
  severity: string
  dominantDimension: string
  suggestedAction?: string
  reasons: string[]
}

export interface ImpactSummary {
  overall_score: number
  dominant_dimension: string
  dimensions: Record<string, number>
  opportunities: Array<{
    name: string
    kind: string
    impact_score: number
    dominant_dimension: string
    suggested_action: string
  }>
}

export interface ContributorItem {
  email: string
  commitsAllTime: number
  commits30Days: number
  commits90Days: number
  firstCommit?: string
  lastCommit?: string
}

export interface ControlItem {
  goal: string
  metricId: string
  metricValue: number
  desiredRange: string
  status: string
}

export interface SecuritySummary {
  totalAlerts: number
  totalOpenAlerts: number
  reposWithAlerts: number
  totalRepos: number
  severityCounts: {
    critical: number
    high: number
    medium: number
    low: number
  }
  meanTimeToResolveDays: number | null
  supplyChainExposureScore: number
  sharedVulnerablePackages: Array<{
    name: string
    ecosystem: string
    severity: string
    affectedRepos: string[]
  }>
  repoHealth: Array<{
    repo: string
    openAlerts: number
    critical: number
    high: number
  }>
}

export interface AnalysisContextProps {
  analysisData: AnalysisSummary | null
  hotspotsData: HotspotItem[] | null
  impactData: ImpactSummary | null
  contributorsData: ContributorItem[] | null
  controlsData: ControlItem[] | null
  securityData: SecuritySummary | null
}

type ContextKey = keyof AnalysisContextProps

/** How each piece of report data is described to the agent, as the React panel's readables described it. */
export const CONTEXT_DESCRIPTIONS: Readonly<Record<ContextKey, string>> = {
  analysisData:
    "Project analysis summary: name, total lines of code, file count, and duplication statistics. Use this to answer general questions about the project size and health.",
  hotspotsData:
    "Top code hotspots ranked by structural risk. Each hotspot has a score, severity, dominant risk dimension (structuralRisk, changePressure, coordinationCost, knowledgeRisk), suggested action, and reasons. Use this to identify the riskiest areas of the codebase.",
  impactData:
    "Structural impact analysis with overall score, dimension scores (complexity_reduction, boundary_shaping, knowledge_spread, coordination_relief, change_enablement), and top opportunities for high-leverage work. Use this to advise on where engineering effort has the most architectural value.",
  contributorsData:
    "Contributors list with commit counts across time windows (all-time, 30 days, 90 days) and first/last commit dates. Use this to understand team composition, activity patterns, and knowledge distribution.",
  controlsData:
    "Quality goals and controls with metric values, desired ranges, and pass/fail status. Use this to assess whether the project is meeting its quality targets.",
  securityData:
    "Dependency security summary from Dependabot: total and open vulnerability alerts, severity breakdown (critical/high/medium/low), repos with alerts, mean time to resolve, supply chain exposure score (0-1), shared vulnerable packages across repos, and per-repo alert counts. Use this to answer questions about dependency vulnerabilities, security posture, and supply chain risk.",
}

/** An AG-UI context entry: a description and its value, as JSON. */
export type ContextEntry = Readonly<{ description: string; value: string }>

/** The report data the page has, as context entries for an agent run. */
export const contextEntries = (props: AnalysisContextProps): ReadonlyArray<ContextEntry> =>
  (Object.keys(CONTEXT_DESCRIPTIONS) as ReadonlyArray<ContextKey>).flatMap((key) =>
    props[key] === null ? [] : [{ description: CONTEXT_DESCRIPTIONS[key], value: JSON.stringify(props[key]) }],
  )
