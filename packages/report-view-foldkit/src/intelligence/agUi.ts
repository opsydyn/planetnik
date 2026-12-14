/**
 * A small AG-UI client: the transcript of a chat with a CopilotKit runtime,
 * folded event by event from the run's server-sent events, and the requests
 * that start a run or ask for suggestions. Pure, so the panel's tests can play
 * a run without a server.
 */
import { Schema } from "effect"

import type { ContextEntry } from "./analysisContext.js"
import { type FrontendTool, SUGGEST_TOOL, suggestionPrompt } from "./planetnikAgent.js"

export const ToolCall = Schema.Struct({
  id: Schema.String,
  type: Schema.Literal("function"),
  function: Schema.Struct({ name: Schema.String, arguments: Schema.String }),
})
export type ToolCall = typeof ToolCall.Type

export const AgUiMessage = Schema.Union([
  Schema.Struct({ id: Schema.String, role: Schema.Literals(["user", "system", "developer"]), content: Schema.String }),
  Schema.Struct({
    id: Schema.String,
    role: Schema.Literal("assistant"),
    content: Schema.optionalKey(Schema.String),
    toolCalls: Schema.optionalKey(Schema.Array(ToolCall)),
  }),
  Schema.Struct({ id: Schema.String, role: Schema.Literal("tool"), toolCallId: Schema.String, content: Schema.String }),
])
export type AgUiMessage = typeof AgUiMessage.Type

type AgUiEvent = Readonly<Record<string, unknown>>

const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined)

const appendText = (messages: ReadonlyArray<AgUiMessage>, id: string, delta: string): ReadonlyArray<AgUiMessage> => {
  const index = messages.findIndex((message) => message.id === id)
  if (index === -1) return [...messages, { id, role: "assistant", content: delta }]
  return messages.map((message) =>
    message.id === id && message.role === "assistant"
      ? { ...message, content: (message.content ?? "") + delta }
      : message,
  )
}

const ownerOf = (messages: ReadonlyArray<AgUiMessage>, toolCallId: string): number =>
  messages.findIndex(
    (message) => message.role === "assistant" && (message.toolCalls ?? []).some((call) => call.id === toolCallId),
  )

const startToolCall = (
  messages: ReadonlyArray<AgUiMessage>,
  toolCallId: string,
  name: string,
  parentId: string | undefined,
  args = "",
): ReadonlyArray<AgUiMessage> => {
  const call: ToolCall = { id: toolCallId, type: "function", function: { name, arguments: args } }
  const parentIndex =
    parentId === undefined
      ? -1
      : messages.findIndex((message) => message.id === parentId && message.role === "assistant")
  if (parentIndex === -1) return [...messages, { id: parentId ?? toolCallId, role: "assistant", toolCalls: [call] }]
  return messages.map((message, index) =>
    index === parentIndex && message.role === "assistant"
      ? { ...message, toolCalls: [...(message.toolCalls ?? []), call] }
      : message,
  )
}

const appendArgs = (
  messages: ReadonlyArray<AgUiMessage>,
  toolCallId: string,
  delta: string,
): ReadonlyArray<AgUiMessage> =>
  messages.map((message) =>
    message.role === "assistant" && message.toolCalls !== undefined
      ? {
          ...message,
          toolCalls: message.toolCalls.map((call) =>
            call.id === toolCallId
              ? { ...call, function: { ...call.function, arguments: call.function.arguments + delta } }
              : call,
          ),
        }
      : message,
  )

