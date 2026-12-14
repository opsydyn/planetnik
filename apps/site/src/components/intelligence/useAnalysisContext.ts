import { useCopilotReadable } from "@copilotkit/react-core"
import {
  type AnalysisContextProps,
  CONTEXT_DESCRIPTIONS,
} from "@planetnik/report-view-foldkit/intelligence/analysisContext"

export type {
  AnalysisContextProps,
  AnalysisSummary,
  ContributorItem,
  ControlItem,
  HotspotItem,
  ImpactSummary,
  SecuritySummary,
} from "@planetnik/report-view-foldkit/intelligence/analysisContext"

export function useAnalysisContext({
  analysisData,
  hotspotsData,
  impactData,
  contributorsData,
  controlsData,
  securityData,
}: AnalysisContextProps) {
  useCopilotReadable({
    description: CONTEXT_DESCRIPTIONS.analysisData,
    value: analysisData,
  })

  useCopilotReadable({
    description: CONTEXT_DESCRIPTIONS.hotspotsData,
    value: hotspotsData,
  })

  useCopilotReadable({
    description: CONTEXT_DESCRIPTIONS.impactData,
    value: impactData,
  })

  useCopilotReadable({
    description: CONTEXT_DESCRIPTIONS.contributorsData,
    value: contributorsData,
  })

  useCopilotReadable({
    description: CONTEXT_DESCRIPTIONS.controlsData,
    value: controlsData,
  })

  useCopilotReadable({
    description: CONTEXT_DESCRIPTIONS.securityData,
    value: securityData,
  })
}
