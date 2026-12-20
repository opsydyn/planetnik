/**
 * Code City: the repository as a 3D city of districts and buildings, with
 * lenses, audiences, a guided story, an architecture brief, an inspector and
 * a complete table.
 *
 * Replaces the React `CodeCityView`. The city's data, story and three.js
 * renderer are this folder's framework-free modules, shared with the React
 * view; this file is the Effect UI host. The renderer lives on the canvas as a
 * mount: it follows the lens, selection and audience as they change, takes
 * focus and reset as numbered requests, and reports picks and its own state
 * back as messages.
 */

import type { CodeCityModel } from "@planetnik/common"
import { Effect, Option, Queue, Schema, Stream } from "effect"
import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import {
  buildCodeCityAudiencePresentation,
  type CodeCityAudienceId,
  type CodeCityAudiencePresentation,
  getCodeCityAudiencePresentation,
} from "./audience.js"
import { buildCodeCityUrl, parseCodeCityUrlState } from "./audienceUrl.js"
import { buildCodeCityArchitectureBrief, type CodeCityArchitectureBrief } from "./brief.js"
import { type CodeCityLensId, type CodeCityLensVisual, resolveCodeCityLens } from "./lens.js"
import { buildCodeCityScene } from "./sceneAdapter.js"
import type { CodeCityScene } from "./sceneTypes.js"
import { type CodeCitySelection, type CodeCitySelectionResult, resolveCodeCitySelection } from "./selection.js"
import {
  buildCodeCityStory,
  type CodeCityStory,
  type CodeCityStoryEvent,
  type CodeCityStoryState,
  reduceCodeCityStoryState,
} from "./story.js"
import type { CodeCityRendererPresentation } from "./threeRenderer.js"
import { resolveCodeCityViewMode } from "./viewMode.js"
import {
  buildCodeCityFallbackRows,
  buildCodeCityInspectorModel,
  type CodeCityFallbackRowModel,
  type CodeCityInspectorModel,
} from "./viewModel.js"

const LENSES: ReadonlyArray<{ readonly id: CodeCityLensId; readonly label: string }> = [
  { id: "footprint", label: "Footprint" },
  { id: "health", label: "Health" },
  { id: "impact", label: "Impact" },
  { id: "change_pressure", label: "Change" },
  { id: "ownership", label: "Ownership" },
  { id: "complexity", label: "Complexity" },
]

const AUDIENCES: ReadonlyArray<{ readonly id: CodeCityAudienceId; readonly label: string }> = [
  { id: "onboarding", label: "Onboarding" },
  { id: "architecture-review", label: "Architecture Review" },
  { id: "stakeholder", label: "Stakeholder" },
]

const DENSE_NODE_LIMIT = 1_500
const DENSE_EDGE_LIMIT = 1_000

const LensId = Schema.Literals(["footprint", "complexity", "health", "change_pressure", "ownership", "impact"])
const AudienceId = Schema.Literals(["onboarding", "architecture-review", "stakeholder"])
const StoryStepId = Schema.Literals(["orient", "name", "connect", "prove"])
const ViewMode = Schema.Literals(["map", "table"])
const UnavailableReason = Schema.Literals([
  "webgl-context-unavailable",
  "renderer-initialisation-failed",
  "renderer-module-unavailable",
])
type UnavailableReason = typeof UnavailableReason.Type
const StoryEventType = Schema.Literals(["start", "next", "back", "skip", "exit"])

const Selection = Schema.NullOr(Schema.Struct({ kind: Schema.Literals(["district", "building"]), id: Schema.String }))
const StoryState = Schema.Union([
  Schema.Struct({ tag: Schema.Literal("idle") }),
  Schema.Struct({ tag: Schema.Literal("active"), stepIndex: Schema.Number, focused: Schema.Boolean }),
  Schema.Struct({ tag: Schema.Literal("completed") }),
])

/** A value the island passes through untouched, equal only to itself. */
const opaque = <A>(guard: (u: unknown) => u is A) =>
  Schema.declare(guard).pipe(Schema.overrideToEquivalence(() => (left: A, right: A) => left === right))
const isObject = (u: unknown): u is never => typeof u === "object" && u !== null

const CityModel = opaque<CodeCityModel>(
  (u): u is CodeCityModel => isObject(u) && Array.isArray((u as { districts?: unknown }).districts),
)

