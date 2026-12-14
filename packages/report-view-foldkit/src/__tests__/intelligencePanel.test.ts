import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import {
  IntelligencePanel,
  type Message as MessageType,
  Message,
  NavigateTo,
  type Props,
  RestoreSession,
  RunAgent,
  StoreSession,
} from "../intelligence/intelligencePanel.js"
import { serverRender } from "./serverRender.js"

const props: Props = {
  runtimeUrl: "http://localhost:4111/api/copilotkit",
  basePath: "/planetnik",
  capabilities: ["Overview", "Hotspots"],
  headerHint: "Grounded in overview and hotspots",
  placeholder: "Ask about overview and hotspots, or where to look next...",
  welcome: ["I can read planetnik's structural weather.", "Try asking: “Take me to hotspots.”"],
  context: [{ description: "Project analysis summary", value: '{"name":"planetnik"}' }],
  suggestionInstructions: "Suggest 2-3 follow-up questions.",
}

type Steps = Story.Steps<typeof IntelligencePanel>

/** A story without the end check: each test checks the runs it cares about, and others may stay open. */
const story = (run: (s: Steps) => unknown): void => {
  run(Story.start(IntelligencePanel, props))
}

/** Lets the work already started go on in the background, as it would while the reader keeps typing. */
const kept = (s: Steps): Steps => s.current.pending.reduce((step, pending) => step.keepPending(pending.command), s)

/** Sends a message the way the reader does: whatever is running keeps running. */
const say = (s: Steps, message: MessageType): Steps => kept(s).send(message)

const restored = (s: Steps, open = false) =>
  s.resolve(RestoreSession, Message.RestoredSession({ open, expanded: false, mac: true, threadId: "t1" }))

const event = (run: "chat" | "suggest", data: Record<string, unknown>) =>
  Message.ReceivedEvent({ run, data: JSON.stringify(data) })

/** The request body of the latest run the panel started. */
const lastRequest = (s: Steps) => {
  const runs = s.current.pending.filter((pending) => pending.command.name === "RunAgent")
  const args = runs.at(-1)?.command.args as { request: string; run: string } | undefined
  return args === undefined ? undefined : { run: args.run, ...JSON.parse(args.request) }
}

const asked = (s: Steps, text: string) => say(say(s, Message.EditedDraft({ value: text })), Message.Submitted())

