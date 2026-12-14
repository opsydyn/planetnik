import { navigate } from "astro:transitions/client"
import { useCopilotAction } from "@copilotkit/react-core"
import { NAVIGATE_DESCRIPTION, PAGES } from "@planetnik/report-view-foldkit/intelligence/planetnikAgent"

export function useNavigationAction(basePath: string) {
  useCopilotAction({
    name: "navigateToPage",
    description: NAVIGATE_DESCRIPTION,
    parameters: [
      {
        name: "path",
        type: "string" as const,
        description: "The page path to navigate to, e.g. '/hotspots' or '/landscape/contributors'",
        required: true,
      },
      {
        name: "reason",
        type: "string" as const,
        description: "Brief reason for navigating, shown to the user",
        required: true,
      },
    ],
    handler: async ({ path }) => {
      const fullPath = `${basePath}${path}`
      await navigate(fullPath)
    },
    render: ({ args, status }) => {
      if (!args.path) return <div className="copilot-chart-status">Preparing navigation...</div>
      const page = PAGES.find((p) => p.path === args.path)
      const label = page?.label ?? args.path
      if (status === "complete") {
        return (
          <div className="copilot-nav-action copilot-nav-action--done">
            <span className="copilot-nav-icon">→</span>
            <span>
              Navigated to <strong>{label}</strong>
            </span>
          </div>
        )
      }
      return (
        <div className="copilot-nav-action">
          <span className="copilot-nav-icon">→</span>
          <a href={`${basePath}${args.path}`} className="copilot-nav-link">
            {label}
          </a>
          {args.reason && <span className="copilot-nav-reason">{args.reason}</span>}
        </div>
      )
    },
  })
}