export const Props = Schema.Struct({
  model: CityModel,
  evidenceBasePath: Schema.String,
  initialAudience: Schema.optionalKey(AudienceId),
  initialStoryId: Schema.optionalKey(Schema.NullOr(StoryStepId)),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  ReadUrl: { audience: AudienceId, story: Schema.NullOr(StoryStepId) },
  SelectedLens: { lens: LensId },
  SelectedAudience: { audience: AudienceId },
  SelectedView: { mode: ViewMode },
  SelectedEntity: { id: Schema.String },
  ClickedFocus: {},
  ClickedClearSelection: {},
  RequestedReset: {},
  RendererReady: {},
  RendererUnavailable: { reason: UnavailableReason },
  RendererFocused: {},
  StoryEvent: { event: StoryEventType },
  ClickedFocusStep: {},
  ClickedCopyBrief: {},
  CopiedBrief: { audience: AudienceId, ok: Schema.Boolean },
  ToggledSelectionFilter: {},
  SelectedTablePage: { page: Schema.Number },
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({
  activeLens: LensId,
  audience: AudienceId,
  storyState: StoryState,
  /** The selection before the story started, restored when it ends. */
  savedStorySelection: Selection,
  selection: Selection,
  requestedView: ViewMode,
  rendererStatus: Schema.Literals(["pending", "ready", "unavailable"]),
  rendererUnavailable: Schema.NullOr(UnavailableReason),
  focusAnnouncement: Schema.String,
  briefCopyStatus: Schema.Literals(["idle", "success", "failure"]),
  selectionFilter: Schema.Boolean,
  /** The table's page, counted from 0; the view keeps it within the rows it has. */
  tablePage: Schema.Number,
  /** The renderer focuses `id` (or the overview, for null) each time `seq` grows. */
  focusRequest: Schema.Struct({ seq: Schema.Number, id: Schema.NullOr(Schema.String) }),
  /** The renderer resets its camera each time this grows. */
  resetRequest: Schema.Number,
})
export type Model = typeof Model.Type

/** Reads the audience and story step from the browser's URL, as the React view did once hydrated. */
export const ReadUrlState = Command.make("ReadCodeCityUrl", {}, () =>
  Effect.sync(() => {
    const href = globalThis.location?.href
    if (href === undefined) return Component.noop
    const state = parseCodeCityUrlState(new URL(href))
    return Message.ReadUrl({ audience: state.audience, story: state.story })
  }),
)

/** Records the audience and story step in the URL without a navigation. */
export const ReplaceUrl = Command.make(
  "ReplaceCodeCityUrl",
  { args: { audience: AudienceId, story: Schema.NullOr(StoryStepId) } },
  ({ audience, story }) =>
    Effect.sync(() => {
      if (globalThis.window !== undefined) {
        globalThis.history.replaceState(
          globalThis.history.state,
          "",
          buildCodeCityUrl(globalThis.location.pathname, { audience, story }),
        )
      }
      return Component.noop
    }),
)

export const CopyBrief = Command.make(
  "CopyCodeCityBrief",
  { args: { text: Schema.String, audience: AudienceId } },
  ({ text, audience }) =>
    Effect.tryPromise(() => {
      const clipboard = globalThis.navigator?.clipboard
      return clipboard === undefined ? Promise.reject(new Error("no clipboard")) : clipboard.writeText(text)
    }).pipe(
      Effect.match({
        onSuccess: () => Message.CopiedBrief({ audience, ok: true }),
        onFailure: () => Message.CopiedBrief({ audience, ok: false }),
      }),
    ),
)

// ---------------------------------------------------------------------------
// The renderer mount

const Scene = opaque<CodeCityScene>(isObject)
const LensVisuals = opaque<Readonly<Record<string, CodeCityLensVisual>>>(isObject)
const SelectionResult = opaque<CodeCitySelectionResult>(isObject)
const Presentation = opaque<CodeCityRendererPresentation>(isObject)

/**
 * Starts the three.js city on its canvas, loading the renderer only in the
 * browser, and keeps it in step with the view, as the React canvas's effects
 * did. It reports picks, finished camera moves and whether it could start.
 */
export const CityRenderer = Mount.makeStream(
  "CodeCityRenderer",
  {
    args: {
      scene: Scene,
      lensVisuals: LensVisuals,
      selectionResult: SelectionResult,
      presentation: Presentation,
      denseDataMode: Schema.Boolean,
      focusSeq: Schema.Number,
      focusId: Schema.NullOr(Schema.String),
      resetSeq: Schema.Number,
    },
  },
  (canvas: HTMLCanvasElement, args, changes) =>
    Stream.callback<Message>((queue) =>
      Effect.gen(function* () {
        const send = (message: Message) => Queue.offerUnsafe(queue, message)
        const loaded = yield* Effect.option(Effect.tryPromise(() => import("./threeRenderer.js")))
        if (Option.isNone(loaded)) {
          send(Message.RendererUnavailable({ reason: "renderer-module-unavailable" }))
          return
        }
        const controller = loaded.value.createCodeCityRenderer({
          canvas,
          scene: args.scene,
          lensVisuals: args.lensVisuals,
          selectionResult: args.selectionResult,
          presentation: args.presentation,
          denseDataMode: args.denseDataMode,
          onSelect: (id) => send(Message.SelectedEntity({ id })),
          onFocusComplete: () => send(Message.RendererFocused()),
          onRendererUnavailable: (reason) => send(Message.RendererUnavailable({ reason })),
        })
        if (controller === null) return
        yield* Effect.addFinalizer(() => Effect.sync(() => controller.dispose()))
        send(Message.RendererReady())

        let last = args
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            if (next.lensVisuals !== last.lensVisuals) controller.setLensVisuals(next.lensVisuals)
            if (next.selectionResult !== last.selectionResult) controller.setSelectionResult(next.selectionResult)
            if (next.presentation !== last.presentation) controller.setPresentation(next.presentation)
            if (next.focusSeq !== last.focusSeq) controller.focusEntity(next.focusId)
            if (next.resetSeq !== last.resetSeq) controller.resetView()
            last = next
          }),
        ).pipe(Effect.forkScoped)
      }),
    ),
)

// ---------------------------------------------------------------------------
// Derived data, built once per model and kept by reference so the renderer's
// args only change when their content does.

type Derived = {
  readonly scene: CodeCityScene
  readonly rows: Map<string, ReadonlyArray<CodeCityFallbackRowModel>>
  readonly lensVisuals: Map<CodeCityLensId, Readonly<Record<string, CodeCityLensVisual>>>
  readonly presentations: Map<CodeCityAudienceId, CodeCityAudiencePresentation>
  readonly stories: Map<string, CodeCityStory>
  readonly briefs: Map<string, CodeCityArchitectureBrief>
  readonly selections: Map<string, CodeCitySelectionResult>
}