/** The transcript after one AG-UI event. Events it does not use leave it as it is. */
export const applyEvent = (messages: ReadonlyArray<AgUiMessage>, event: AgUiEvent): ReadonlyArray<AgUiMessage> => {
  switch (event["type"]) {
    case "TEXT_MESSAGE_START": {
      const id = str(event["messageId"])
      if (id === undefined || messages.some((message) => message.id === id)) return messages
      return [...messages, { id, role: "assistant", content: "" }]
    }
    case "TEXT_MESSAGE_CONTENT":
    case "TEXT_MESSAGE_CHUNK": {
      const id = str(event["messageId"])
      const delta = str(event["delta"]) ?? ""
      return id === undefined ? messages : appendText(messages, id, delta)
    }
    case "TOOL_CALL_START": {
      const id = str(event["toolCallId"])
      const name = str(event["toolCallName"])
      if (id === undefined || name === undefined || ownerOf(messages, id) !== -1) return messages
      return startToolCall(messages, id, name, str(event["parentMessageId"]))
    }
    case "TOOL_CALL_ARGS": {
      const id = str(event["toolCallId"])
      return id === undefined ? messages : appendArgs(messages, id, str(event["delta"]) ?? "")
    }
    case "TOOL_CALL_CHUNK": {
      const id = str(event["toolCallId"])
      if (id === undefined) return messages
      const delta = str(event["delta"]) ?? ""
      if (ownerOf(messages, id) !== -1) return appendArgs(messages, id, delta)
      const name = str(event["toolCallName"])
      return name === undefined ? messages : startToolCall(messages, id, name, str(event["parentMessageId"]), delta)
    }
    case "TOOL_CALL_RESULT": {
      const toolCallId = str(event["toolCallId"])
      if (toolCallId === undefined) return messages
      const content = event["content"]
      const id = str(event["messageId"]) ?? `result-${toolCallId}`
      if (messages.some((message) => message.id === id)) return messages
      return [
        ...messages,
        { id, role: "tool", toolCallId, content: typeof content === "string" ? content : JSON.stringify(content) },
      ]
    }
    case "MESSAGES_SNAPSHOT":
      return Array.isArray(event["messages"]) ? (event["messages"] as ReadonlyArray<AgUiMessage>) : messages
    default:
      return messages
  }
}

/** The calls to the named tools that no tool message has answered yet: the panel's to carry out. */
export const unansweredToolCalls = (
  messages: ReadonlyArray<AgUiMessage>,
  toolNames: ReadonlyArray<string>,
): ReadonlyArray<ToolCall> => {
  const answered = new Set(messages.flatMap((message) => (message.role === "tool" ? [message.toolCallId] : [])))
  return messages.flatMap((message) =>
    message.role === "assistant"
      ? (message.toolCalls ?? []).filter((call) => toolNames.includes(call.function.name) && !answered.has(call.id))
      : [],
  )
}

/** A tool call's arguments as an object, or null while they are still streaming or are not an object. */
export const parseToolArgs = (json: string): Readonly<Record<string, unknown>> | null => {
  try {
    const value: unknown = JSON.parse(json)
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export const Suggestion = Schema.Struct({ title: Schema.String, message: Schema.String })
export type Suggestion = typeof Suggestion.Type

/** The whole suggestions a suggestion run produced. */
export const suggestionsFrom = (messages: ReadonlyArray<AgUiMessage>): ReadonlyArray<Suggestion> =>
  messages.flatMap((message) =>
    message.role === "assistant"
      ? (message.toolCalls ?? [])
          .filter((call) => call.function.name === SUGGEST_TOOL.name)
          .flatMap((call) => {
            const raw = parseToolArgs(call.function.arguments)?.["suggestions"]
            return Array.isArray(raw)
              ? raw.flatMap((entry: unknown) => {
                  const record = entry as Record<string, unknown> | null
                  const title = str(record?.["title"])
                  const text = str(record?.["message"])
                  return title === undefined || text === undefined ? [] : [{ title, message: text }]
                })
              : []
          })
      : [],
  )

type RunInput = Readonly<{
  threadId: string
  runId: string
  messages: ReadonlyArray<AgUiMessage>
  tools: ReadonlyArray<FrontendTool>
  context: ReadonlyArray<ContextEntry>
}>

/**
 * The body of a CopilotKit single-route `agent/run` request. The runtime's
 * agent drops a client's system messages but writes context entries into its
 * system prompt, so the instructions go first among the context.
 */
export const runRequest = ({ threadId, runId, messages, tools, context }: RunInput, instructions: string) => ({
  method: "agent/run",
  params: { agentId: "default" },
  body: {
    threadId,
    runId,
    messages,
    tools,
    context: [{ description: "Your role, voice and how to answer", value: instructions }, ...context],
    state: {},
    forwardedProps: {},
  },
})

/** The body of a CopilotKit single-route `agent/suggest` request, made to call the suggestion tool. */
export const suggestRequest = ({ threadId, runId, messages, tools, context }: RunInput, instructions: string) => ({
  method: "agent/suggest",
  params: { agentId: "default" },
  body: {
    threadId,
    runId,
    messages: [...messages, { id: `${runId}-suggest`, role: "user", content: suggestionPrompt(instructions, tools) }],
    tools: [SUGGEST_TOOL],
    context,
    state: {},
    forwardedProps: { toolChoice: { type: "function", function: { name: SUGGEST_TOOL.name } } },
  },
})
