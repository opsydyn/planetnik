/**
 * Team topology: contributors linked by the files they share, as summary
 * cards, a structured graph, the selected contributor's profile, a
 * force-directed view and the strongest connections.
 *
 * Replaces the React `TopologyGraph`. Its structured view drew React Flow
 * cards placed by dagre; this draws ZLOZ cards on a read-only editor, placed
 * by ZLOZ's ELK adapter top to bottom as dagre placed them, or by its force
 * adapter when the reader picks the force layout. Selecting a card selects
 * the contributor, as clicking a React Flow node did.
 */

import {
  applyPreviewLayout,
  createEditor,
  type EditorState,
  type LayoutRequest,
  type LayoutResult,
  layoutRequest,
  parseGraph,
  serializeGraph,
  updateEditor,
  type ZlozEdge,
} from "@opsydyn/foldkit-zloz"
import { BrowserInput, graphSurface } from "@opsydyn/foldkit-zloz/effect-ui"
import { createElkLayout } from "@opsydyn/foldkit-zloz-elk"
import { createForceLayout } from "@opsydyn/foldkit-zloz-force"
import { supportsForceLayout } from "@opsydyn/foldkit-zloz-force/eligibility"
import { buildContributorForceGraph } from "@planetnik/report-data/lib/forceGraph"
import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { ForceGraph, type ForceGraphEdge, type ForceGraphNode } from "../graphs/forceGraph.js"
import {
  buildStructuredTopologyEdges,
  buildTopologyGraph,
  ContributorImpact,
  contributorPills,
  defaultSelectedContributor,
  DIMENSION_LABELS,
  edgeThickness,
  nodeData,
  PeopleDep,
  strongestEdges,
  topologyStats,
} from "./topologyData.js"

// The canvas takes the site's colours, so it follows the light and dark themes.
const CANVAS_THEME = {
  tokens: {
    background: "var(--color-card)",
    canvasBorder: "var(--color-border)",
    gridLine: "var(--color-border)",
    gridDot: "var(--color-border)",
    nodeBorder: "transparent",
    nodeRadius: "var(--radius-card)",
    inputPort: "var(--color-text-muted)",
    outputPort: "var(--color-accent)",
    portBorder: "var(--color-card)",
    controlColor: "var(--color-text-muted)",
    edge: "var(--color-text-muted)",
    selection: "var(--color-accent)",
    selectionBackground: "var(--color-accent-soft)",
  },
} as const

// dagre's gap between cards in a rank; ELK takes one spacing for both.
const LAYOUT_SPACING = 80

export const LayoutMode = Schema.Literals(["layered", "force"])
export type LayoutMode = typeof LayoutMode.Type

export const Props = Schema.Struct({
  /** Contributor links by period, in the order the period picker lists them. */
  periods: Schema.Record(Schema.String, Schema.Array(PeopleDep)),
  /** Each period's contributor-impact ranking, best first. */
  impactPeriods: Schema.Record(Schema.String, Schema.Array(ContributorImpact)),
  /** Each contributor's page, by email. Contributors without one are not linked. */
  contributorHrefs: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  componentsHref: Schema.optionalKey(Schema.NullOr(Schema.String)),
  forceGraphHelp: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  SelectedPeriod: { period: Schema.String },
  SelectedLayout: { mode: LayoutMode },
  ClickedFitView: {},
  ObservedCanvasInput: { event: BrowserInput },
  CompletedLayout: { result: Schema.Unknown },
  FailedLayout: { requestId: Schema.String },
})
export type Message = typeof Message.Type