const derivedByModel = new WeakMap<CodeCityModel, Derived>()

const derived = (model: CodeCityModel): Derived => {
  const found = derivedByModel.get(model)
  if (found !== undefined) return found
  const fresh: Derived = {
    scene: buildCodeCityScene(model),
    rows: new Map(),
    lensVisuals: new Map(),
    presentations: new Map(),
    stories: new Map(),
    briefs: new Map(),
    selections: new Map(),
  }
  derivedByModel.set(model, fresh)
  return fresh
}

const cached = <K, V>(map: Map<K, V>, key: K, build: () => V): V => {
  const found = map.get(key)
  if (found !== undefined) return found
  const value = build()
  map.set(key, value)
  return value
}

const presentationFor = (model: CodeCityModel, audience: CodeCityAudienceId) =>
  cached(derived(model).presentations, audience, () => buildCodeCityAudiencePresentation(model, audience))

const storyFor = (props: Props, audience: CodeCityAudienceId) =>
  cached(derived(props.model).stories, `${audience}|${props.evidenceBasePath}`, () =>
    buildCodeCityStory(props.model, audience, props.evidenceBasePath),
  )

const briefFor = (props: Props, audience: CodeCityAudienceId) =>
  cached(derived(props.model).briefs, `${audience}|${props.evidenceBasePath}`, () =>
    buildCodeCityArchitectureBrief(
      props.model,
      presentationFor(props.model, audience),
      storyFor(props, audience),
      props.evidenceBasePath,
    ),
  )

const lensVisualsFor = (model: CodeCityModel, lens: CodeCityLensId) =>
  cached(derived(model).lensVisuals, lens, () =>
    Object.fromEntries(
      [...model.districts, ...model.buildings].map((entity) => [entity.id, resolveCodeCityLens(entity, lens)]),
    ),
  )

const selectionResultFor = (model: CodeCityModel, selection: CodeCitySelection) =>
  cached(derived(model).selections, selection === null ? "" : `${selection.kind}:${selection.id}`, () =>
    resolveCodeCitySelection(model, selection),
  )

const TABLE_PAGE_SIZE = 50

const rowsFor = (props: Props) =>
  cached(derived(props.model).rows, props.evidenceBasePath, () =>
    buildCodeCityFallbackRows(props.model, props.evidenceBasePath),
  )

const inspectorFor = (props: Props, model: Model): CodeCityInspectorModel | null =>
  buildCodeCityInspectorModel(
    props.model,
    model.selection,
    props.evidenceBasePath,
    model.activeLens,
    presentationFor(props.model, model.audience),
  )

const isDense = (props: Props): boolean => {
  const { scene } = derived(props.model)
  return scene.nodes.length > DENSE_NODE_LIMIT || scene.edges.length > DENSE_EDGE_LIMIT
}

const viewModeOf = (props: Props, model: Model) =>
  resolveCodeCityViewMode(model.requestedView, {
    denseDataMode: isDense(props),
    rendererUnavailable: model.rendererUnavailable !== null,
  })

/** Whether the renderer is on screen and ready to take a camera request. */
const canDrive = (props: Props, model: Model): boolean =>
  model.rendererStatus === "ready" && viewModeOf(props, model) === "map"

const briefText = (brief: CodeCityArchitectureBrief): string =>
  [
    brief.title,
    brief.lead,
    ...brief.facts.flatMap((fact) => [
      `${fact.label}: ${fact.value}`,
      ...fact.evidence.map((evidence) => `- ${evidence.label}: ${evidence.href}`),
    ]),
    `Next action: ${brief.nextAction}`,
  ].join("\n\n")

const storyStepFor = (story: CodeCityStory, state: CodeCityStoryState) =>
  state.tag === "active" ? (story.steps[state.stepIndex] ?? null) : null

const initialStoryState = (story: CodeCityStory, stepId: string | null | undefined): CodeCityStoryState => {
  if (stepId === null || stepId === undefined) return { tag: "idle" }
  const stepIndex = story.steps.findIndex((step) => step.id === stepId)
  return stepIndex === -1 ? { tag: "idle" } : { tag: "active", stepIndex, focused: false }
}

/** The React view kept a focused step focused while moving through the story. */
const reduceStoryViewState = (
  state: CodeCityStoryState,
  event: CodeCityStoryEvent,
  stepCount: number,
): CodeCityStoryState => {
  const next = reduceCodeCityStoryState(state, event, stepCount)
  const keepsFocus =
    state.tag === "active" &&
    state.focused &&
    next.tag === "active" &&
    (event.type === "next" || event.type === "back" || event.type === "skip")
  return keepsFocus ? { ...next, focused: true } : next
}

const rendererUnavailableMessage = (reason: UnavailableReason): string => {
  switch (reason) {
    case "webgl-context-unavailable":
      return "WebGL is unavailable in this browser. The complete Code City table is shown instead."
    case "renderer-initialisation-failed":
      return "The interactive map could not start. The complete Code City table is shown instead."
    case "renderer-module-unavailable":
      return "The interactive map could not be loaded. The complete Code City table is shown instead."
  }
}

const withFocus = (model: Model, id: string | null): Model => ({
  ...model,
  focusRequest: { seq: model.focusRequest.seq + 1, id },
})

