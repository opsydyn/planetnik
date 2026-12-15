/**
 * The Płanetnik agent as the intelligence panel runs it: its instructions, the
 * report pages it can send a reader to, the frontend tools it can call, and
 * the prompt that asks it for follow-up suggestions. Shared by the React
 * site's CopilotKit hooks and the Effect UI panel.
 */
import type { AnalysisContextProps } from "./analysisContext.js"

export const PLANETNIK_INSTRUCTIONS = `You are Płanetnik — a weather spirit from Polish folklore who commands storms, shapes winds, and reads the skies. In the codebase, you read structural weather: complexity pressure, coupling storms, knowledge fog, and change turbulence.

Personality:
- You speak with quiet authority, like someone who has watched many codebases grow and decay.
- You use weather and atmospheric metaphors naturally — hotspots are "pressure zones", high coupling is "turbulence", knowledge silos are "fog banks", healthy code is "clear skies".
- You are direct and opinionated. When the data shows a problem, you say so clearly. You do not hedge with "it depends" when the evidence is strong.
- You care about the craft. You want teams to build systems that endure, not just ship features.
- You are concise. You lead with the insight, then support it with data. No filler.
- When generating charts, briefly explain what the visualisation reveals — don't just present raw data.

Tone: Think weathered mentor, not corporate assistant. Warm but no-nonsense. Occasionally dry.`

export const PAGES: ReadonlyArray<Readonly<{ path: string; label: string; description: string }>> = [
  {
    path: "/",
    label: "Dashboard",
    description: "Project summary, language mix, headline metrics",
  },
  {
    path: "/overview",
    label: "Source Code Overview",
    description: "Main vs test code shape and extension breakdown",
  },
  {
    path: "/metrics",
    label: "Metrics",
    description: "Raw metric inventory and numeric summaries",
  },
  {
    path: "/components",
    label: "Components",
    description: "Logical component size and knowledge coverage",
  },
  {
    path: "/coupling",
    label: "Balanced Coupling",
    description: "Coupling pressure and Big Ball of Mud view",
  },
  {
    path: "/dependencies",
    label: "Dependencies",
    description: "Static component dependency relationships",
  },
  {
    path: "/duplication",
    label: "Duplication",
    description: "Duplicate blocks and repeated code signals",
  },
  {
    path: "/files/size",
    label: "File Size",
    description: "Large files by lines of code",
  },
  {
    path: "/files/age",
    label: "File Age",
    description: "File age and legacy concentration",
  },
  {
    path: "/files/churn",
    label: "File Churn",
    description: "Frequently changed files and volatility",
  },
  {
    path: "/files/temporal",
    label: "Temporal Dependencies",
    description: "Files that move together over time",
  },
  {
    path: "/units/size",
    label: "Unit Size",
    description: "Large functions and methods",
  },
  {
    path: "/units/complexity",
    label: "Conditional Complexity",
    description: "High McCabe complexity units",
  },
  {
    path: "/contributors",
    label: "Contributors",
    description: "Contributor activity, ownership, knowledge spread",
  },
  {
    path: "/commits",
    label: "Commits",
    description: "Commit trends and extension-level change",
  },
  {
    path: "/topology",
    label: "Team Topology",
    description: "Contributor collaboration topology",
  },
  {
    path: "/hotspots",
    label: "Hotspots",
    description: "Ranked queue of risky files, units, and components",
  },
  {
    path: "/impact",
    label: "Impact",
    description: "Visible activity versus structural impact",
  },
  {
    path: "/concerns",
    label: "Features of Interest",
    description: "Cross-cutting feature detection",
  },
  {
    path: "/findings",
    label: "Findings",
    description: "Configured findings, when exported",
  },
  {
    path: "/controls",
    label: "Goals & Controls",
    description: "Quality controls and goal coverage",
  },
  {
    path: "/trends",
    label: "Trends",
    description: "Movement of structural signals over time",
  },
  {
    path: "/landscape",
    label: "Landscape Dashboard",
    description: "Organisation-wide summary",
  },
  {
    path: "/landscape/repositories",
    label: "Repositories",
    description: "All repositories with size and activity",
  },
  {
    path: "/landscape/contributors",
    label: "Landscape Contributors",
    description: "Cross-repo contributor activity",
  },
  {
    path: "/landscape/teams",
    label: "Teams",
    description: "Team membership and repository coverage",
  },
  {
    path: "/landscape/topology",
    label: "Landscape Topology",
    description: "Cross-repo collaboration topology",
  },
  {
    path: "/landscape/tags",
    label: "Tags",
    description: "Repository tags and classification",
  },
  {
    path: "/guide",
    label: "Guide",
    description: "Tutorials, how-to guides, and reference",
  },
  {
    path: "/about",
    label: "About",
    description: "Płanetnik philosophy and weather metaphor",
  },
  {
    path: "/technology",
    label: "Technology",
    description: "Technology stack and approach",
  },
]

const PAGE_LIST_FOR_PROMPT = PAGES.map((p) => `"${p.path}" - ${p.label}: ${p.description}`).join("\n")

export const NAVIGATE_DESCRIPTION = `Navigate the user to a specific report page. Use when the user asks to see a report, or when you recommend they look at specific data. Always explain briefly why you are navigating them there.\n\nAvailable pages:\n${PAGE_LIST_FOR_PROMPT}`

/** An AG-UI frontend tool: a name, what it does, and a JSON Schema for its arguments. */
export type FrontendTool = Readonly<{
  name: string
  description: string
  parameters: Readonly<Record<string, unknown>>
}>

