/**
 * Site-wide search (ADR-0005).
 *
 * Replaces the React `GlobalSearch`: a trigger in the header, ⌘K / Ctrl+K from
 * anywhere, and a dialog that searches the prebuilt index with Fuse. It keeps
 * the React version's class names, so the stylesheet ports unchanged, and its
 * loading behaviour: the index is fetched once, after a pause on page load or
 * as soon as the reader reaches for the trigger, whichever comes first.
 *
 * Results are links rather than buttons. Astro's client router follows them as
 * it follows any link, a route that needs a full load carries
 * `data-astro-reload`, and a reader can open one in a new tab. Enter follows
 * the selected result by clicking its link, so both ways in navigate the same.
 */

import { route } from "@planetnik/report-data/lib/route"
import { shouldBypassClientRouter } from "@planetnik/report-data/lib/reloadRoutes"
import { fuseOptions } from "@planetnik/report-data/lib/search/fuseConfig"
import { SearchDocument, type SearchDocumentKind, SearchIndexPayload } from "@planetnik/report-data/lib/search/types"
import { Duration, Effect, Option, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import Fuse from "fuse.js"

const DEFAULT_RESULTS = 12
const RESULT_LIMIT = 24
const PREFETCH_DELAY = Duration.millis(1500)

/** Where a query matched one of a document's fields: inclusive character ranges. */
export const SearchMatch = Schema.Struct({
  key: Schema.String,
  indices: Schema.Array(Schema.Tuple([Schema.Number, Schema.Number])),
})
export type SearchMatch = typeof SearchMatch.Type

export const SearchResult = Schema.Struct({ item: SearchDocument, matches: Schema.Array(SearchMatch) })
export type SearchResult = typeof SearchResult.Type

export const Props = Schema.Struct({ projectName: Schema.String })
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  DetectedShortcut: { label: Schema.String },
  RequestedIndex: {},
  LoadedIndex: { documents: Schema.Array(SearchDocument) },
  FailedToLoadIndex: { message: Schema.String },
  Opened: {},
  Closed: {},
  TypedQuery: { value: Schema.String },
  MovedDown: {},
  MovedUp: {},
  HoveredResult: { index: Schema.Number },
  PressedEnter: {},
  ChoseResult: {},
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({
  open: Schema.Boolean,
  query: Schema.String,
  index: Schema.Literals(["idle", "loading", "ready", "failed"]),
  error: Schema.Option(Schema.String),
  documents: Schema.Array(SearchDocument),
  results: Schema.Array(SearchResult),
  activeIndex: Schema.Number,
  shortcutLabel: Schema.String,
})
export type Model = typeof Model.Type

const kindLabels: Record<SearchDocumentKind, string> = {
  page: "Pages",
  file: "Files",
  unit: "Units",
  contributor: "People",
  metric: "Metrics",
  extension: "Languages",
  repository: "Repositories",
  team: "Teams",
}

// One Fuse index per set of documents. The Model keeps the same array until a
// new index loads, so the index is built once rather than on every keystroke.
const indexes = new WeakMap<ReadonlyArray<SearchDocument>, Fuse<SearchDocument>>()
const fuseFor = (documents: ReadonlyArray<SearchDocument>): Fuse<SearchDocument> => {
  const existing = indexes.get(documents)
  if (existing !== undefined) return existing
  const fuse = new Fuse(documents, fuseOptions)
  indexes.set(documents, fuse)
  return fuse
}

/** What the dialog lists for a query: the first documents when it is empty. */
export const resultsFor = (documents: ReadonlyArray<SearchDocument>, query: string): ReadonlyArray<SearchResult> => {
  const trimmed = query.trim()
  if (trimmed === "") return documents.slice(0, DEFAULT_RESULTS).map((item) => ({ item, matches: [] }))
  return fuseFor(documents)
    .search(trimmed, { limit: RESULT_LIMIT })
    .map((result) => ({
      item: result.item,
      matches: (result.matches ?? []).flatMap((match) =>
        match.key === undefined || typeof match.value !== "string"
          ? []
          : [{ key: match.key, indices: match.indices.map(([start, end]): readonly [number, number] => [start, end]) }],
      ),
    }))
}

export type ResultGroup = Readonly<{
  label: string
  items: ReadonlyArray<SearchResult & { readonly index: number }>
}>

/** Results grouped by kind, in the order they arrive, each keeping its position. */
export const groupResults = (results: ReadonlyArray<SearchResult>): ReadonlyArray<ResultGroup> => {
  const grouped = new Map<string, Array<SearchResult & { readonly index: number }>>()
  results.forEach((result, index) => {
    const label = kindLabels[result.item.kind]
    const items = grouped.get(label) ?? []
    items.push({ ...result, index })
    grouped.set(label, items)
  })
  return Array.from(grouped, ([label, items]) => ({ label, items }))
}

export type Segment = Readonly<{ text: string; marked: boolean }>

/** `text` cut at the matched ranges, so the view can mark them. */
export const highlightSegments = (
  text: string,
  indices: ReadonlyArray<readonly [number, number]>,
): ReadonlyArray<Segment> => {
  const segments: Array<Segment> = []
  let cursor = 0
  for (const [start, end] of indices) {
    if (cursor < start) segments.push({ text: text.slice(cursor, start), marked: false })
    segments.push({ text: text.slice(start, end + 1), marked: true })
    cursor = end + 1
  }
  if (cursor < text.length || segments.length === 0) segments.push({ text: text.slice(cursor), marked: false })
  return segments
}

const resultId = (index: number): string => `global-search-result-${index}`

/** "⌘K" where the platform's primary modifier is Command, "Ctrl K" elsewhere. */
export const DetectShortcut = Command.make("DetectShortcut", {}, () =>
  Effect.sync(() =>
    Message.DetectedShortcut({
      label: /mac|iphone|ipad|ipod/i.test(globalThis.navigator?.userAgent ?? "") ? "⌘K" : "Ctrl K",
    }),
  ),
)

/** Asks for the index once the page has had a moment to settle. */
export const PrefetchIndex = Command.make("PrefetchIndex", {}, () =>
  Effect.sleep(PREFETCH_DELAY).pipe(Effect.as(Message.RequestedIndex())),
)

// The decoded index outlives the component: Astro's client router remounts the
// header's island on every navigation, and the React version kept its index
// across them the same way.
let cachedDocuments: ReadonlyArray<SearchDocument> | undefined

/** Fetches and decodes the search index, once per page session. */
export const LoadIndex = Command.make("LoadIndex", {}, () =>
  Effect.gen(function* () {
    if (cachedDocuments !== undefined) return Message.LoadedIndex({ documents: cachedDocuments })
    const response = yield* Effect.tryPromise(() => fetch(route("/search-index.json")))
    if (!response.ok)
      return Message.FailedToLoadIndex({ message: `Search index request failed with ${response.status}` })
    const payload = yield* Schema.decodeUnknownEffect(SearchIndexPayload)(
      yield* Effect.tryPromise(() => response.json()),
    )
    cachedDocuments = payload.documents
    return Message.LoadedIndex({ documents: payload.documents })
  }).pipe(
    Effect.catch(() => Effect.succeed(Message.FailedToLoadIndex({ message: "Unable to load search index." }))),
    Effect.catchDefect(() => Effect.succeed(Message.FailedToLoadIndex({ message: "Unable to load search index." }))),
  ),
)

/** Clicks the result's link, so Enter navigates exactly as a click does. */
export const FollowResult = Command.make("FollowResult", { args: { id: Schema.String } }, ({ id }) =>
  Effect.sync(() => {
    const link = document.getElementById(id)
    if (link instanceof HTMLAnchorElement) link.click()
    return Message.ChoseResult()
  }),
)

const SearchInput = Html.ref("GlobalSearchInput", "input")
const ActiveResult = Html.ref("GlobalSearchActiveResult", "a")

const focusInput = HtmlCommand.Focus.make({ ref: SearchInput }).pipe(Command.asNoop)
const revealActive = HtmlCommand.ScrollIntoView.make({ ref: ActiveResult, options: { block: "nearest" } }).pipe(
  Command.asNoop,
)

const closed = (model: Model): Model => ({
  ...model,
  open: false,
  query: "",
  activeIndex: 0,
  results: resultsFor(model.documents, ""),
})

/** True while the index has not been asked for, or the last request failed. */
const needsIndex = (model: Model): boolean => model.index === "idle" || model.index === "failed"

const icon = (h: Html.H<Message>, path: string, size: number, className?: string) =>
  h
    .el("svg")
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      width: String(size),
      height: String(size),
      fill: "currentColor",
      viewBox: "0 0 256 256",
      class: className,
      "aria-hidden": "true",
    })
    .children(h.el("path").attr("d", path))