// The editor and its layout request are ZLOZ's own records; like ZLOZ's demo
// host, the Model keeps them as JSON for the island's server render.
export const Model = Schema.Struct({
  selectedPeriod: Schema.String,
  selectedEmail: Schema.NullOr(Schema.String),
  layout: LayoutMode,
  editor: Schema.fromJsonString(Schema.Unknown),
  active: Schema.NullOr(Schema.fromJsonString(Schema.Unknown)),
  sequence: Schema.Number,
  /** Fit the camera once the canvas has measured itself. */
  fitPending: Schema.Boolean,
  layoutFailed: Schema.Boolean,
})
export type Model = Readonly<{
  selectedPeriod: string
  selectedEmail: string | null
  layout: LayoutMode
  editor: EditorState
  active: LayoutRequest | null
  sequence: number
  fitPending: boolean
  layoutFailed: boolean
}>

/** Places the cards with ELK, top to bottom, or with the force layout. */
export const ArrangeTopology = Command.make(
  "ArrangeTopology",
  {
    args: { json: Schema.String, requestId: Schema.String, revision: Schema.Number, mode: LayoutMode },
    mode: "switch",
  },
  ({ json, requestId, revision, mode }) =>
    Effect.tryPromise(() => {
      const engine =
        mode === "force" ? createForceLayout() : createElkLayout({ direction: "DOWN", spacing: LAYOUT_SPACING })
      return engine({ requestId, revision, graph: parseGraph(json) })
    }).pipe(
      Effect.match({
        onSuccess: (result) => Message.CompletedLayout({ result }),
        onFailure: () => Message.FailedLayout({ requestId }),
      }),
    ),
)

const periodEdges = (props: Props, period: string): ReadonlyArray<PeopleDep> => props.periods[period] ?? []
const periodImpact = (props: Props, period: string): ReadonlyArray<ContributorImpact> =>
  props.impactPeriods[period] ?? []
const impactMap = (props: Props, period: string): ReadonlyMap<string, ContributorImpact> =>
  new Map(periodImpact(props, period).map((contributor) => [contributor.email, contributor]))

/** A fresh read-only editor for the links the structured view draws, keeping the measured canvas. */
const editorFor = (props: Props, period: string, selected: string | null, previous?: EditorState): EditorState => {
  const structured = buildStructuredTopologyEdges(periodEdges(props, period), selected)
  const editor = createEditor(buildTopologyGraph(structured.edges, impactMap(props, period)), { readOnly: true })
  return previous === undefined ? editor : { ...editor, surface: previous.surface }
}

/** The model with a layout requested for its current graph, and the Command that runs it. */
const arrange = (model: Model) => {
  const sequence = model.sequence + 1
  const mode = model.layout === "force" && supportsForceLayout(model.editor.graph) ? "force" : "layered"
  const active = layoutRequest(model.editor, `topology-layout-${sequence}`)
  return {
    model: { ...model, active, sequence, layoutFailed: false },
    command: ArrangeTopology.make({
      json: serializeGraph(active.graph),
      requestId: active.requestId,
      revision: active.revision,
      mode,
    }),
  }
}

const fitIfReady = (model: Model): Model =>
  model.fitPending && model.active === null && model.editor.surface !== null
    ? { ...model, editor: updateEditor(model.editor, { type: "FitViewClicked" }), fitPending: false }
    : model

const withSelection = (props: Props, model: Model, email: string): Model => {
  if (email === model.selectedEmail) return model
  const edges = periodEdges(props, model.selectedPeriod)
  // A capped graph is rebuilt round the selected contributor's links.
  const capped = buildStructuredTopologyEdges(edges, model.selectedEmail).isCapped
  return capped
    ? { ...model, selectedEmail: email, editor: editorFor(props, model.selectedPeriod, email, model.editor) }
    : { ...model, selectedEmail: email }
}

export const initialModel = (props: Props): Model => {
  const period = Object.keys(props.periods)[0] ?? "All Time"
  const selectedEmail = defaultSelectedContributor(periodEdges(props, period), periodImpact(props, period))
  return {
    selectedPeriod: period,
    selectedEmail,
    layout: "layered",
    editor: editorFor(props, period, selectedEmail),
    active: null,
    sequence: 0,
    fitPending: true,
    layoutFailed: false,
  }
}