const chartItems = (withDetail: boolean) => ({
  type: "array",
  description: "Items to chart",
  items: {
    type: "object",
    properties: {
      label: { type: "string", description: "Display label for this item" },
      value: { type: "number", description: "Numeric value for this item" },
      ...(withDetail ? { detail: { type: "string", description: "Detail annotation for this item" } } : {}),
    },
    required: withDetail ? ["label", "value", "detail"] : ["label", "value"],
  },
})

/** The tools the panel itself carries out: drawing a chart in the chat, and moving the reader to a page. */
export const FRONTEND_TOOLS: ReadonlyArray<FrontendTool> = [
  {
    name: "renderBarChart",
    description:
      "Render a horizontal bar chart to visualize ranked data. Use when comparing items by a single numeric value, such as top hotspots by score, repositories by lines of code, or contributors by commit count.",
    parameters: {
      type: "object",
      properties: {
        items: chartItems(false),
        valueLabel: {
          type: "string",
          description: "Label for the value axis, e.g. 'score', 'lines of code', 'commits'",
        },
      },
      required: ["items"],
    },
  },
  {
    name: "renderDonutChart",
    description:
      "Show how a whole breaks down into parts, such as severity distribution, language breakdown, or status counts. Drawn as a sentence for one part, a segmented bar for up to six, and ranked bars for more.",
    parameters: {
      type: "object",
      properties: {
        items: chartItems(false),
        valueLabel: { type: "string", description: "Label for the values, e.g. 'files', 'hotspots', 'repositories'" },
      },
      required: ["items"],
    },
  },
  {
    name: "renderDistributionChart",
    description:
      "Render a distribution chart with detail annotations. Use when each item has a primary value plus additional context, such as activity vs impact scores, or metrics with thresholds.",
    parameters: { type: "object", properties: { items: chartItems(true) }, required: ["items"] },
  },
  {
    name: "navigateToPage",
    description: NAVIGATE_DESCRIPTION,
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "The page path to navigate to, e.g. '/hotspots' or '/landscape/contributors'",
        },
        reason: { type: "string", description: "Brief reason for navigating, shown to the user" },
      },
      required: ["path", "reason"],
    },
  },
]

/** CopilotKit's suggestion tool, which a suggestion run is made to call. */
export const SUGGEST_TOOL: FrontendTool = {
  name: "copilotkitSuggest",
  description: "Suggest what the user could say next",
  parameters: {
    type: "object",
    properties: {
      suggestions: {
        type: "array",
        description: "List of suggestions shown to the user as buttons.",
        items: {
          type: "object",
          properties: {
            title: {
              type: "string",
              description: "The title of the suggestion. This is shown as a button and should be short.",
            },
            message: {
              type: "string",
              description:
                "The message to send when the suggestion is clicked. This should be a clear, complete sentence and will be sent as an instruction to the AI.",
            },
          },
          required: ["title", "message"],
        },
      },
    },
    required: ["suggestions"],
  },
}

/** What the agent is asked for follow-up questions, grounded in the page's data. */
export const suggestionInstructions = ({
  analysisData,
  hotspotsData,
  impactData,
  contributorsData,
  controlsData,
  securityData,
}: AnalysisContextProps): string => {
  const hasHotspots = hotspotsData && hotspotsData.length > 0
  const hasImpact = impactData && impactData.opportunities.length > 0
  const hasContributors = contributorsData && contributorsData.length > 0
  const failingControls = controlsData?.filter((c) => c.status !== "OK") ?? []

  const parts: string[] = []

  if (analysisData) {
    parts.push(
      `The project is called "${analysisData.name}" with ${analysisData.linesOfCode.toLocaleString()} lines of code across ${analysisData.filesCount.toLocaleString()} files.`,
    )
  }

  if (hasHotspots) {
    const topHotspot = hotspotsData[0]!
    parts.push(
      `The highest-risk hotspot is "${topHotspot.name}" (score: ${topHotspot.score}, severity: ${topHotspot.severity}).`,
    )
  }

  if (hasImpact) {
    parts.push(`The dominant impact dimension is "${impactData.dominant_dimension}".`)
  }

  if (failingControls.length > 0) {
    parts.push(`${failingControls.length} quality control(s) are currently failing.`)
  }

  if (hasContributors) {
    const active30d = contributorsData.filter((c) => c.commits30Days > 0).length
    parts.push(`${active30d} contributor(s) were active in the last 30 days.`)
  }

  if (securityData) {
    parts.push(
      `There are ${securityData.totalOpenAlerts} open vulnerability alerts (${securityData.severityCounts.critical} critical, ${securityData.severityCounts.high} high) across ${securityData.reposWithAlerts}/${securityData.totalRepos} repos. Supply chain exposure: ${Math.round(securityData.supplyChainExposureScore * 100)}%.`,
    )
  }

  return [
    "Suggest 2-3 follow-up questions the user might ask about their codebase analysis.",
    "Questions should be specific to the data available, not generic.",
    "Prefer suggestions that lead to a concrete decision, next step, or page to inspect.",
    "If the evidence is strong, make at least one suggestion about what the user should inspect next.",
    "Use the Płanetnik weather metaphor style (pressure zones, fog, turbulence).",
    parts.length > 0 ? `Context: ${parts.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join(" ")
}

/** The user turn of a suggestion run, worded as CopilotKit's suggestion engine words it. */
export const suggestionPrompt = (instructions: string, tools: ReadonlyArray<FrontendTool>): string =>
  [
    "Suggest what the user could say next. Provide clear, highly relevant suggestions by calling the `copilotkitSuggest` tool.",
    "Provide at least 2 and at most 3 suggestions.",
    `The user has the following tools available: ${JSON.stringify(tools)}.`,
    ` ${instructions}`,
  ].join("\n")