const MAGNIFYING_GLASS =
  "M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"
const SPINNER_GAP =
  "M136,32V64a8,8,0,0,1-16,0V32a8,8,0,0,1,16,0Zm88,88H192a8,8,0,0,0,0,16h32a8,8,0,0,0,0-16Zm-45.09,47.6a8,8,0,0,0-11.31,11.31l22.62,22.63a8,8,0,0,0,11.32-11.32ZM128,184a8,8,0,0,0-8,8v32a8,8,0,0,0,16,0V192A8,8,0,0,0,128,184ZM77.09,167.6,54.46,190.22a8,8,0,0,0,11.32,11.32L88.4,178.91A8,8,0,0,0,77.09,167.6ZM72,128a8,8,0,0,0-8-8H32a8,8,0,0,0,0,16H64A8,8,0,0,0,72,128ZM65.78,54.46A8,8,0,0,0,54.46,65.78L77.09,88.4A8,8,0,0,0,88.4,77.09Z"
const CLOSE =
  "M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"

const highlighted = (h: Html.H<Message>, text: string, result: SearchResult, key: "title" | "subtitle") =>
  highlightSegments(text, result.matches.find((match) => match.key === key)?.indices ?? []).map((segment) =>
    segment.marked ? h.mark.class("global-search-highlight").children(segment.text) : segment.text,
  )

