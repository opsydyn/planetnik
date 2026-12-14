import { describe, expect, test } from "bun:test"
import type { ReactElement, ReactNode } from "react"
import { tryFocusCodeCityRenderer, tryResetCodeCityRenderer } from "../CodeCityCanvas.js"
import { CodeCityStoryRail } from "../CodeCityStoryRail.js"
import {
  isCodeCityResetShortcut,
  reduceCodeCityStoryViewState,
  resolveCodeCityResetViewResult,
  resolveCodeCitySelectionFocusResult,
  resolveCodeCityStoryCompletionAction,
  resolveCodeCityStoryFocusAction,
} from "../CodeCityView.js"
import type { CodeCityStory, CodeCityStoryEvent } from "@planetnik/report-view-foldkit/codeCity/story"

type ButtonProps = {
  readonly children?: ReactNode
  readonly disabled?: boolean
  readonly onClick?: () => void
}

const storyFixture = (): CodeCityStory => ({
  audience: "onboarding",
  steps: [
    {
      id: "orient",
      title: "Orient the city",
      body: "Districts are bounded contexts.",
      target: null,
      relatedDistrictId: null,
      evidence: [],
      availability: "available",
      unavailableReason: null,
    },
    {
      id: "name",
      title: "Name a district",
      body: "The application district is canonical.",
      target: { kind: "district", id: "district:app" },
      relatedDistrictId: null,
      evidence: [],
      availability: "available",
      unavailableReason: null,
    },
    {
      id: "connect",
      title: "Connect the city",
      body: "No supported relationship is present.",
      target: null,
      relatedDistrictId: null,
      evidence: [],
      availability: "unavailable",
      unavailableReason: "No resolved district relationship is available in the canonical model.",
    },
    {
      id: "prove",
      title: "Prove the explanation",
      body: "Follow the canonical evidence.",
      target: { kind: "district", id: "district:app" },
      relatedDistrictId: null,
      evidence: [{ label: "District: district:app", href: "/topology#app" }],
      availability: "available",
      unavailableReason: null,
    },
  ],
})

const textContent = (node: ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (node === null || node === undefined || typeof node === "boolean") return ""
  if (Array.isArray(node)) return node.map(textContent).join("")
  const element = node as ReactElement<{ readonly children?: ReactNode }>
  return textContent(element.props.children)
}

const findButton = (node: ReactNode, label: string): ReactElement<ButtonProps> => {
  if (node === null || node === undefined || typeof node !== "object") {
    throw new Error(`Could not find ${label} button`)
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      try {
        return findButton(child, label)
      } catch {
        // Continue searching sibling elements.
      }
    }
    throw new Error(`Could not find ${label} button`)
  }

  const element = node as ReactElement<ButtonProps>
  if (element.type === "button" && textContent(element.props.children) === label) return element
  return findButton(element.props.children, label)
}

