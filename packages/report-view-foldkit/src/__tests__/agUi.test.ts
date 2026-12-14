import { describe, expect, test } from "bun:test"

import {
  type AgUiMessage,
  applyEvent,
  parseToolArgs,
  suggestionsFrom,
  unansweredToolCalls,
} from "../intelligence/agUi.js"

const user = (id: string, content: string): AgUiMessage => ({ id, role: "user", content })

const play = (events: ReadonlyArray<Record<string, unknown>>, start: ReadonlyArray<AgUiMessage> = []) =>
  events.reduce<ReadonlyArray<AgUiMessage>>((messages, event) => applyEvent(messages, event), start)

describe("AG-UI transcript", () => {
  test("streams an assistant message from its start, deltas and end", () => {
    const messages = play(
      [
        { type: "RUN_STARTED", threadId: "t", runId: "r" },
        { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Clear " },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "skies." },
        { type: "TEXT_MESSAGE_END", messageId: "a1" },
        { type: "RUN_FINISHED", threadId: "t", runId: "r" },
      ],
      [user("u1", "How is the weather?")],
    )
    expect(messages).toEqual([
      user("u1", "How is the weather?"),
      { id: "a1", role: "assistant", content: "Clear skies." },
    ])
  })

  test("a chunk event starts its message if need be", () => {
    const messages = play([
      { type: "TEXT_MESSAGE_CHUNK", messageId: "a1", delta: "Fog " },
      { type: "TEXT_MESSAGE_CHUNK", messageId: "a1", delta: "lifting." },
    ])
    expect(messages).toEqual([{ id: "a1", role: "assistant", content: "Fog lifting." }])
  })

  test("gathers a tool call's arguments under its parent message, and records its result", () => {
    const messages = play([
      { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Charting." },
      { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "renderBarChart", parentMessageId: "a1" },
      { type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: '{"items":[{"label":"a",' },
      { type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: '"value":3}]}' },
      { type: "TOOL_CALL_END", toolCallId: "c1" },
      { type: "TOOL_CALL_RESULT", messageId: "m2", toolCallId: "c1", content: "done" },
    ])
    expect(messages).toEqual([
      {
        id: "a1",
        role: "assistant",
        content: "Charting.",
        toolCalls: [
          {
            id: "c1",
            type: "function",
            function: { name: "renderBarChart", arguments: '{"items":[{"label":"a","value":3}]}' },
          },
        ],
      },
      { id: "m2", role: "tool", toolCallId: "c1", content: "done" },
    ])
  })

  test("a tool call with no parent gets an assistant message of its own", () => {
    const messages = play([
      { type: "TOOL_CALL_CHUNK", toolCallId: "c1", toolCallName: "navigateToPage", delta: '{"path":' },
      { type: "TOOL_CALL_CHUNK", toolCallId: "c1", delta: '"/hotspots"}' },
    ])
    expect(messages).toEqual([
      {
        id: "c1",
        role: "assistant",
        toolCalls: [
          { id: "c1", type: "function", function: { name: "navigateToPage", arguments: '{"path":"/hotspots"}' } },
        ],
      },
    ])
  })

  test("a snapshot replaces the transcript, and events it does not know leave it alone", () => {
    const snapshot = [user("u1", "hi"), { id: "a1", role: "assistant" as const, content: "hello" }]
    expect(
      play([
        { type: "MESSAGES_SNAPSHOT", messages: snapshot },
        { type: "STATE_SNAPSHOT", snapshot: {} },
      ]),
    ).toEqual(snapshot)
  })
})

describe("frontend tool calls", () => {
  const calling = (name: string, id: string): AgUiMessage => ({
    id: `a-${id}`,
    role: "assistant",
    toolCalls: [{ id, type: "function", function: { name, arguments: "{}" } }],
  })

  test("are the panel's to answer until a tool message answers them", () => {
    const messages = [
      calling("renderBarChart", "c1"),
      calling("searchHotspots", "c2"),
      calling("navigateToPage", "c3"),
      { id: "t3", role: "tool" as const, toolCallId: "c3", content: "ok" },
    ]
    expect(unansweredToolCalls(messages, ["renderBarChart", "navigateToPage"]).map((call) => call.id)).toEqual(["c1"])
  })

  test("parse their arguments once they are whole, and not before", () => {
    expect(parseToolArgs('{"path":"/hotspots"}')).toEqual({ path: "/hotspots" })
    expect(parseToolArgs('{"path":"/hot')).toBeNull()
    expect(parseToolArgs("[1]")).toBeNull()
  })
})

describe("suggestions", () => {
  test("come from the suggestion tool's arguments, keeping only whole ones", () => {
    const messages: ReadonlyArray<AgUiMessage> = [
      {
        id: "a1",
        role: "assistant",
        toolCalls: [
          {
            id: "c1",
            type: "function",
            function: {
              name: "copilotkitSuggest",
              arguments: JSON.stringify({
                suggestions: [{ title: "Pressure", message: "Where is the pressure?" }, { title: "Broken" }],
              }),
            },
          },
        ],
      },
    ]
    expect(suggestionsFrom(messages)).toEqual([{ title: "Pressure", message: "Where is the pressure?" }])
  })
})