// The force view's graph depends only on a period's links, so it is built
// once per period; the force graph then keeps its layout between renders.
const forceGraphs = new WeakMap<
  ReadonlyArray<PeopleDep>,
  Readonly<{ nodes: ReadonlyArray<ForceGraphNode>; edges: ReadonlyArray<ForceGraphEdge> }>
>()

const forceGraphFor = (edges: ReadonlyArray<PeopleDep>, hrefs: Readonly<Record<string, string>> | undefined) => {
  const found = forceGraphs.get(edges)
  if (found !== undefined) return found
  const graph = buildContributorForceGraph(edges.map((edge) => ({ ...edge, files: [...edge.files] })))
  const built = {
    nodes: graph.nodes.map(({ href: _href, meta, ...node }) => {
      const href = hrefs?.[node.id]
      return { ...node, ...(meta === undefined ? {} : { meta }), ...(href === undefined ? {} : { href }) }
    }),
    edges: graph.edges.map(({ meta, ...edge }) => ({ ...edge, ...(meta === undefined ? {} : { meta }) })),
  }
  forceGraphs.set(edges, built)
  return built
}

const score = (value: number): string => value.toFixed(1)

export const TopologyGraph = Html.component({
  name: "TopologyGraph",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) => {
    const { model, command } = arrange(initialModel($.props))
    return $.set(model).run(command)
  },
  update: ($, message) => {
    // SAFETY: only this component builds the editor and layout request it keeps.
    const model = $.model as Model
    const props = $.props
    const rearranged = (next: Model) => {
      const { model: arranged, command } = arrange(next)
      return $.set(arranged).run(command)
    }
    return Message.match(message, {
      SelectedPeriod: ({ period }) => {
        const edges = periodEdges(props, period)
        const inGraph = edges.some((edge) => edge.from === model.selectedEmail || edge.to === model.selectedEmail)
        const selectedEmail = inGraph
          ? model.selectedEmail
          : defaultSelectedContributor(edges, periodImpact(props, period))
        return rearranged({
          ...model,
          selectedPeriod: period,
          selectedEmail,
          editor: editorFor(props, period, selectedEmail, model.editor),
          fitPending: true,
        })
      },
      SelectedLayout: ({ mode }) =>
        mode === model.layout ? model : rearranged({ ...model, layout: mode, fitPending: true }),
      ClickedFitView: () => ({ ...model, editor: updateEditor(model.editor, { type: "FitViewClicked" }) }),
      ObservedCanvasInput: ({ event }) => {
        const editor = updateEditor(model.editor, event)
        const selected = editor.selectedNodes.length === 1 ? editor.selectedNodes[0]! : null
        const next = fitIfReady({ ...model, editor })
        if (selected === null) return next
        const selectedModel = withSelection(props, next, selected)
        return selectedModel.editor === next.editor ? selectedModel : rearranged({ ...selectedModel, fitPending: true })
      },
      CompletedLayout: ({ result }) => {
        // SAFETY: ArrangeTopology returns a ZLOZ adapter's validated result.
        const layout = result as LayoutResult
        if (model.active === null || model.active.requestId !== layout.requestId) return model
        return fitIfReady({ ...model, editor: applyPreviewLayout(model.editor, model.active, layout), active: null })
      },
      FailedLayout: ({ requestId }) =>
        model.active?.requestId === requestId ? fitIfReady({ ...model, active: null, layoutFailed: true }) : model,
    })
  },
  view: (h, rawModel) => {
    // SAFETY: as in update.
    const model = rawModel as Model
    const props = h.props
    const period = model.selectedPeriod
    const edges = periodEdges(props, period)
    const contributors = periodImpact(props, period)
    const byEmail = impactMap(props, period)
    const stats = topologyStats(edges)
    const structured = buildStructuredTopologyEdges(edges, model.selectedEmail)
    const glue = contributors.filter((contributor) => contributor.is_glue)
    const snacking = contributors.filter((contributor) => contributor.is_snacking)
    const topGlue = glue[0]
    const topSnack = snacking.toSorted((left, right) => right.snacking_score - left.snacking_score)[0]
    const selected = model.selectedEmail === null ? undefined : byEmail.get(model.selectedEmail)
    const hrefOf = (email: string): string | undefined => props.contributorHrefs?.[email]
    const maxCount = Math.max(1, ...structured.edges.map((edge) => edge.count))
    const forceAvailable = supportsForceLayout(model.editor.graph)

    const card = (value: string, label: string, wide = false) =>
      h.div
        .class("topology-card")
        .children(
          h.div
            .class(wide ? "topology-card__value topology-card__value--name" : "topology-card__value")
            .children(value),
          h.div.class("topology-card__label").children(label),
        )

    const metric = (value: string, label: string, tone?: string) =>
      h.div
        .class("topology-metric")
        .children(
          h.div
            .class(
              tone === undefined ? "topology-metric__value" : `topology-metric__value topology-metric__value--${tone}`,
            )
            .children(value),
          h.div.class("topology-metric__label").children(label),
        )

    const person = (email: string) => {
      const href = hrefOf(email)
      const contributor = byEmail.get(email)
      return h.div
        .class("topology-person")
        .children(
          href === undefined ? h.span.children(email) : h.a.attr("href", href).children(email),
          h.div
            .class("topology-chips")
            .children(
              ...contributorPills(contributor).map((pill) =>
                h.span.class(`topology-chip topology-chip--${pill.kind}`).children(pill.label),
              ),
            ),
        )
    }

    const isSelectedEdge = (edge: ZlozEdge): boolean =>
      model.selectedEmail !== null &&
      (edge.source.node === model.selectedEmail || edge.target.node === model.selectedEmail)

    const canvas = graphSurface(h, model.editor, {
      id: "topology-structured",
      label: "Contributor topology",
      onInput: (event) => Message.ObservedCanvasInput({ event: Schema.decodeUnknownSync(BrowserInput)(event) }),
      theme: CANVAS_THEME,
      wheelNavigation: "zoom",
      doubleClickZoom: true,
      edgeAppearance: (edge) => {
        const count =
          typeof edge.data === "object" && edge.data !== null && "count" in edge.data ? Number(edge.data.count) : 1
        return {
          stroke: isSelectedEdge(edge) ? "var(--color-accent)" : "var(--color-text-muted)",
          strokeWidth: edgeThickness(count, maxCount),
        }
      },
      edgeEditing: {
        onEdit: (event) => Message.ObservedCanvasInput({ event: Schema.decodeUnknownSync(BrowserInput)(event) }),
      },
      renderNodeShell: ({ node, selected: isSelected }, builder) => {
        const data = nodeData(node)
        const pills = contributorPills(byEmail.get(node.id))
        return {
          className: "topology-node",
          dataAttributes: {
            "data-selected": node.id === model.selectedEmail || isSelected ? "true" : "false",
            "data-glue": data.glue ? "true" : "false",
            "data-snack": data.snack ? "true" : "false",
          },
          style: { background: data.color },
          controls: false,
          // The title is the card's select button, so the name and pills both live in it.
          title: {
            className: "topology-node__title",
            description: data.title,
            content:
              pills.length === 0
                ? node.label
                : builder.span
                    .class("topology-node__face")
                    .children(
                      builder.span.children(node.label),
                      builder.span
                        .class("topology-node__pills")
                        .children(
                          ...pills.map((pill) =>
                            builder.span
                              .class(`topology-node__pill topology-node__pill--${pill.kind}`)
                              .children(pill.label),
                          ),
                        ),
                    ),
          },
        }
      },
    })

    const forceGraph = forceGraphFor(edges, props.contributorHrefs)

    return h.div.class("topology").children(
      h.div
        .class("topology-cards")
        .children(
          card(String(stats.contributorCount), "Contributors"),
          card(stats.connectionCount.toLocaleString(), "Connections"),
          card(String(glue.length), "Glue Contributors"),
          card(String(snacking.length), "Snacking Risk"),
          card(stats.mostConnected, `Most Connected (${stats.maxConnections})`, true),
          card(
            topGlue?.display_name || "None",
            `Top Glue (${topGlue === undefined ? "0.0" : score(topGlue.glue_score)})`,
            true,
          ),
          card(
            topSnack?.display_name || "None",
            `Snack Risk (${topSnack === undefined ? "0.0" : score(topSnack.snacking_score)})`,
            true,
          ),
        ),
      h.section.class("topology-section").children(
        h.div.class("topology-section__header").children(
          h.div
            .class("topology-section__heading")
            .children(
              h.h3.children("Contributor Topology"),
              structured.isCapped
                ? h.p
                    .class("topology-note")
                    .children(
                      `Structured view is showing the strongest ${structured.edges.length.toLocaleString()} link${
                        structured.edges.length === 1 ? "" : "s"
                      } across ${structured.displayedNodeCount.toLocaleString()} of ${structured.totalNodeCount.toLocaleString()} contributors for responsiveness. The force-directed view below keeps the full ${edges.length.toLocaleString()}-link graph.`,
                    )
                : null,
            ),
          h.div.class("topology-controls").children(
            h.div
              .class("topology-layouts")
              .attrs({ role: "group", "aria-label": "Layout" })
              .children(
                h.button
                  .class("topology-layout")
                  .attrs({ type: "button", "aria-pressed": model.layout === "layered" ? "true" : "false" })
                  .on("click", Message.SelectedLayout({ mode: "layered" }))
                  .children("Layered"),
                h.button
                  .class("topology-layout")
                  .attrs({
                    type: "button",
                    "aria-pressed": model.layout === "force" ? "true" : "false",
                    disabled: forceAvailable ? undefined : "",
                    title: forceAvailable ? undefined : "The force layout places up to 100 contributors.",
                  })
                  .on("click", Message.SelectedLayout({ mode: "force" }))
                  .children("Force"),
              ),
            h.button
              .class("topology-layout")
              .attr("type", "button")
              .on("click", Message.ClickedFitView())
              .children("Fit view"),
            h.select
              .class("topology-period")
              .attr("aria-label", "Period")
              .value(period)
              .on("change", ({ value }) => Message.SelectedPeriod({ period: value }))
              .children(
                ...Object.keys(props.periods).map((key) =>
                  h.option.attrs({ value: key, selected: key === period ? "" : undefined }).children(key),
                ),
              ),
          ),
        ),
        h.div
          .class("topology-canvas")
          .attr("data-arranging", model.active === null ? "false" : "true")
          .children(
            canvas,
            model.layoutFailed
              ? h.p
                  .class("topology-canvas__notice")
                  .attr("role", "status")
                  .children("The layout could not be computed.")
              : null,
          ),
      ),
      h.div
        .class("topology-panels")
        .children(
          h.div
            .class("topology-panel")
            .children(
              h.div
                .class("topology-panel__header")
                .children(
                  h.div
                    .class("topology-panel__who")
                    .children(
                      h.h3.children("Selected Contributor"),
                      selected === undefined
                        ? h.p
                            .class("topology-muted")
                            .children(
                              "Select a contributor node to inspect their glue, snacking, and structural impact profile.",
                            )
                        : h.div.children(
                            h.div
                              .class("topology-panel__name")
                              .children(selected.display_name || selected.email.split("@")[0] || selected.email),
                            h.div.class("topology-panel__email").children(selected.email),
                          ),
                    ),
                  selected !== undefined && hrefOf(selected.email) !== undefined
                    ? h.a
                        .class("topology-link")
                        .attr("href", hrefOf(selected.email)!)
                        .children("Open contributor detail")
                    : null,
                ),
              selected === undefined
                ? null
                : h.div
                    .class("topology-panel__body")
                    .children(
                      h.div
                        .class("topology-chips")
                        .children(
                          selected.is_glue
                            ? h.span.class("topology-chip topology-chip--glue").children("Glue contributor")
                            : null,
                          selected.is_snacking
                            ? h.span.class("topology-chip topology-chip--snack").children("Snacking risk")
                            : null,
                          h.span.class("topology-chip").children(DIMENSION_LABELS[selected.dominant_dimension]),
                        ),
                      h.p.class("topology-muted").children(selected.reasons.join(" • ")),
                      h.div
                        .class("topology-metrics")
                        .children(
                          metric(score(selected.glue_score), "Glue score", "glue"),
                          metric(score(selected.snacking_score), "Snack risk", "snack"),
                          metric(score(selected.structural_impact_score), "Structural impact", "accent"),
                          metric(score(selected.visible_activity_score), "Visible activity"),
                        ),
                    ),
            ),
          h.div
            .class("topology-panel")
            .children(
              h.h3.children("Top Components & Reach"),
              selected === undefined
                ? h.p
                    .class("topology-muted")
                    .children(
                      "Use the graph to inspect where an individual contributor is acting as glue, where their work looks narrowly visible, and which components they are shaping.",
                    )
                : h.div
                    .class("topology-panel__body")
                    .children(
                      h.div
                        .class("topology-metrics")
                        .children(
                          metric(String(selected.collaborator_count), "Collaborators"),
                          metric(selected.shared_files_count.toLocaleString(), "Shared file links"),
                          metric(selected.files_touched.toLocaleString(), "Files touched"),
                          metric(selected.components_touched.toLocaleString(), "Components touched"),
                        ),
                      h.div
                        .class("topology-components")
                        .children(
                          ...selected.top_components
                            .slice(0, 3)
                            .map((component) =>
                              h.div
                                .class("topology-component")
                                .children(
                                  h.div.children(
                                    h.div.class("topology-component__name").children(component.name),
                                    h.div
                                      .class("topology-muted")
                                      .children(`${component.files} files • ${component.commits} commits`),
                                  ),
                                  props.componentsHref === undefined || props.componentsHref === null
                                    ? null
                                    : h.a
                                        .class("topology-link topology-link--secondary")
                                        .attr("href", props.componentsHref)
                                        .children("Components"),
                                ),
                            ),
                        ),
                    ),
            ),
        ),
      h.section.class("topology-section").children(
        h.div
          .class("topology-section__heading")
          .children(
            h.h3.children("Force-Directed View"),
            h.p
              .class("topology-muted")
              .children(
                "A second graph view for the same period. Dense clusters surface collaboration hotspots, while longer bridges make cross-team touch points easier to spot.",
              ),
          ),
        ForceGraph(h, {
          key: period,
          props: {
            nodes: forceGraph.nodes,
            edges: forceGraph.edges,
            title: "Contributor collaboration network",
            emptyMessage:
              "Not enough contributor links are available to render the force-directed view for this period.",
            footerNote: `Showing ${edges.length.toLocaleString()} contributor link${edges.length === 1 ? "" : "s"} for ${period}.`,
            ...(props.forceGraphHelp === undefined ? {} : { description: props.forceGraphHelp }),
          },
        }),
      ),
      h.section
        .class("topology-section")
        .children(
          h.h3.children("Strongest Connections"),
          h.table
            .class("topology-table")
            .children(
              h.thead.children(
                h.tr.children(
                  h.th.attr("scope", "col").children("Contributor 1"),
                  h.th.attr("scope", "col").children("Contributor 2"),
                  h.th.class("topology-table__num").attr("scope", "col").children("Shared Files"),
                ),
              ),
              h.tbody.children(
                ...strongestEdges(edges).map((edge) =>
                  h.tr.children(
                    h.td.children(person(edge.from)),
                    h.td.children(person(edge.to)),
                    h.td.class("topology-table__num").children(String(edge.count)),
                  ),
                ),
              ),
            ),
        ),
    )
  },
})