describe("CodeCityStoryRail", () => {
  test("names the native story-control group in each navigable state", () => {
    for (const state of [{ tag: "completed" as const }, { tag: "active" as const, stepIndex: 0, focused: false }]) {
      const rendered = CodeCityStoryRail({
        story: storyFixture(),
        state,
        onEvent: () => undefined,
        onFocusStep: () => undefined,
      })
      const controls = rendered.props.children[1]
      expect(controls.type).toBe("fieldset")
      expect(controls.props["aria-label"]).toBe("Code City story controls")
    }
  })

  test("idle rail offers an explicit explain action", () => {
    const events: CodeCityStoryEvent[] = []
    const rendered = CodeCityStoryRail({
      story: storyFixture(),
      state: { tag: "idle" },
      onEvent: (event) => events.push(event),
      onFocusStep: () => undefined,
    })

    expect(textContent(rendered)).toContain("Explain this city")
    findButton(rendered, "Explain this city").props.onClick?.()
    expect(events).toEqual([{ type: "start" }])
  })

  test("active rail exposes progress and reversible focus", () => {
    const rendered = CodeCityStoryRail({
      story: storyFixture(),
      state: { tag: "active", stepIndex: 1, focused: true },
      onEvent: () => undefined,
      onFocusStep: () => undefined,
    })

    expect(textContent(rendered)).toContain("Step 2 of 4")
    expect(textContent(rendered)).toContain("Return to overview")
  })

  test("unavailable steps explain the canonical gap and offer skip", () => {
    const events: CodeCityStoryEvent[] = []
    const rendered = CodeCityStoryRail({
      story: storyFixture(),
      state: { tag: "active", stepIndex: 2, focused: false },
      onEvent: (event) => events.push(event),
      onFocusStep: () => undefined,
    })

    expect(textContent(rendered)).toContain("No resolved district relationship is available in the canonical model.")
    expect(findButton(rendered, "Focus this step").props.disabled).toBe(true)
    findButton(rendered, "Skip").props.onClick?.()
    expect(events).toEqual([{ type: "skip" }])
  })

  test("fallback mode disables and suppresses story focus without an interactive map", () => {
    let focusCalls = 0
    const rendered = CodeCityStoryRail({
      story: storyFixture(),
      state: { tag: "active", stepIndex: 1, focused: false },
      canFocus: false,
      onEvent: () => undefined,
      onFocusStep: () => {
        focusCalls += 1
      },
    })

    const focusButton = findButton(rendered, "Focus this step")
    expect(focusButton.props.disabled).toBe(true)
    focusButton.props.onClick?.()
    expect(focusCalls).toBe(0)
  })

  test("a pending renderer does not confirm focus until its controller is ready", () => {
    const focusedIds: Array<string | null> = []
    const controller = {
      focusEntity: (id: string | null) => {
        focusedIds.push(id)
      },
    }

    expect(tryFocusCodeCityRenderer(null, "district:app")).toBe(false)
    expect(tryFocusCodeCityRenderer(controller, "district:app")).toBe(true)
    expect(focusedIds).toEqual(["district:app"])
  })

  test("a pending renderer does not claim that the overview was reset", () => {
    let resetCalls = 0
    const controller = {
      resetView: () => {
        resetCalls += 1
      },
    }

    expect(tryResetCodeCityRenderer(null)).toBe(false)
    expect(tryResetCodeCityRenderer(controller)).toBe(true)
    expect(resetCalls).toBe(1)
  })

  test("reset overview keeps the selected inspector context visible", () => {
    const resetCalls: number[] = []
    const canvas = {
      resetView: () => {
        resetCalls.push(1)
        return true
      },
    }

    expect(resolveCodeCityResetViewResult(canvas, "Application")).toEqual({
      reset: true,
      announcement: "Overview restored. Application remains selected.",
    })
    expect(resolveCodeCityResetViewResult(null, "Application")).toEqual({
      reset: false,
      announcement: "Interactive map is still loading. Try resetting the overview again.",
    })
    expect(resetCalls).toHaveLength(1)
  })

  test("Home is the discoverable keyboard shortcut for reset overview", () => {
    expect(isCodeCityResetShortcut("Home")).toBe(true)
    expect(isCodeCityResetShortcut("Escape")).toBe(false)
  })

  test("inspector focus explains when the renderer is still pending", () => {
    const selection = { kind: "district" as const, id: "district:app" }

    expect(resolveCodeCitySelectionFocusResult(null, selection, "Application")).toEqual({
      focused: false,
      announcement: "Interactive map is still loading. Try focusing again.",
    })

    const focusedIds: Array<string | null> = []
    const canvas = {
      focusEntity: (id: string | null) => {
        focusedIds.push(id)
        return true
      },
    }

    expect(resolveCodeCitySelectionFocusResult(canvas, selection, "Application")).toEqual({
      focused: true,
      announcement: "Focused on Application.",
    })
    expect(focusedIds).toEqual(["district:app"])
  })

  test("focused navigation retains an explicit return action that clears the camera", () => {
    const story = storyFixture()
    const navigation = [
      { event: { type: "next" } as const, stepIndex: 2 },
      { event: { type: "back" } as const, stepIndex: 0 },
      { event: { type: "skip" } as const, stepIndex: 2 },
    ]

    for (const { event, stepIndex } of navigation) {
      const state = reduceCodeCityStoryViewState(
        { tag: "active", stepIndex: 1, focused: true },
        event,
        story.steps.length,
      )
      const rendered = CodeCityStoryRail({
        story,
        state,
        onEvent: () => undefined,
        onFocusStep: () => undefined,
      })

      expect(state).toEqual({ tag: "active", stepIndex, focused: true })
      expect(resolveCodeCityStoryFocusAction(story, state)).toEqual({
        type: "return-to-overview",
        entityId: null,
      })
      expect(textContent(rendered)).toContain("Return to overview")
    }
  })

  test("focused final navigation restores the overview before story completion", () => {
    const story = storyFixture()
    const navigation = [{ type: "next" } as const, { type: "skip" } as const]

    for (const event of navigation) {
      const previousState = { tag: "active" as const, stepIndex: 3, focused: true }
      const nextState = reduceCodeCityStoryViewState(previousState, event, story.steps.length)

      expect(nextState).toEqual({ tag: "completed" })
      expect(resolveCodeCityStoryCompletionAction(previousState, event, nextState)).toEqual({
        type: "return-to-overview",
        entityId: null,
      })
    }
  })
})
