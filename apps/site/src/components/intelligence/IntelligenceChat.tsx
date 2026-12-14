import { CopilotKit } from "@copilotkit/react-core"
import { CopilotChat } from "@copilotkit/react-ui"
import "@copilotkit/react-ui/styles.css"
import "@planetnik/report-view-foldkit/styles/intelligenceChat.css"
import { PLANETNIK_INSTRUCTIONS } from "@planetnik/report-view-foldkit/intelligence/planetnikAgent"
import {
  buildIntelligenceCapabilities,
  buildIntelligencePromptPlaceholder,
  buildIntelligenceWelcomeMessages,
} from "@planetnik/report-view-foldkit/intelligence/intelligenceUx"
import { type AnalysisContextProps, useAnalysisContext } from "./useAnalysisContext"
import { useChartActions } from "./useChartActions"
import { useNavigationAction } from "./useNavigationAction"
import { useSuggestions } from "./useSuggestions"

interface Props extends AnalysisContextProps {
  runtimeUrl: string
  basePath?: string
  isLandscape?: boolean
}

interface InnerProps extends AnalysisContextProps {
  basePath: string
  isLandscape: boolean
}

function IntelligenceChatInner({ basePath, isLandscape, ...props }: InnerProps) {
  useAnalysisContext(props)
  useChartActions()
  useNavigationAction(basePath)
  useSuggestions(props)

  const capabilities = buildIntelligenceCapabilities(props, isLandscape)
  const placeholder = buildIntelligencePromptPlaceholder(capabilities)
  const initialMessages = buildIntelligenceWelcomeMessages(props, isLandscape)

  return (
    <CopilotChat
      className="planetnik-chat"
      instructions={PLANETNIK_INSTRUCTIONS}
      labels={{
        title: "Płanetnik",
        placeholder,
        initial: initialMessages,
        error: "The weather station hit turbulence. Please try again.",
        stopGenerating: "Stop response",
        regenerateResponse: "Try another forecast",
        copyToClipboard: "Copy answer",
        thumbsUp: "Helpful",
        thumbsDown: "Needs work",
        copied: "Copied answer",
      }}
    />
  )
}

export default function IntelligenceChat({ runtimeUrl, basePath = "", isLandscape = false, ...dataProps }: Props) {
  if (!runtimeUrl) {
    return (
      <div className="intelligence-unconfigured">
        <p>Intelligence is not configured for this deployment.</p>
        <p>
          Set <code>PUBLIC_COPILOT_RUNTIME_URL</code> to enable AI-powered analysis.
        </p>
      </div>
    )
  }

  return (
    <CopilotKit runtimeUrl={runtimeUrl} showDevConsole={false}>
      <IntelligenceChatInner basePath={basePath} isLandscape={isLandscape} {...dataProps} />
    </CopilotKit>
  )
}
