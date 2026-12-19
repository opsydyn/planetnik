/**
 * The landscape's cross-repository contributor topology: period tabs, a summary
 * of the period, its collaboration graph and its strongest connections. The
 * Effect UI port of the React site's `LandscapeTopologyExplorer`; the page's
 * global `topo-*` styles dress both.
 */
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

import { ForceGraph, ForceGraphEdge, ForceGraphNode } from "../graphs/forceGraph.js"

const STRONGEST_LIMIT = 25

const Connection = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  sharedFilesCount: Schema.Number,
  sharedFiles: Schema.Array(Schema.String),
})

const MostConnected = Schema.Struct({
  email: Schema.String,
  displayName: Schema.String,
  connectionCount: Schema.Number,
})

const Period = Schema.Struct({
  periodKey: Schema.String,
  periodLabel: Schema.String,
  contributorCount: Schema.Number,
  connectionCount: Schema.Number,
  cMean: Schema.Number,
  mostConnectedContributor: Schema.NullOr(MostConnected),
  strongestConnections: Schema.Array(Connection),
})

export const Section = Schema.Struct({
  periodKey: Schema.String,
  periodLabel: Schema.String,
  connectionCount: Schema.Number,
  period: Period,
  nodes: Schema.Array(ForceGraphNode),
  edges: Schema.Array(ForceGraphEdge),
  isTrimmed: Schema.Boolean,
  visibleCount: Schema.Number,
})
export type Section = typeof Section.Type

export const Props = Schema.Struct({
  sections: Schema.Array(Section),
  helpText: Schema.optionalKey(Schema.String),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  SelectedPeriod: { periodKey: Schema.String },
})
export type Message = typeof Message.Type

/** The selected period's key. */
export const Model = Schema.String
export type Model = typeof Model.Type

export const update = (_selected: Model, message: Message): Model =>
  Message.match(message, { SelectedPeriod: ({ periodKey }) => periodKey })

const count = (value: number): string => value.toLocaleString("en-US")

/** The period to open with: the first with any links, so the page does not open on an empty graph. */
const firstWithLinks = (sections: ReadonlyArray<Section>): Section | undefined =>
  sections.find((section) => section.connectionCount > 0) ?? sections[0]

export const LandscapeTopologyExplorer = Html.component({
  name: "LandscapeTopologyExplorer",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) => firstWithLinks($.props.sections)?.periodKey ?? "all_time",
  update: ($, message) => update($.model, message),
  view: (h, selectedKey) => {
    const { sections, helpText } = h.props
    const selected = sections.find((section) => section.periodKey === selectedKey) ?? firstWithLinks(sections)

    if (selected === undefined) {
      return h.div.class("topo-empty").children(h.p.children("No landscape topology data was exported."))
    }

    const { period } = selected
    const card = (value: string, label: string, valueClass = "topo-card-value") =>
      h.div
        .class("topo-card")
        .children(h.div.class(valueClass).children(value), h.div.class("topo-card-label").children(label))

    const footerNote = selected.isTrimmed
      ? `Showing the strongest ${count(selected.visibleCount)} of ${count(period.connectionCount)} cross-repository contributor links in ${period.periodLabel}.`
      : `Showing ${count(period.connectionCount)} cross-repository contributor links in ${period.periodLabel}.`

    return h.div.class("topo-explorer").children(
      h.div.class("topo-periods").children(
        ...sections.map((section) =>
          h.button
            .class(section.periodKey === selected.periodKey ? "topo-period-btn active" : "topo-period-btn")
            .attrs({
              type: "button",
              "aria-pressed": section.periodKey === selected.periodKey ? "true" : "false",
              // A period with no links would open an empty graph; its count still says why it is off.
              disabled: section.connectionCount === 0 && section.periodKey !== selected.periodKey ? "" : undefined,
            })
            .on("click", Message.SelectedPeriod({ periodKey: section.periodKey }))
            .children(section.periodLabel, h.span.class("topo-period-count").children(count(section.connectionCount))),
        ),
      ),
      h.div
        .class("topo-cards")
        .children(
          card(count(period.contributorCount), "Contributors"),
          card(count(period.connectionCount), "Connections"),
          card(period.cMean.toFixed(1), "Mean Coordination"),
          card(
            period.mostConnectedContributor?.displayName ?? "—",
            "Most Connected",
            "topo-card-value topo-card-value--name",
          ),
        ),
      h.section.class("topo-section").children(
        h.h3.children("Collaboration Graph"),
        selected.isTrimmed
          ? h.p
              .class("topo-hint")
              .children(
                `Visualizing the strongest ${count(selected.visibleCount)} of ${count(period.connectionCount)} links to keep the graph responsive.`,
              )
          : null,
        ForceGraph(h, {
          props: {
            nodes: selected.nodes,
            edges: selected.edges,
            title: "Collaboration graph",
            footerNote,
            ...(helpText === undefined ? {} : { description: helpText }),
          },
        }),
      ),
      h.section
        .class("topo-section")
        .children(
          h.h3.children("Strongest Connections"),
          h.div
            .class("topo-table-wrap")
            .children(
              h.table
                .class("topo-table")
                .children(
                  h.thead.children(
                    h.tr.children(
                      h.th.children("Contributor 1"),
                      h.th.children("Contributor 2"),
                      h.th.children("Shared Files"),
                    ),
                  ),
                  h.tbody.children(
                    ...period.strongestConnections
                      .slice(0, STRONGEST_LIMIT)
                      .map((connection) =>
                        h.tr.children(
                          h.td.children(h.code.children(connection.from)),
                          h.td.children(h.code.children(connection.to)),
                          h.td.class("topo-num").children(count(connection.sharedFilesCount)),
                        ),
                      ),
                  ),
                ),
            ),
        ),
    )
  },
})
