import { useCopilotChatSuggestions } from "@copilotkit/react-core"
import type { AnalysisContextProps } from "@planetnik/report-view-foldkit/intelligence/analysisContext"
import { suggestionInstructions } from "@planetnik/report-view-foldkit/intelligence/planetnikAgent"

export function useSuggestions({
  analysisData,
  hotspotsData,
  impactData,
  contributorsData,
  controlsData,
  securityData,
}: AnalysisContextProps) {
  const instructions = suggestionInstructions({
    analysisData,
    hotspotsData,
    impactData,
    contributorsData,
    controlsData,
    securityData,
  })

  useCopilotChatSuggestions(
    {
      instructions,
      minSuggestions: 2,
      maxSuggestions: 3,
      available: "always",
    },
    [analysisData, hotspotsData, impactData, contributorsData, controlsData, securityData],
  )
}
