/**
 * Płanetnik's intelligence panel: a floating button that opens a chat with
 * the CopilotKit runtime, grounded in the page's report data. It speaks the
 * runtime's AG-UI protocol directly, draws the agent's charts with the
 * package's own chart components, and moves the reader between pages when
 * the agent asks. The Effect UI port of the React `IntelligencePanel`, with
 * the same classes and styles, and no CopilotKit client.
 */
import { Cause, Effect, Schema, Stream } from "effect"
import { Sse } from "effect/encoding"
import { Command, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"

import { Distribution } from "../charts/distribution.js"
import { Donut } from "../charts/donut.js"
import { HorizontalBar } from "../charts/horizontalBar.js"
import {
  AgUiMessage,
  applyEvent,
  parseToolArgs,
  runRequest,
  Suggestion,
  suggestionsFrom,
  suggestRequest,
  type ToolCall,
  unansweredToolCalls,
} from "./agUi.js"
import { FRONTEND_TOOLS, PAGES, PLANETNIK_INSTRUCTIONS } from "./planetnikAgent.js"

const OPEN_STORAGE_KEY = "planetnik.intelligence.open"
const EXPANDED_STORAGE_KEY = "planetnik.intelligence.expanded"
/** How many times the agent may go on after the panel answers its tool calls, per question. */
const MAX_FOLLOW_UPS = 3
const ERROR_LABEL = "The weather station hit turbulence. Please try again."
const TOOL_NAMES = FRONTEND_TOOLS.map((tool) => tool.name)
/** The width charts are drawn at: the chat column's, so their labels keep the page's type size. */
const CHART_WIDTH = 360

const ContextEntry = Schema.Struct({ description: Schema.String, value: Schema.String })

export const Props = Schema.Struct({
  runtimeUrl: Schema.String,
  basePath: Schema.String,
  capabilities: Schema.Array(Schema.String),
  headerHint: Schema.String,
  placeholder: Schema.String,
  welcome: Schema.Array(Schema.String),
  context: Schema.Array(ContextEntry),
  suggestionInstructions: Schema.String,
})
export type Props = typeof Props.Type

const Run = Schema.Literals(["chat", "suggest"])
type Run = typeof Run.Type

export const Message = UiSchema.TaggedEnum({
  RestoredSession: { open: Schema.Boolean, expanded: Schema.Boolean, mac: Schema.Boolean, threadId: Schema.String },
  ToggledOpen: {},
  Closed: {},
  ToggledExpanded: {},
  EditedDraft: { value: Schema.String },
  Submitted: {},
  ClickedSuggestion: { message: Schema.String },
  ReceivedEvent: { run: Run, data: Schema.String },
  EndedRun: { run: Run },
  FailedRun: { run: Run, message: Schema.String },
  Settled: {},
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({
  open: Schema.Boolean,
  expanded: Schema.Boolean,
  shortcut: Schema.String,
  threadId: Schema.String,
  draft: Schema.String,
  messages: Schema.Array(AgUiMessage),
  runs: Schema.Number,
  followUps: Schema.Number,
  running: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  suggestions: Schema.Array(Suggestion),
  suggesting: Schema.NullOr(Schema.Array(AgUiMessage)),
})
export type Model = typeof Model.Type

const readFlag = (key: string): boolean => globalThis.sessionStorage?.getItem(key) === "true"

/** What this tab's session remembers of the panel, the platform's shortcut, and a fresh thread. */
export const RestoreSession = Command.make("RestoreSession", {}, () =>
  Effect.sync(() =>
    Message.RestoredSession({
      open: readFlag(OPEN_STORAGE_KEY),
      expanded: readFlag(EXPANDED_STORAGE_KEY),
      mac: /mac|iphone|ipad|ipod/i.test(globalThis.navigator?.userAgent ?? ""),
      threadId: globalThis.crypto.randomUUID(),
    }),
  ),
)

export const StoreSession = Command.make(
  "StoreSession",
  { args: { open: Schema.Boolean, expanded: Schema.Boolean } },
  ({ open, expanded }) =>
    Effect.sync(() => {
      globalThis.sessionStorage?.setItem(OPEN_STORAGE_KEY, String(open))
      globalThis.sessionStorage?.setItem(EXPANDED_STORAGE_KEY, String(expanded))
      return Message.Settled()
    }),
)

/** Follows a link to the page, so Astro's client router moves there as it does for a click. */
export const NavigateTo = Command.make("NavigateTo", { args: { href: Schema.String } }, ({ href }) =>
  Effect.sync(() => {
    const link = document.createElement("a")
    link.href = href
    link.hidden = true
    document.body.append(link)
    link.click()
    link.remove()
    return Message.Settled()
  }),
)

/** Posts a run to the runtime and streams back each AG-UI event it sends. */
export const RunAgent = Command.make(
  "RunAgent",
  { args: { url: Schema.String, run: Run, request: Schema.String }, stream: true },
  ({ url, run, request }) =>
    Stream.unwrap(
      Effect.tryPromise(() =>
        fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: request }),
      ).pipe(
        Effect.map((response): Stream.Stream<Message, unknown> =>
          response.ok && response.body !== null
            ? Stream.fromReadableStream({ evaluate: () => response.body!, onError: (error) => error }).pipe(
                Stream.decodeText,
                Stream.pipeThroughChannel(Sse.decode()),
                Stream.map((event) => Message.ReceivedEvent({ run, data: event.data })),
                Stream.concat(Stream.succeed(Message.EndedRun({ run }))),
              )
            : Stream.succeed(Message.FailedRun({ run, message: `The runtime answered ${response.status}.` })),
        ),
      ),
    ).pipe(
      Stream.catchCause((cause) =>
        Stream.succeed(Message.FailedRun({ run, message: Cause.pretty(cause).split("\n")[0] ?? "Request failed" })),
      ),
    ),
)

const PromptInput = Html.ref("IntelligencePrompt", "textarea")
const focusPrompt = HtmlCommand.Focus.make({ ref: PromptInput }).pipe(Command.asNoop)

const runIdOf = (model: Model): string => `${model.threadId}-run-${model.runs}`

const pageLabel = (path: string): string => PAGES.find((page) => page.path === path)?.label ?? path

export const IntelligencePanel = Html.component({
  name: "IntelligencePanel",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) =>
    $.set({
      open: false,
      expanded: false,
      shortcut: "Ctrl+I",
      threadId: "",
      draft: "",
      messages: [],
      runs: 0,
      followUps: 0,
      running: false,
      error: null,
      suggestions: [],
      suggesting: null,
    }).run(RestoreSession.make()),
  update: ($, message) => {
    const model = $.model
    const { props } = $

    const chatRun = (next: Model) => {
      const request = runRequest(
        {
          threadId: next.threadId,
          runId: runIdOf(next),
          messages: next.messages,
          tools: FRONTEND_TOOLS,
          context: props.context,
        },
        PLANETNIK_INSTRUCTIONS,
      )
      return $.set({ ...next, runs: next.runs + 1, running: true }).run(
        RunAgent.make({ url: props.runtimeUrl, run: "chat", request: JSON.stringify(request) }),
      )
    }

    const suggestionRun = (next: Model) => {
      if (next.threadId === "") return $.set(next)
      const request = suggestRequest(
        {
          threadId: `${next.threadId}-suggest`,
          runId: runIdOf(next),
          messages: next.messages,
          tools: FRONTEND_TOOLS,
          context: props.context,
        },
        props.suggestionInstructions,
      )
      return $.set({ ...next, runs: next.runs + 1, suggesting: [] }).run(
        RunAgent.make({ url: props.runtimeUrl, run: "suggest", request: JSON.stringify(request) }),
      )
    }

    const ask = (text: string) => {
      const content = text.trim()
      if (content === "" || model.running || model.threadId === "") return $.set(model)
      return chatRun({
        ...model,
        draft: "",
        error: null,
        followUps: 0,
        suggestions: [],
        suggesting: null,
        messages: [...model.messages, { id: `${model.threadId}-user-${model.runs}`, role: "user", content }],
      })
    }

    const opened = (open: boolean, expanded: boolean, next: Model) => {
      const stored = $.set({ ...next, open, expanded }).run(StoreSession.make({ open, expanded }))
      if (!open || model.open) return stored
      const focused = stored.run(focusPrompt)
      return next.messages.length === 0 && next.suggestions.length === 0 && next.suggesting === null
        ? suggestionRun({ ...next, open, expanded })
            .run(StoreSession.make({ open, expanded }))
            .run(focusPrompt)
        : focused
    }

    return Message.match(message, {
      RestoredSession: ({ open, expanded, mac, threadId }) => {
        const next = { ...model, expanded, threadId, shortcut: mac ? "⌘I" : "Ctrl+I" }
        return open ? suggestionRun({ ...next, open }).run(focusPrompt) : $.set(next)
      },
      ToggledOpen: () => opened(!model.open, model.expanded, model),
      Closed: () => opened(false, model.expanded, model),
      ToggledExpanded: () => opened(model.open, !model.expanded, model),
      EditedDraft: ({ value }) => $.set({ ...model, draft: value }),
      Submitted: () => ask(model.draft),
      ClickedSuggestion: ({ message: text }) => ask(text),
      ReceivedEvent: ({ run, data }) => {
        const event = parseToolArgs(data)
        if (event === null) return $.set(model)
        if (run === "suggest") return $.set({ ...model, suggesting: applyEvent(model.suggesting ?? [], event) })
        const error = event["type"] === "RUN_ERROR" ? String(event["message"] ?? ERROR_LABEL) : model.error
        return $.set({ ...model, error, messages: applyEvent(model.messages, event) })
      },
      EndedRun: ({ run }) => {
        if (run === "suggest")
          return $.set({ ...model, suggestions: suggestionsFrom(model.suggesting ?? []), suggesting: null })
        if (model.error !== null) return $.set({ ...model, running: false })

        const calls = unansweredToolCalls(model.messages, TOOL_NAMES)
        const navigations = calls.flatMap((call) => {
          const path = parseToolArgs(call.function.arguments)?.["path"]
          return call.function.name === "navigateToPage" && typeof path === "string" ? [path] : []
        })
        const answers = calls.map((call): AgUiMessage => {
          const path = parseToolArgs(call.function.arguments)?.["path"]
          const content =
            call.function.name === "navigateToPage"
              ? typeof path === "string"
                ? `Navigated to ${pageLabel(path)}`
                : "No page was given."
              : "Chart rendered."
          return { id: `answer-${call.id}`, role: "tool", toolCallId: call.id, content }
        })
        const next = { ...model, messages: [...model.messages, ...answers] }
        const moved = navigations.reduce(
          (step, path) => step.run(NavigateTo.make({ href: `${props.basePath}${path}` })),
          calls.length > 0 && model.followUps < MAX_FOLLOW_UPS
            ? chatRun({ ...next, followUps: model.followUps + 1 })
            : suggestionRun({ ...next, running: false }),
        )
        return moved
      },
      FailedRun: ({ run, message: reason }) =>
        run === "suggest" ? $.set({ ...model, suggesting: null }) : $.set({ ...model, running: false, error: reason }),
      Settled: () => $.set(model),
    })
  },
  subscriptions: ($) => [
    HtmlSubscription.shortcuts([
      { key: "i", mod: true, whileTyping: true, message: Message.ToggledOpen() },
      ...($.model.open ? [{ key: "Escape", whileTyping: true, message: Message.Closed() }] : []),
    ]),
  ],
  view: (h, model) => {
    const { capabilities, headerHint, placeholder, welcome, basePath } = h.props

    const icon = (size: number, d: string) =>
      h
        .el("svg")
        .attrs({
          xmlns: "http://www.w3.org/2000/svg",
          width: String(size),
          height: String(size),
          viewBox: "0 0 256 256",
          fill: "currentColor",
          "aria-hidden": "true",
          focusable: "false",
        })
        .children(h.el("path").attr("d", d))

    const bubble = (role: "user" | "assistant", ...content: ReadonlyArray<View.Input<Message>>) =>
      h.div.class(`intelligence-chat__message intelligence-chat__message--${role}`).children(...content)

    const answered = new Set(model.messages.flatMap((message) => (message.role === "tool" ? [message.toolCallId] : [])))

    const chartItems = (call: ToolCall, withDetail: boolean) => {
      const items = parseToolArgs(call.function.arguments)?.["items"]
      return Array.isArray(items)
        ? items.flatMap((item: unknown) => {
            const record = item as Record<string, unknown> | null
            const label = record?.["label"]
            const value = record?.["value"]
            const detail = record?.["detail"]
            if (typeof label !== "string" || typeof value !== "number") return []
            if (withDetail && typeof detail !== "string") return []
            return [{ label, value, detail: typeof detail === "string" ? detail : "" }]
          })
        : []
    }

    const toolView = (call: ToolCall) => {
      const args = parseToolArgs(call.function.arguments)
      const valueLabel = typeof args?.["valueLabel"] === "string" ? args["valueLabel"] : undefined
      const chart = (kind: string, draw: () => View.Input<Message>) =>
        args === null
          ? h.div.class("copilot-chart-status").children(`Gathering data for ${kind}...`)
          : h.div.class("copilot-chart").children(draw())

      switch (call.function.name) {
        case "renderBarChart":
          return chart("bar chart", () =>
            HorizontalBar(h, {
              key: call.id,
              props: {
                title: valueLabel ?? "Chart",
                width: CHART_WIDTH,
                rows: chartItems(call, false).map(({ label, value }) => ({ label, value })),
                ...(valueLabel === undefined ? {} : { valueLabel }),
              },
            }),
          )
        case "renderDonutChart":
          return chart("donut chart", () =>
            Donut(h, {
              key: call.id,
              props: {
                data: chartItems(call, false).map(({ label, value }) => ({ label, value })),
                ...(valueLabel === undefined ? {} : { valueLabel }),
              },
            }),
          )
        case "renderDistributionChart":
          return chart("distribution chart", () =>
            Distribution(h, { key: call.id, props: { data: chartItems(call, true), width: CHART_WIDTH } }),
          )
        case "navigateToPage": {
          const path = typeof args?.["path"] === "string" ? args["path"] : undefined
          const reason = typeof args?.["reason"] === "string" ? args["reason"] : undefined
          if (path === undefined) return h.div.class("copilot-chart-status").children("Preparing navigation...")
          return answered.has(call.id)
            ? h.div
                .class("copilot-nav-action copilot-nav-action--done")
                .children(
                  h.span.class("copilot-nav-icon").children("→"),
                  h.span.children("Navigated to ", h.strong.children(pageLabel(path))),
                )
            : h.div
                .class("copilot-nav-action")
                .children(
                  h.span.class("copilot-nav-icon").children("→"),
                  h.a.class("copilot-nav-link").attr("href", `${basePath}${path}`).children(pageLabel(path)),
                  reason === undefined ? null : h.span.class("copilot-nav-reason").children(reason),
                )
        }
        default:
          return null
      }
    }

    const paragraphs = (text: string) =>
      text
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter((block) => block !== "")
        .map((block) => h.p.children(block))

    const transcript = model.messages.flatMap((message) => {
      if (message.role === "user") return [bubble("user", h.p.children(message.content))]
      if (message.role !== "assistant") return []
      const text = message.content ?? ""
      const tools = (message.toolCalls ?? []).filter((call) => TOOL_NAMES.includes(call.function.name))
      if (text.trim() === "" && tools.length === 0) return []
      return [bubble("assistant", ...paragraphs(text), ...tools.map(toolView))]
    })

    const last = model.messages.at(-1)
    const thinking = model.running && (last === undefined || last.role !== "assistant" || (last.content ?? "") === "")

    const panelClass = [
      "intelligence-panel",
      model.open ? "intelligence-panel--open" : "",
      model.expanded ? "intelligence-panel--expanded" : "",
    ]
      .filter(Boolean)
      .join(" ")

    const action = (label: string, title: string, message: Message, child: View.Input<Message>, shortcut?: string) =>
      h.button
        .class("intelligence-panel-action")
        .attrs({
          type: "button",
          "aria-label": label,
          title,
          ...(shortcut === undefined ? {} : { "aria-keyshortcuts": shortcut }),
        })
        .on("click", message)
        .children(child)

    return h.div.class("intelligence-root").children(
      h.button
        .class(model.open ? "intelligence-fab intelligence-fab--hidden" : "intelligence-fab")
        .attrs({
          type: "button",
          "aria-label": "Ask Płanetnik",
          "aria-keyshortcuts": "Meta+I Control+I",
          title: `Ask Płanetnik (${model.shortcut})`,
        })
        .on("click", Message.ToggledOpen())
        .children(
          icon(
            24,
            "M128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.810,8,8,0,0,0-4-1.08,8.09,8.09,0,0,0-2.53.41L40,216l12.47-37.4a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Z",
          ),
        ),
      h.div
        .class(panelClass)
        .attrs({ role: "dialog", "aria-label": "Płanetnik", inert: model.open ? undefined : "" })
        .children(
          h.div
            .class("intelligence-panel-header")
            .children(
              h.div
                .class("intelligence-panel-brand")
                .children(
                  h.span.class("intelligence-panel-title").children("Płanetnik"),
                  h.span.class("intelligence-panel-subtitle").children(headerHint),
                ),
              h.div
                .class("intelligence-panel-actions")
                .children(
                  model.expanded
                    ? action(
                        "Shrink chat",
                        "Shrink",
                        Message.ToggledExpanded(),
                        icon(
                          16,
                          "M144,104V64a8,8,0,0,1,16,0V84.69l42.34-42.35a8,8,0,0,1,11.32,11.32L171.31,96H192a8,8,0,0,1,0,16H152A8,8,0,0,1,144,104ZM42.34,213.66,84.69,171.31V192a8,8,0,0,0,16,0V152a8,8,0,0,0-8-8H52a8,8,0,0,0,0,16H72.69L30.34,202.34a8,8,0,0,0,11.32,11.32Z",
                        ),
                      )
                    : action(
                        "Expand chat",
                        "Expand",
                        Message.ToggledExpanded(),
                        icon(
                          16,
                          "M216,48V88a8,8,0,0,1-16,0V67.31l-42.34,42.35a8,8,0,0,1-11.32-11.32L188.69,56H168a8,8,0,0,1,0-16h40A8,8,0,0,1,216,48ZM98.34,146.34,56,188.69V168a8,8,0,0,0-16,0v40a8,8,0,0,0,8,8H88a8,8,0,0,0,0-16H67.31l42.35-42.34a8,8,0,0,0-11.32-11.32Z",
                        ),
                      ),
                  action(
                    "Close chat",
                    "Close",
                    Message.Closed(),
                    icon(
                      20,
                      "M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z",
                    ),
                    "Escape",
                  ),
                ),
            ),
          capabilities.length > 0
            ? h.div
                .class("intelligence-panel-context")
                .children(
                  ...capabilities.map((capability) =>
                    h.span.class("intelligence-panel-context-pill").children(capability),
                  ),
                  h.span.class("intelligence-panel-shortcut").children(model.shortcut),
                )
            : null,
          h.div.class("intelligence-panel-body").children(
            h.div.class("intelligence-chat").children(
              h.div.class("intelligence-chat__scroll").children(
                h.div
                  .class("intelligence-chat__messages")
                  .attr("aria-live", "polite")
                  .children(
                    ...welcome.map((line) => bubble("assistant", h.p.children(line))),
                    ...transcript,
                    thinking ? h.div.class("copilot-chart-streaming").children("Reading the weather...") : null,
                    model.error === null
                      ? null
                      : h.div
                          .class("intelligence-chat__error")
                          .attrs({ role: "alert", title: model.error })
                          .children(ERROR_LABEL),
                  ),
              ),
              model.suggestions.length > 0
                ? h.div.class("intelligence-chat__suggestions").children(
                    ...model.suggestions.map((suggestion) =>
                      h.button
                        .class("intelligence-chat__suggestion")
                        .attrs({ type: "button", title: suggestion.message })
                        .on("click", Message.ClickedSuggestion({ message: suggestion.message }))
                        .children(suggestion.title),
                    ),
                  )
                : null,
              h.form
                .class("intelligence-chat__form")
                .on("submit", Message.Submitted(), { preventDefault: true })
                .children(
                  h.textarea
                    .ref(PromptInput)
                    .class("intelligence-chat__input")
                    .attrs({ placeholder, rows: "2", "aria-label": "Ask Płanetnik" })
                    .value(model.draft)
                    .on("input", ({ value }) => Message.EditedDraft({ value }))
                    .on("keydown", ({ key, shift }) => (key === "Enter" && !shift ? Message.Submitted() : undefined), {
                      preventDefault: true,
                    }),
                  h.button
                    .class("intelligence-chat__send")
                    .attrs({ type: "submit", "aria-label": "Send" })
                    .attrs({ disabled: model.running || model.draft.trim() === "" ? "" : undefined })
                    .children("Send"),
                ),
            ),
          ),
        ),
    )
  },
})