const replied = (s: Steps, text: string) =>
  s
    .next(RunAgent, event("chat", { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" }))
    .next(RunAgent, event("chat", { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: text }))
    .next(RunAgent, Message.EndedRun({ run: "chat" }))
    .end(RunAgent)

describe("intelligence panel, session", () => {
  test("restores whether it was open and which shortcut the platform uses", () => {
    story((s) => {
      const after = restored(s.expectExact(RestoreSession.make()), true)
      expect(after.model).toMatchObject({ open: true, shortcut: "⌘I", threadId: "t1" })
      return after
    })
  })

  test("remembers being opened, closed and expanded", () => {
    story((s) => {
      const opened = say(restored(s), Message.ToggledOpen())
      expect(opened.model.open).toBe(true)
      opened.expectHas(StoreSession.make({ open: true, expanded: false }))
      const expanded = say(opened, Message.ToggledExpanded())
      expanded.expectHas(StoreSession.make({ open: true, expanded: true }))
      expect(say(expanded, Message.Closed()).model.open).toBe(false)
    })
  })
})

describe("intelligence panel, chat", () => {
  test("sends the question with the page's context, the tools and the instructions", () => {
    story((s) => {
      const sent = asked(restored(s), "Where is the pressure?")
      expect(sent.model).toMatchObject({ draft: "", running: true })
      const request = lastRequest(sent)
      expect(request.method).toBe("agent/run")
      expect(request.body.threadId).toBe("t1")
      // The runtime drops a client's system messages, so the persona travels as the first context entry.
      expect(request.body.messages).toEqual([
        expect.objectContaining({ role: "user", content: "Where is the pressure?" }),
      ])
      expect(request.body.context[0].value).toStartWith("You are Płanetnik")
      expect(request.body.context.slice(1)).toEqual(props.context)
      expect(request.body.tools.map((tool: { name: string }) => tool.name)).toEqual([
        "renderBarChart",
        "renderDonutChart",
        "renderDistributionChart",
        "navigateToPage",
      ])
    })
  })

  test("ignores an empty question", () => {
    story((s) => expect(asked(restored(s), "   ").model.running).toBe(false))
  })

  test("ignores a second question while the first runs", () => {
    story((s) => {
      const busy = asked(asked(restored(s), "first"), "second")
      expect(busy.model.messages.filter((message) => message.role === "user")).toHaveLength(1)
    })
  })

  test("streams the answer in, then asks for suggestions grounded in the page", () => {
    story((s) => {
      const answered = replied(asked(restored(s), "How is the weather?"), "Clear skies.")
      expect(answered.model.running).toBe(false)
      expect(answered.model.messages.at(-1)).toEqual({ id: "a1", role: "assistant", content: "Clear skies." })
      const request = lastRequest(answered)
      expect(request.method).toBe("agent/suggest")
      expect(request.body.messages.at(-1).content).toContain("Suggest 2-3 follow-up questions.")
      expect(request.body.forwardedProps.toolChoice.function.name).toBe("copilotkitSuggest")
    })
  })

  test("offers the suggestions it gets back, and a suggestion asks its question", () => {
    story((s) => {
      const suggested = replied(asked(restored(s), "hi"), "hello")
        .next(
          RunAgent,
          event("suggest", {
            type: "TOOL_CALL_START",
            toolCallId: "s1",
            toolCallName: "copilotkitSuggest",
          }),
        )
        .next(
          RunAgent,
          event("suggest", {
            type: "TOOL_CALL_ARGS",
            toolCallId: "s1",
            delta: JSON.stringify({ suggestions: [{ title: "Fog", message: "Where is the knowledge fog?" }] }),
          }),
        )
        .next(RunAgent, Message.EndedRun({ run: "suggest" }))
        .end(RunAgent)
      expect(suggested.model.suggestions).toEqual([{ title: "Fog", message: "Where is the knowledge fog?" }])
      const clicked = say(suggested, Message.ClickedSuggestion({ message: "Where is the knowledge fog?" }))
      expect(clicked.model.suggestions).toEqual([])
      expect(lastRequest(clicked).body.messages.at(-1).content).toBe("Where is the knowledge fog?")
    })
  })

  test("carries out a navigation call, answers it, and lets the agent go on", () => {
    story((s) => {
      const navigated = asked(restored(s), "Take me to hotspots.")
        .next(RunAgent, event("chat", { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "navigateToPage" }))
        .next(
          RunAgent,
          event("chat", {
            type: "TOOL_CALL_ARGS",
            toolCallId: "c1",
            delta: '{"path":"/hotspots","reason":"worst pressure"}',
          }),
        )
        .next(RunAgent, Message.EndedRun({ run: "chat" }))
        .end(RunAgent)
      navigated.expectHas(NavigateTo.make({ href: "/planetnik/hotspots" }))
      expect(navigated.model.messages.at(-1)).toMatchObject({
        role: "tool",
        toolCallId: "c1",
        content: "Navigated to Hotspots",
      })
      expect(navigated.model.running).toBe(true)
      expect(lastRequest(navigated).body.messages.at(-1)).toMatchObject({ role: "tool", toolCallId: "c1" })
    })
  })

  test("says when the run fails, and is ready for another question", () => {
    story((s) => {
      const failed = asked(restored(s), "hi")
        .next(RunAgent, event("chat", { type: "RUN_ERROR", message: "No API key" }))
        .next(RunAgent, Message.EndedRun({ run: "chat" }))
        .end(RunAgent)
      expect(failed.model).toMatchObject({ running: false, error: "No API key" })
      expect(asked(failed, "again").model).toMatchObject({ running: true, error: null })
    })
  })
})

describe("intelligence panel, server-rendered", () => {
  test("renders the button, the header, the capability pills and the welcome", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(IntelligencePanel, props))
    expect(html).toContain('aria-label="Ask Płanetnik"')
    expect(html).toContain('title="Ask Płanetnik (Ctrl+I)"')
    expect(html).toContain('<span class="intelligence-panel-subtitle">Grounded in overview and hotspots</span>')
    expect(html).toContain('<span class="intelligence-panel-context-pill">Hotspots</span>')
    expect(html).toContain("I can read planetnik's structural weather.")
    expect(html).toContain(`placeholder="${props.placeholder}"`)
  })
})