const META_ID = "global-search-meta"

export const GlobalSearch = Html.component({
  name: "GlobalSearch",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) =>
    $.set({
      open: false,
      query: "",
      index: "idle" as const,
      error: Option.none(),
      documents: [],
      results: [],
      activeIndex: 0,
      shortcutLabel: "Ctrl K",
    }).run(DetectShortcut.make(), PrefetchIndex.make()),
  update: ($, message) => {
    const model = $.model
    const requestIndex = (next: Model) =>
      needsIndex(next)
        ? $.set({ ...next, index: "loading" as const, error: Option.none() }).run(LoadIndex.make())
        : $.set(next)

    return Message.match(message, {
      DetectedShortcut: ({ label }) => ({ ...model, shortcutLabel: label }),
      RequestedIndex: () => requestIndex(model),
      LoadedIndex: ({ documents }): Model => ({
        ...model,
        index: "ready",
        error: Option.none(),
        documents,
        results: resultsFor(documents, model.query),
        activeIndex: 0,
      }),
      FailedToLoadIndex: ({ message }): Model => ({ ...model, index: "failed", error: Option.some(message) }),
      Opened: () => requestIndex({ ...model, open: true }).run(focusInput),
      Closed: () => closed(model),
      TypedQuery: ({ value }) => ({
        ...model,
        query: value,
        results: resultsFor(model.documents, value),
        activeIndex: 0,
      }),
      MovedDown: () =>
        $.set({ ...model, activeIndex: Math.min(model.activeIndex + 1, Math.max(model.results.length - 1, 0)) }).run(
          revealActive,
        ),
      MovedUp: () => $.set({ ...model, activeIndex: Math.max(model.activeIndex - 1, 0) }).run(revealActive),
      HoveredResult: ({ index }) => ({ ...model, activeIndex: index }),
      PressedEnter: () =>
        model.results[model.activeIndex] === undefined
          ? $.set(model)
          : $.set(model).run(FollowResult.make({ id: resultId(model.activeIndex) })),
      ChoseResult: () => closed(model),
    })
  },
  subscriptions: ($) => [
    HtmlSubscription.shortcuts([
      { key: "k", mod: true, whileTyping: true, whileModal: true, message: Message.Opened() },
      // Escape is only taken while the search is open, so it is not cancelled
      // for anything else on the page.
      ...($.model.open ? [{ key: "Escape", whileTyping: true, whileModal: true, message: Message.Closed() }] : []),
    ]),
  ],
  view: (h, model) => {
    const loading = model.index === "loading"
    const groups = groupResults(model.results)

    const trigger = h.button
      .class("global-search-trigger")
      .attrs({
        type: "button",
        "aria-haspopup": "dialog",
        "aria-expanded": `${model.open}`,
        "aria-controls": META_ID,
      })
      .on("click", Message.Opened())
      .on("pointerenter", Message.RequestedIndex())
      .on("focus", Message.RequestedIndex())
      .children(
        icon(h, MAGNIFYING_GLASS, 16),
        h.span.class("global-search-trigger-label").children("Search"),
        h.span.class("global-search-trigger-shortcut").children(model.shortcutLabel),
      )

    if (!model.open) return h.div.class("global-search-root").children(trigger)

    const result = (item: SearchResult & { readonly index: number }) => {
      const link = h.a
        .class("global-search-result")
        .attrs({
          id: resultId(item.index),
          href: item.item.route,
          "data-active": `${item.index === model.activeIndex}`,
          "data-astro-reload": shouldBypassClientRouter(item.item.route) ? "" : undefined,
        })
        .on("pointerenter", Message.HoveredResult({ index: item.index }))
        .on("click", Message.ChoseResult())
      return (item.index === model.activeIndex ? link.ref(ActiveResult) : link).children(
        h.div
          .class("global-search-result-main")
          .children(
            h.div.class("global-search-result-title").children(...highlighted(h, item.item.title, item, "title")),
            item.item.subtitle === undefined || item.item.subtitle === ""
              ? null
              : h.div
                  .class("global-search-result-subtitle")
                  .children(...highlighted(h, item.item.subtitle, item, "subtitle")),
            h.div.class("global-search-result-route").children(item.item.route),
          ),
      )
    }

    const body = Option.match(model.error, {
      onSome: (error) => h.div.class("global-search-error").children(error),
      onNone: () =>
        loading && model.results.length === 0
          ? h.div.class("global-search-loading").children("Loading search index…")
          : groups.length === 0
            ? h.div.class("global-search-empty").children(`No matches for “${model.query}”.`)
            : groups.map((group) =>
                h.section
                  .class("global-search-group")
                  .children(h.div.class("global-search-group-label").children(group.label), ...group.items.map(result)),
              ),
    })

    return h.div.class("global-search-root").children(
      trigger,
      h.button
        .class("global-search-overlay")
        .attrs({ type: "button", "aria-label": "Close search" })
        .on("click", Message.Closed()),
      h.div
        .class("global-search-dialog")
        .attrs({ role: "dialog", "aria-modal": "true", "aria-labelledby": META_ID })
        .children(
          h.div.class("global-search-header").children(
            h.div.class("global-search-input-wrap").children(
              loading ? icon(h, SPINNER_GAP, 18, "global-search-spinner") : icon(h, MAGNIFYING_GLASS, 18),
              h.input
                .ref(SearchInput)
                .class("global-search-input")
                .attr("placeholder", `Search ${h.props.projectName} reports, files, units, and metrics`)
                .value(model.query)
                .on("input", ({ value }) => Message.TypedQuery({ value }))
                .on(
                  "keydown",
                  ({ key }) =>
                    key === "ArrowDown"
                      ? Message.MovedDown()
                      : key === "ArrowUp"
                        ? Message.MovedUp()
                        : key === "Enter"
                          ? Message.PressedEnter()
                          : undefined,
                  { preventDefault: true },
                ),
            ),
            h.button
              .class("global-search-close")
              .attrs({ type: "button", "aria-label": "Close search" })
              .on("click", Message.Closed())
              .children(icon(h, CLOSE, 16)),
          ),
          h.div
            .class("global-search-meta")
            .attr("id", META_ID)
            .children("Site search across pages, files, units, people, metrics, and language summaries."),
          h.div.class("global-search-results").children(body),
        ),
    )
  },
})