export const CodeCityView = Html.component({
  name: "CodeCityView",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) => {
    const audience = $.props.initialAudience ?? "onboarding"
    const storyState = initialStoryState(storyFor($.props, audience), $.props.initialStoryId)
    return $.set({
      activeLens: "health",
      audience,
      storyState,
      savedStorySelection: null,
      selection: storyStepFor(storyFor($.props, audience), storyState)?.target ?? null,
      requestedView: "map",
      rendererStatus: "pending",
      rendererUnavailable: null,
      focusAnnouncement: "",
      briefCopyStatus: "idle",
      selectionFilter: false,
      tablePage: 0,
      focusRequest: { seq: 0, id: null },
      resetRequest: 0,
    }).run(ReadUrlState.make())
  },
  update: ($, message) => {
    const model = $.model
    const props = $.props
    const story = storyFor(props, model.audience)
    const titleOf = (selection: CodeCitySelection) => inspectorFor(props, { ...model, selection })?.title ?? null
    const replaceUrl = (audience: CodeCityAudienceId, state: CodeCityStoryState) =>
      ReplaceUrl.make({ audience, story: storyStepFor(storyFor(props, audience), state)?.id ?? null })

    /** Ends a story's focus: the overview and the selection from before the story. */
    const restoreStoryContext = (next: Model, announcement: string): Model => ({
      ...(canDrive(props, next) ? withFocus(next, null) : next),
      selection: next.savedStorySelection,
      focusAnnouncement: announcement,
    })

    return Message.match(message, {
      ReadUrl: ({ audience, story: stepId }): Model => {
        const urlStory = storyFor(props, audience)
        const storyState = initialStoryState(urlStory, stepId)
        return {
          ...model,
          audience,
          storyState,
          selection: storyStepFor(urlStory, storyState)?.target ?? null,
          briefCopyStatus: audience === model.audience ? model.briefCopyStatus : "idle",
        }
      },
      SelectedLens: ({ lens }) => ({ ...model, activeLens: lens }),
      SelectedAudience: ({ audience }) =>
        $.set({
          ...model,
          audience,
          briefCopyStatus: audience === model.audience ? model.briefCopyStatus : ("idle" as const),
          focusAnnouncement: `${getCodeCityAudiencePresentation(audience).label} audience selected. The city geometry is unchanged.`,
        }).run(replaceUrl(audience, model.storyState)),
      // Changing view mounts or removes the canvas, so the renderer starts over.
      SelectedView: ({ mode }): Model => ({
        ...model,
        requestedView: mode,
        rendererStatus: model.rendererStatus === "unavailable" ? "unavailable" : "pending",
      }),
      SelectedEntity: ({ id }): Model => {
        const node = derived(props.model).scene.nodes.find((candidate) => candidate.id === id)
        if (node === undefined) return model
        return {
          ...model,
          selection: { kind: node.kind, id: node.id },
          focusAnnouncement: `Selected ${node.label}. Camera position unchanged.`,
        }
      },
      ClickedFocus: (): Model => {
        if (model.selection === null) return { ...model, focusAnnouncement: "Select a district or building first." }
        if (!canDrive(props, model)) {
          return { ...model, focusAnnouncement: "Interactive map is still loading. Try focusing again." }
        }
        const title = titleOf(model.selection) ?? model.selection.id
        return { ...withFocus(model, model.selection.id), focusAnnouncement: `Focused on ${title}.` }
      },
      ClickedClearSelection: (): Model => ({
        ...(canDrive(props, model) ? withFocus(model, null) : model),
        selection: null,
        focusAnnouncement: "Selection cleared. Map view restored if it was focused.",
      }),
      RequestedReset: (): Model => {
        if (!canDrive(props, model)) {
          return { ...model, focusAnnouncement: "Interactive map is still loading. Try resetting the overview again." }
        }
        const label = titleOf(model.selection)
        return {
          ...model,
          resetRequest: model.resetRequest + 1,
          focusAnnouncement: label === null ? "Overview restored." : `Overview restored. ${label} remains selected.`,
        }
      },
      RendererReady: (): Model => ({ ...model, rendererStatus: "ready" }),
      RendererUnavailable: ({ reason }): Model => ({
        ...model,
        rendererStatus: "unavailable",
        rendererUnavailable: reason,
      }),
      RendererFocused: (): Model => ({
        ...model,
        focusAnnouncement:
          model.selection === null
            ? "Map view restored."
            : `Focused on ${titleOf(model.selection) ?? model.selection.id}.`,
      }),
      StoryEvent: ({ event: type }) => {
        const event: CodeCityStoryEvent = { type }
        const stepCount = story.steps.length
        if (type === "exit") {
          const next = reduceCodeCityStoryState(model.storyState, event, stepCount)
          return $.set(
            restoreStoryContext(
              { ...model, storyState: next },
              "Story exited. Previous selection and overview restored.",
            ),
          ).run(replaceUrl(model.audience, next))
        }
        const saved = type === "start" && model.storyState.tag === "idle" ? model.selection : model.savedStorySelection
        const next = reduceStoryViewState(model.storyState, event, stepCount)
        const updated: Model = { ...model, storyState: next, savedStorySelection: saved }
        const url = replaceUrl(model.audience, next)
        const completedWhileFocused =
          model.storyState.tag === "active" &&
          model.storyState.focused &&
          next.tag === "completed" &&
          (type === "next" || type === "skip")
        if (completedWhileFocused) {
          return $.set(restoreStoryContext(updated, "Story complete. Previous selection and overview restored.")).run(
            url,
          )
        }
        const step = storyStepFor(story, next)
        if (step !== null) {
          return $.set({
            ...updated,
            selection: step.target,
            focusAnnouncement: `${step.title}. ${
              step.availability === "unavailable"
                ? step.unavailableReason
                : "Selection updated; camera position unchanged."
            }`,
          }).run(url)
        }
        return $.set(
          next.tag === "completed"
            ? {
                ...updated,
                focusAnnouncement: "Story complete. Replay it or exit to return to the previous selection.",
              }
            : updated,
        ).run(url)
      },
      ClickedFocusStep: (): Model => {
        const state = model.storyState
        const step = storyStepFor(story, state)
        if (step === null || state.tag !== "active") return model
        if (state.focused) {
          return restoreStoryContext(
            { ...model, storyState: { ...state, focused: false } },
            "Overview restored. Previous selection returned.",
          )
        }
        if (step.target === null) return model
        if (viewModeOf(props, model) !== "map") {
          return {
            ...model,
            focusAnnouncement: "Story focus is unavailable because the interactive map is not available.",
          }
        }
        if (model.rendererStatus !== "ready") {
          return { ...model, focusAnnouncement: "Interactive map is still loading. Try focusing this step again." }
        }
        return {
          ...withFocus(model, step.target.id),
          storyState: reduceCodeCityStoryState(state, { type: "focus" }, story.steps.length),
          focusAnnouncement: "Story step focused. Use Return to overview to undo this focus.",
        }
      },
      ClickedCopyBrief: () =>
        $.set({ ...model, briefCopyStatus: "idle" as const }).run(
          CopyBrief.make({ text: briefText(briefFor(props, model.audience)), audience: model.audience }),
        ),
      CopiedBrief: ({ audience, ok }): Model =>
        audience === model.audience ? { ...model, briefCopyStatus: ok ? "success" : "failure" } : model,
      ToggledSelectionFilter: (): Model => ({ ...model, selectionFilter: !model.selectionFilter, tablePage: 0 }),
      SelectedTablePage: ({ page }): Model => ({ ...model, tablePage: Math.max(0, Math.floor(page)) }),
    })
  },
  view: (h, model) => {
    const props = h.props
    const city = props.model
    const story = storyFor(props, model.audience)
    const presentation = presentationFor(city, model.audience)
    const brief = briefFor(props, model.audience)
    const inspector = inspectorFor(props, model)
    const selectionResult = selectionResultFor(city, model.selection)
    const denseDataMode = isDense(props)
    const mapAvailable = !denseDataMode && model.rendererUnavailable === null
    const viewMode = viewModeOf(props, model)
    const fallbackPrimary = viewMode === "table"
    const fallbackStatus = denseDataMode
      ? "This snapshot is too dense for the interactive map. The complete Code City table is shown instead."
      : model.rendererUnavailable !== null
        ? rendererUnavailableMessage(model.rendererUnavailable)
        : model.requestedView === "table"
          ? "Table view selected. Every district, building, and available evidence link remains accessible below."
          : null
    const activeLensLabel =
      city.legend.channels.find((channel) => channel.id === model.activeLens)?.label ??
      LENSES.find(({ id }) => id === model.activeLens)?.label ??
      ""
    const selectionLabel = inspector?.title ?? null
    const selectedRowIds =
      model.selection === null
        ? []
        : model.selection.kind === "building"
          ? [model.selection.id, ...selectionResult.districtIds]
          : [
              model.selection.id,
              ...city.buildings
                .filter((candidate) => candidate.districtIds.includes(model.selection!.id))
                .map((candidate) => candidate.id),
            ]

    const pressed = (on: boolean) => (on ? "true" : "false")
    const evidenceList = (evidence: ReadonlyArray<{ readonly label: string; readonly href: string }>) =>
      evidence.map((item) => h.li.children(h.a.attr("href", item.href).children(item.label)))

    // What each lens measures. The data files behind it are implementation
    // detail, so they are not listed.
    const legend = h.section
      .class("code-city__legend")
      .attr("aria-label", "Lens legend")
      .children(
        h.ul.children(
          ...city.legend.channels.map((channel) =>
            h.li
              .attr("data-active", pressed(channel.id === model.activeLens))
              .children(h.strong.children(channel.label), h.span.children(channel.unit)),
          ),
        ),
      )

    const lensButtons = h.div
      .class("code-city__lens-buttons")
      .attrs({ role: "toolbar", "aria-label": "Code City lenses" })
      .children(
        ...LENSES.map((lens) =>
          h.button
            .attrs({ type: "button", "aria-pressed": pressed(model.activeLens === lens.id) })
            .on("click", Message.SelectedLens({ lens: lens.id }))
            .children(lens.label),
        ),
      )

    // One row: what the colour shows, how to view the city, and who it is
    // explained for. The audience opens over the map, so the map never moves.
    const controls = h.header.class("code-city__controls").children(
      h.div
        .class("code-city__lens")
        .children(
          h.p.class("code-city__eyebrow").attr("aria-hidden", "true").children("Colour by"),
          lensButtons,
          h.p.class("code-city__active-lens").attr("aria-live", "polite").children(activeLensLabel),
        ),
      h.fieldset
        .class("code-city__view-buttons")
        .attr("aria-label", "Code City view")
        .children(
          h.button
            .attrs({
              type: "button",
              "aria-controls": "code-city-map",
              "aria-pressed": pressed(viewMode === "map"),
              disabled: mapAvailable ? undefined : "",
            })
            .on("click", Message.SelectedView({ mode: "map" }))
            .children("Map"),
          h.button
            .attrs({
              type: "button",
              "aria-controls": "code-city-fallback",
              "aria-pressed": pressed(viewMode === "table"),
            })
            .on("click", Message.SelectedView({ mode: "table" }))
            .children("Table"),
          h.button
            .attrs({
              type: "button",
              "aria-controls": "code-city-map",
              "aria-keyshortcuts": "Home",
              disabled: mapAvailable && !fallbackPrimary ? undefined : "",
              title: "Reset the camera to the overview (Home)",
            })
            .on("click", Message.RequestedReset())
            .children("Reset", h.kbd.attr("aria-hidden", "true").children("Home")),
        ),
      h.details.class("code-city__options").children(
        h.summary.children("Audience"),
        h.div.class("code-city__options-body").children(
          h.fieldset
            .class("code-city__audience-switch")
            .attr("aria-label", "Code City audience")
            .children(
              ...AUDIENCES.map(({ id, label }) =>
                h.button
                  .attrs({ type: "button", "aria-pressed": pressed(model.audience === id) })
                  .on("click", Message.SelectedAudience({ audience: id }))
                  .children(label),
              ),
            ),
        ),
      ),
    )

    const audienceSection = h.section
      .class("code-city__audience")
      .attr("aria-labelledby", "code-city-audience-title")
      .children(
        h.div.children(
          h.p.class("code-city__eyebrow").children("What you’re seeing"),
          h.h2.id("code-city-audience-title").children(presentation.openingQuestion),
          h.p.children(presentation.orientation),
        ),
        h.p.children(h.strong.children("First action:"), " ", presentation.firstAction),
        h.p.children(presentation.coverageNote),
      )

    const storyRail = (() => {
      const state = model.storyState
      const heading = (title: string, body: string) =>
        h.div.children(
          h.p.class("code-city__eyebrow").children("Guided explanation"),
          h.h2.id("code-city-story-title").children(title),
          h.p.children(body),
        )
      const rail = h.section.class("code-city__story-rail").attr("aria-labelledby", "code-city-story-title")
      const actions = h.fieldset.class("code-city__story-actions").attr("aria-label", "Code City story controls")
      const storyButton = (label: string, type: typeof StoryEventType.Type, enabled = true) =>
        h.button
          .attrs({ type: "button", disabled: enabled ? undefined : "" })
          .on("click", Message.StoryEvent({ event: type }))
          .children(label)
      if (state.tag === "idle") {
        return rail.children(
          heading(
            "Explain this city",
            "Take a short, evidence-backed tour without changing the map until you choose to focus.",
          ),
          storyButton("Explain this city", "start"),
        )
      }
      if (state.tag === "completed") {
        return rail.children(
          heading(
            "Story complete",
            "The explanation remains grounded in the canonical evidence linked from each step.",
          ),
          actions.children(storyButton("Replay", "start"), storyButton("Exit", "exit")),
        )
      }
      const step = story.steps[Math.min(Math.max(0, state.stepIndex), story.steps.length - 1)] ?? null
      if (step === null) {
        return rail.children(
          heading("Explain this city", "No canonical story steps are available for this snapshot."),
          actions.children(
            h.button.attrs({ type: "button", disabled: "" }).children("Back"),
            h.button.attrs({ type: "button", disabled: "" }).children("Next"),
            h.button.attrs({ type: "button", disabled: "" }).children("Skip"),
            h.button.attrs({ type: "button", disabled: "" }).children("Focus this step"),
            storyButton("Exit", "exit"),
          ),
        )
      }
      const isUnavailable = step.availability === "unavailable"
      const canFocusStep = step.target !== null && mapAvailable && !fallbackPrimary
      return rail.children(
        h.div.class("code-city__story-copy").children(
          h.p.class("code-city__eyebrow").children("Guided explanation"),
          h.p.class("code-city__story-progress").children(`Step ${state.stepIndex + 1} of ${story.steps.length}`),
          h.h2.id("code-city-story-title").children(step.title),
          h.p.children(step.body),
          isUnavailable
            ? h.p
                .class("code-city__story-unavailable")
                .attr("role", "status")
                .children(
                  `Unavailable: ${step.unavailableReason ?? "The canonical evidence is unavailable for this step."}`,
                )
            : null,
          step.evidence.length > 0
            ? h.ul
                .class("code-city__story-evidence")
                .attr("aria-label", "Story evidence")
                .children(...evidenceList(step.evidence))
            : null,
        ),
        actions.children(
          storyButton("Back", "back", state.stepIndex !== 0),
          storyButton("Next", "next"),
          storyButton("Skip", "skip", isUnavailable),
          h.button
            .attrs({ type: "button", disabled: canFocusStep || state.focused ? undefined : "" })
            .on("click", Message.ClickedFocusStep())
            .children(state.focused ? "Return to overview" : "Focus this step"),
          storyButton("Exit", "exit"),
        ),
      )
    })()

    const briefSection = h.section
      .class("code-city__brief")
      .attr("aria-label", "Architecture brief")
      .children(
        h.div
          .class("code-city__brief-copy")
          .children(
            h.p.class("code-city__eyebrow").children("Shareable summary"),
            h.h2.children(brief.title),
            h.p.children(brief.lead),
          ),
        h.dl.children(
          ...brief.facts.map((fact) =>
            h.div.children(
              h.dt.children(fact.label),
              h.dd.children(
                h.span.children(fact.value),
                fact.evidence.length > 0
                  ? h.ul.attr("aria-label", `${fact.label} evidence`).children(...evidenceList(fact.evidence))
                  : null,
              ),
            ),
          ),
        ),
        h.div
          .class("code-city__brief-actions")
          .children(
            h.p.children(h.strong.children("Next action:"), " ", brief.nextAction),
            h.button.attr("type", "button").on("click", Message.ClickedCopyBrief()).children("Copy brief"),
          ),
        model.briefCopyStatus === "idle"
          ? null
          : h.p
              .class("code-city__brief-status")
              .attr("role", "status")
              .children(
                model.briefCopyStatus === "success"
                  ? "Brief copied to the clipboard."
                  : "Copy failed. Select the brief text to copy it manually.",
              ),
      )

    const structureLegend = h.section
      .class("code-city__structure-legend")
      .attr("aria-labelledby", "code-city-structure-legend-title")
      .children(
        h.h2.id("code-city-structure-legend-title").children("Structure legend"),
        h.ul.children(
          h.li.children(h.strong.children("Material"), " names the canonical source-language family."),
          h.li.children(h.strong.children("Silhouette"), " describes the deterministic archetype and roof."),
          h.li.children(h.strong.children("Scale"), " reflects lines of code and remains stable across lenses."),
          h.li.children(
            h.strong.children("Lens treatment"),
            " adds surface detail without moving or reshaping the city.",
          ),
        ),
      )

    const inspectorPanel = (canFocus: boolean) =>
      h.aside
        .class("code-city-inspector")
        .attr("aria-labelledby", "code-city-inspector-title")
        .children(
          h.h2.id("code-city-inspector-title").children("Inspector"),
          ...(inspector === null
            ? [
                h.p
                  .class("code-city-inspector__empty")
                  .children("Select a district or building on the map, or inspect one from the table."),
              ]
            : [
                h.div
                  .class("code-city-inspector__identity")
                  .children(h.h3.children(inspector.title), inspector.path ? h.code.children(inspector.path) : null),
                h.dl
                  .class("code-city-inspector__context")
                  .children(
                    h.div.children(h.dt.children("District"), h.dd.children(inspector.districtLabel ?? "Unavailable")),
                    h.div.children(
                      h.dt.children("Source set"),
                      h.dd.children(inspector.sourceSets.length > 0 ? inspector.sourceSets.join(", ") : "Unavailable"),
                    ),
                  ),
                h.dl
                  .class("code-city-inspector__metrics")
                  .children(
                    ...inspector.metrics.map((metric) =>
                      h.div.children(h.dt.children(metric.label), h.dd.children(metric.value)),
                    ),
                  ),
                h.section
                  .class("code-city-inspector__visuals")
                  .attr("aria-labelledby", "code-city-visual-encoding-title")
                  .children(
                    h.h3.id("code-city-visual-encoding-title").children("Visual encoding"),
                    h.dl.children(
                      ...inspector.visualFacts.map((fact) =>
                        h.div.children(h.dt.children(fact.label), h.dd.children(fact.value)),
                      ),
                    ),
                  ),
                inspector.relationships.length > 0
                  ? h.section
                      .class("code-city-inspector__relationships")
                      .attr("aria-labelledby", "code-city-relationships-title")
                      .children(
                        h.h3.id("code-city-relationships-title").children("Architecture tethers"),
                        h.ul.children(
                          ...inspector.relationships.map((relationship) =>
                            h.li.children(
                              h.strong.children(relationship.label),
                              h.span.children(relationship.summary),
                              relationship.href
                                ? h.a
                                    .attrs({
                                      href: relationship.href,
                                      "aria-label": `${relationship.label}: ${relationship.summary}`,
                                    })
                                    .children("Open evidence")
                                : h.span
                                    .class("code-city-inspector__relationship-unavailable")
                                    .children("Evidence unavailable"),
                            ),
                          ),
                        ),
                      )
                  : null,
                inspector.evidence.length > 0
                  ? h.section
                      .class("code-city-inspector__evidence")
                      .attr("aria-labelledby", "code-city-evidence-title")
                      .children(
                        h.h3.id("code-city-evidence-title").children("Evidence"),
                        h.ul.children(...evidenceList(inspector.evidence)),
                      )
                  : h.p.class("code-city-inspector__empty").children("No linked evidence is available."),
                inspector.units.length > 0
                  ? h.section
                      .class("code-city-inspector__units")
                      .attr("aria-labelledby", "code-city-units-title")
                      .children(
                        h.h3.id("code-city-units-title").children("Units"),
                        h.ol.children(
                          ...inspector.units.map((unit) =>
                            h.li.children(
                              h.strong.children(unit.label),
                              h.code.children(unit.id),
                              h.p.children(`${unit.range} · ${unit.loc} LOC · ${unit.complexity}`),
                              unit.evidence.length > 0
                                ? h.ul.children(...evidenceList(unit.evidence))
                                : h.span.children("Unit evidence unavailable"),
                            ),
                          ),
                        ),
                      )
                  : null,
                h.div.class("code-city-inspector__actions").children(
                  h.button
                    .attrs({ type: "button", disabled: canFocus ? undefined : "" })
                    .on("click", Message.ClickedFocus())
                    .children("Focus"),
                  h.button
                    .attr("type", "button")
                    .on("click", Message.ClickedClearSelection())
                    .children("Clear selection"),
                ),
              ]),
        )

    const canvas = h.canvas
      .attrs({
        "aria-label": "Interactive Code City map",
        "aria-keyshortcuts": "Home",
        "aria-busy": pressed(model.rendererStatus === "pending"),
        "data-renderer-status": model.rendererStatus,
        tabindex: "0",
      })
      .style({ display: "block", width: "100%", height: "100%" })
      .on("keydown", ({ key }) => (key === "Home" ? Message.RequestedReset() : undefined), { preventDefault: true })
      .onMount(
        CityRenderer({
          scene: derived(city).scene,
          lensVisuals: lensVisualsFor(city, model.activeLens),
          selectionResult,
          presentation,
          denseDataMode,
          focusSeq: model.focusRequest.seq,
          focusId: model.focusRequest.id,
          resetSeq: model.resetRequest,
        }),
      )

    // What the city means, beside it: the side panel scrolls on its own, so
    // the page around the map does not.
    const explanation = [
      audienceSection,
      storyRail,
      h.details.class("code-city__panel").children(h.summary.children("Shareable brief"), briefSection),
      h.details.class("code-city__panel").children(h.summary.children("Legend"), legend, structureLegend),
    ]

    const workspace = fallbackPrimary
      ? null
      : h.div.class("code-city__workspace").children(
          h.div
            .id("code-city-map")
            .class("code-city__map")
            .children(
              canvas,
              h.p
                .class("code-city__map-status")
                .attrs({ role: "status", tabindex: "0" })
                .children(
                  selectionResult.selection
                    ? `${selectionResult.incidentEdgeIds.length} connected dependency ${
                        selectionResult.incidentEdgeIds.length === 1 ? "route" : "routes"
                      }.`
                    : "Select a district or building to inspect it. Selection does not move the camera.",
                ),
            ),
          h.div.class("code-city__side").children(inspectorPanel(model.selection !== null), ...explanation),
        )

    const rows = rowsFor(props)
    const selectedIds = new Set(selectedRowIds)
    const hasSelectionFilter = selectionLabel !== null && selectedIds.size > 0
    const visibleRows =
      model.selectionFilter && hasSelectionFilter ? rows.filter((row) => selectedIds.has(row.id)) : rows
    // A large city has thousands of rows, so the table shows one page of them at a time.
    const pageCount = Math.max(1, Math.ceil(visibleRows.length / TABLE_PAGE_SIZE))
    const page = Math.min(model.tablePage, pageCount - 1)
    const firstRow = page * TABLE_PAGE_SIZE
    const pageRows = visibleRows.slice(firstRow, firstRow + TABLE_PAGE_SIZE)
    const rowRange = `Rows ${firstRow + 1}–${firstRow + pageRows.length} of ${visibleRows.length}`
    const pager =
      pageCount === 1
        ? null
        : h.nav
            .class("code-city-fallback__pager")
            .attr("aria-label", "Code City table pages")
            .children(
              h.button
                .attrs({ type: "button", disabled: page > 0 ? undefined : "" })
                .on("click", Message.SelectedTablePage({ page: page - 1 }))
                .children("Previous"),
              h.p.attr("aria-live", "polite").children(`${rowRange}, page ${page + 1} of ${pageCount}`),
              h.button
                .attrs({ type: "button", disabled: page < pageCount - 1 ? undefined : "" })
                .on("click", Message.SelectedTablePage({ page: page + 1 }))
                .children("Next"),
            )

    const fallback = h.section
      .id("code-city-fallback")
      .class(
        `code-city-fallback${fallbackPrimary ? " code-city-fallback--primary" : " code-city-fallback--supplemental"}`,
      )
      .attr("aria-labelledby", "code-city-fallback-title")
      .children(
        h.div.class("code-city-fallback__heading").children(
          h.h2.id("code-city-fallback-title").children("Code City table"),
          fallbackStatus === null ? null : h.p.attr("role", "status").children(fallbackStatus),
          hasSelectionFilter
            ? h.div.class("code-city-fallback__filter").children(
                h.p.children(
                  "Selection filter: ",
                  h.strong.children(selectionLabel),
                  ". ",
                  model.selectionFilter
                    ? `Showing ${visibleRows.length} selected ${visibleRows.length === 1 ? "entity" : "entities"}.`
                    : `All ${rows.length} entities remain visible.`,
                ),
                h.button
                  .attrs({ type: "button", "aria-pressed": pressed(model.selectionFilter) })
                  .on("click", Message.ToggledSelectionFilter())
                  .children(model.selectionFilter ? "Show all entities" : "Show selected entities"),
              )
            : null,
        ),
        h.div.class("code-city-fallback__scroll").children(
          h.table.children(
            h.caption.children(
              pageCount === 1
                ? "Every district and building in the Code City snapshot"
                : `Districts and buildings in the Code City snapshot, ${rowRange.toLowerCase()}`,
            ),
            h.thead.children(
              h.tr.children(
                ...["Entity", "District", "Path / kind", "Form", "Landmark", "LOC", "Health", "Impact", "Evidence"].map(
                  (label) => h.th.attr("scope", "col").children(label),
                ),
              ),
            ),
            h.tbody.children(
              ...pageRows.map((row) =>
                h.tr.key(row.id).children(
                  h.th.attr("scope", "row").children(row.entity),
                  h.td.children(row.district),
                  h.td.children(h.code.children(row.path)),
                  h.td.children(row.form),
                  h.td.children(row.landmark),
                  h.td.children(row.loc),
                  h.td.children(row.health),
                  h.td.children(row.impact),
                  h.td.children(
                    h.div.class("code-city-fallback__actions").children(
                      row.href ? h.a.attr("href", row.href).children("View evidence") : h.span.children("Unavailable"),
                      h.button
                        .attrs({
                          type: "button",
                          "aria-label":
                            row.kind === "district" ? `Inspect district ${row.entity}` : `Inspect file ${row.entity}`,
                        })
                        .on("click", Message.SelectedEntity({ id: row.id }))
                        .children("Inspect"),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        pager,
      )

    return h.section
      .class("code-city")
      .attr("aria-label", "Code City")
      .children(
        controls,
        workspace,
        fallbackPrimary && inspector !== null ? inspectorPanel(false) : null,
        // With no map there is no side panel, so the explanation follows the controls.
        ...(fallbackPrimary ? explanation : []),
        fallback,
        h.p.class("code-city__sr-status").attr("aria-live", "polite").children(model.focusAnnouncement),
      )
  },
})
