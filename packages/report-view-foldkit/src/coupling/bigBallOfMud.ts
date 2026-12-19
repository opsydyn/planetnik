/**
 * The "big ball of mud" coupling chart: the codebase's average load, balance
 * and risk in a central ball, ringed by the four coupling dimensions, with the
 * riskiest components orbiting it.
 *
 * Replaces the React/visx `BigBallOfMudChart`, with its behaviour: a component
 * is selected by click, focus or Enter/Space and described under the chart;
 * critical components pulse, and the pulse can be turned off; it stays off for
 * a reader who asks for reduced motion; and `?alert-test` in the address
 * simulates an alert, pulsing the first three components when none is
 * critical. The page is static, so the chart reads the address itself.
 */

import { arc } from "@opsydyn/foldkit-viz/shape/arc"
import { pie } from "@opsydyn/foldkit-viz/shape/pie"
import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"

import { CARD_WIDTH } from "../scaffold/layout.js"
import { chartColors, seriesColor } from "../scaffold/palette.js"
import { accessibleName } from "../scaffold/render.js"
import { slicePad } from "../scaffold/arcs.js"

const HEIGHT = 470
const DETAIL_HEIGHT = 116
const ORBITING = 14
const LABELLED = 8

const RiskTier = Schema.Literals(["Low", "Medium", "High", "Critical"])
const Dimension = Schema.Literals(["staticCoupling", "temporalCoupling", "coordinationCoupling", "knowledgeRisk"])

/** The fields of report-data's coupling snapshot the chart reads. */
export const CouplingSnapshot = Schema.Struct({
  id: Schema.String,
  component: Schema.String,
  files: Schema.Number,
  loc: Schema.Number,
  staticCoupling: Schema.Number,
  temporalCoupling: Schema.Number,
  coordinationCoupling: Schema.Number,
  knowledgeRisk: Schema.Number,
  systemicRisk: Schema.Number,
  riskTier: RiskTier,
  dominantDimension: Dimension,
  explainability: Schema.Array(Schema.String),
})
export type CouplingSnapshot = typeof CouplingSnapshot.Type

/** The fields of report-data's balanced coupling model the chart reads. */
export const CouplingModel = Schema.Struct({
  snapshots: Schema.Array(CouplingSnapshot),
  aggregate: Schema.Struct({
    averageLoad: Schema.Number,
    averageBalance: Schema.Number,
    averageRisk: Schema.Number,
    maxRisk: Schema.Number,
    overloadedComponents: Schema.Number,
    topRiskComponent: Schema.optional(Schema.String),
    dimensionMix: Schema.Array(Schema.Struct({ id: Dimension, value: Schema.Number, color: Schema.String })),
  }),
})
export type CouplingModel = typeof CouplingModel.Type

export const Props = Schema.Struct({
  model: CouplingModel,
  /** Simulate an alert, as `?alert-test` does. */
  alertTest: Schema.optionalKey(Schema.Boolean),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  ReadAlertTestQuery: { enabled: Schema.Boolean },
  ChangedReducedMotion: { reduce: Schema.Boolean },
  SelectedComponent: { id: Schema.String },
  ToggledAlerts: {},
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({
  selectedId: Schema.String,
  alertTest: Schema.Boolean,
  alertsEnabled: Schema.Boolean,
})
export type Model = typeof Model.Type

/** Whether the address asks for an alert test, as the React chart read it. */
export const ReadAlertTest = Command.make("ReadAlertTest", {}, () =>
  Effect.sync(() => {
    const params = new URLSearchParams(globalThis.location?.search ?? "")
    return Message.ReadAlertTestQuery({ enabled: params.has("alert-test") || params.has("-alert-test") })
  }),
)

const RISK_COLORS: Record<CouplingSnapshot["riskTier"], string> = {
  Low: chartColors.green,
  Medium: chartColors.yellow,
  High: chartColors.orange,
  Critical: chartColors.red,
}

/**
 * The components that pulse: the critical ones, or, in an alert test with
 * nothing critical, the first three that orbit.
 */
export const pulseIds = (model: CouplingModel, alertTest: boolean): ReadonlySet<string> => {
  const critical = model.snapshots.filter((snapshot) => snapshot.riskTier === "Critical")
  if (alertTest && critical.length === 0) {
    return new Set(model.snapshots.slice(0, Math.min(3, ORBITING)).map((snapshot) => snapshot.id))
  }
  return new Set(critical.map((snapshot) => snapshot.id))
}

const truncateLabel = (label: string): string => (label.length > 18 ? `${label.slice(0, 16)}…` : label)

const pressure = (dimension: CouplingSnapshot["dominantDimension"]): string =>
  dimension.replace("Coupling", "").replace("knowledgeRisk", "knowledge")

const snapshotText = (snapshot: CouplingSnapshot): string =>
  `${snapshot.component}: risk ${snapshot.systemicRisk.toFixed(1)}, ${snapshot.riskTier}. ${pressure(
    snapshot.dominantDimension,
  )} pressure. ${snapshot.files} files, ${snapshot.loc.toLocaleString()} LOC`

const isActivation = ({ key }: { readonly key: string }): boolean => key === "Enter" || key === " "

export const BigBallOfMud = Html.component({
  name: "BigBallOfMud",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) => {
    const alertTest = $.props.alertTest === true
    const { snapshots, aggregate } = $.props.model
    return $.set({
      selectedId: aggregate.topRiskComponent ?? snapshots[0]?.id ?? "",
      alertTest,
      alertsEnabled: alertTest || aggregate.overloadedComponents > 0,
    }).run(ReadAlertTest.make())
  },
  update: ($, message) =>
    Message.match(message, {
      ReadAlertTestQuery: ({ enabled }) => (enabled ? { ...$.model, alertTest: true, alertsEnabled: true } : $.model),
      // An alert test keeps pulsing whatever the reader's setting: it is how
      // the pulse is checked.
      ChangedReducedMotion: ({ reduce }) =>
        reduce && !$.model.alertTest ? { ...$.model, alertsEnabled: false } : $.model,
      SelectedComponent: ({ id }) => ({ ...$.model, selectedId: id }),
      ToggledAlerts: () => {
        const available = $.model.alertTest || pulseIds($.props.model, false).size > 0
        return available ? { ...$.model, alertsEnabled: !$.model.alertsEnabled } : $.model
      },
    }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(prefers-reduced-motion: reduce)", (reduce) =>
      Message.ChangedReducedMotion({ reduce }),
    ),
  ],
  view: (h, state) => {
    const props = h.props
    const { snapshots, aggregate } = props.model
    const title = props.title ?? "Big ball of mud"
    const description = props.description

    // The React chart drew nothing at all without components.
    if (snapshots.length === 0) return h.figure.attrs({ "data-chart": "mud", hidden: "" })

    const width = props.width ?? CARD_WIDTH
    const selected = snapshots.find((snapshot) => snapshot.id === state.selectedId) ?? snapshots[0]!
    const orbiting = snapshots.slice(0, ORBITING)
    const criticalCount = snapshots.filter((snapshot) => snapshot.riskTier === "Critical").length
    const simulated = state.alertTest && criticalCount === 0
    const pulsing = pulseIds(props.model, state.alertTest)
    const alertsAvailable = state.alertTest || pulsing.size > 0
    const animate = state.alertsEnabled && alertsAvailable

    // The React chart's geometry, for the height left above the details.
    const chartHeight = Math.max(HEIGHT - DETAIL_HEIGHT, 250)
    const maxRadius = Math.max(Math.min(width, chartHeight) / 2 - 30, 80)
    const mudRadius = Math.min(maxRadius * 0.56, Math.max(54, aggregate.averageLoad * 8))
    const ringInner = mudRadius + 16
    const ringOuter = Math.min(maxRadius * 0.88, ringInner + 26)
    const orbitRadius = Math.min(maxRadius - 18, ringOuter + 34)
    const alertRadius = Math.min(maxRadius, mudRadius + aggregate.maxRisk * 3)
    const selectedColor = RISK_COLORS[selected.riskTier]
    const gradientId = "mud-gradient"

    const pulse = (radius: number, grow: number, opacities: string, duration: string, begin?: string) => [
      h.el("animate").attrs({
        attributeName: "r",
        values: `${radius};${radius + grow};${radius}`,
        dur: duration,
        begin,
        repeatCount: "indefinite",
      }),
      h.el("animate").attrs({
        attributeName: "stroke-opacity",
        values: opacities,
        dur: duration,
        begin,
        repeatCount: "indefinite",
      }),
    ]

    const ring = pie([...aggregate.dimensionMix], {
      value: (entry) => Math.max(entry.value, 0.1),
      sort: null,
      padAngle: 0.03,
    }).map((slice) =>
      h.el("path").attrs({
        d: arc({
          innerRadius: ringInner,
          outerRadius: ringOuter,
          startAngle: slice.startAngle,
          endAngle: slice.endAngle,
          padAngle: slicePad(slice, { innerRadius: ringInner, outerRadius: ringOuter }),
        }),
        fill: slice.data.color,
        "fill-opacity": "0.42",
        stroke: slice.data.color,
        "stroke-opacity": "0.75",
      }),
    )

    const readout = (y: number, size: number, fill: string, text: string) =>
      h
        .el("text")
        .attrs({
          x: "0",
          y: String(y),
          "text-anchor": "middle",
          fill,
          "font-size": String(size),
          "font-weight": "700",
          class: "chart-mud__readout",
        })
        .children(text)

    const nodes = orbiting.map((snapshot, index) => {
      const angle = (index / orbiting.length) * Math.PI * 2 - Math.PI / 2
      const x = Math.cos(angle) * orbitRadius
      const y = Math.sin(angle) * orbitRadius
      const radius = 7 + snapshot.systemicRisk * 1.05
      const isSelected = snapshot.id === selected.id
      const color = RISK_COLORS[snapshot.riskTier]
      const pulseColor = simulated ? chartColors.red : color
      const select = Message.SelectedComponent({ id: snapshot.id })
      return h.el("g").children(
        state.alertsEnabled && pulsing.has(snapshot.id)
          ? h
              .el("circle")
              .attrs({
                cx: String(x),
                cy: String(y),
                r: String(radius + 6),
                fill: "none",
                stroke: pulseColor,
                "stroke-opacity": "0.46",
                "stroke-width": "2",
              })
              .children(
                ...pulse(
                  radius + 5,
                  simulated ? 13 : 10,
                  simulated ? "0.85;0.05;0.85" : "0.6;0;0.6",
                  simulated ? "1.5s" : "2.2s",
                  `${index * 0.14}s`,
                ),
              )
          : null,
        h.el("circle").attrs({
          cx: String(x),
          cy: String(y),
          r: String(radius + (isSelected ? 5 : 2)),
          fill: "none",
          stroke: color,
          "stroke-opacity": isSelected ? "0.95" : "0.45",
          "stroke-width": isSelected ? "2" : "1",
        }),
        h.circle
          .attrs({
            role: "button",
            tabindex: "0",
            "aria-label": snapshotText(snapshot),
            "aria-pressed": isSelected ? "true" : "false",
            cx: String(x),
            cy: String(y),
            r: String(radius),
            fill: color,
            "fill-opacity": "0.88",
            stroke: chartColors.bg,
            "stroke-width": "1.5",
            class: "chart-mud__node",
          })
          .on("click", select)
          .on("focus", select)
          .on("keydown", (key) => (isActivation(key) ? select : undefined), { preventDefault: true })
          // The React chart's hover tooltip, as a native one.
          .children(h.el("title").children(snapshotText(snapshot))),
        isSelected || index < LABELLED
          ? h
              .el("text")
              .attrs({
                x: String(x + (x >= 0 ? radius + 8 : -(radius + 8))),
                y: String(y),
                "text-anchor": x >= 0 ? "start" : "end",
                "dominant-baseline": "central",
                fill: isSelected ? chartColors.text : chartColors.textMuted,
                "font-size": "11",
                "font-weight": isSelected ? "700" : "500",
                "aria-hidden": "true",
              })
              .children(truncateLabel(snapshot.component))
          : null,
      )
    })

    const metrics = [
      // The same series colours as the coupling dimensions everywhere else.
      { label: "Static", value: selected.staticCoupling, color: seriesColor(0) },
      { label: "Temporal", value: selected.temporalCoupling, color: seriesColor(1) },
      { label: "Coordination", value: selected.coordinationCoupling, color: seriesColor(2) },
      { label: "Knowledge", value: selected.knowledgeRisk, color: seriesColor(3) },
    ]

    return h.figure
      .class("chart-mud")
      .attr("data-chart", "mud")
      .children(
        h
          .el("svg")
          .attrs({
            viewBox: `0 0 ${width} ${chartHeight}`,
            style: `width:100%;max-width:${width}px;height:auto`,
            role: "group",
            "aria-label": accessibleName(title, description),
          })
          .children(
            h.el("title").children(title),
            description === undefined || description === "" ? null : h.el("desc").children(description),
            h.el("defs").children(
              h
                .el("radialGradient")
                .attr("id", gradientId)
                .children(
                  h.el("stop").attrs({ offset: "0%", "stop-color": selectedColor, "stop-opacity": "0.35" }),
                  h.el("stop").attrs({ offset: "60%", "stop-color": chartColors.bg, "stop-opacity": "0.15" }),
                  h.el("stop").attrs({ offset: "100%", "stop-color": chartColors.bg, "stop-opacity": "0.05" }),
                ),
            ),
            h
              .el("g")
              .attr("transform", `translate(${width / 2}, ${chartHeight / 2})`)
              .children(
                h.el("circle").attrs({ r: String(ringOuter + 10), fill: chartColors.card, opacity: "0.75" }),
                ...ring,
                h.el("circle").attrs({
                  r: String(mudRadius),
                  fill: simulated ? "var(--color-danger-soft)" : `url(#${gradientId})`,
                  stroke: simulated ? chartColors.red : chartColors.border,
                  "stroke-width": simulated ? "2.6" : "2",
                }),
                h
                  .el("circle")
                  .attrs({
                    r: String(alertRadius),
                    fill: "none",
                    stroke: state.alertTest ? chartColors.red : selectedColor,
                    "stroke-opacity": simulated ? "0.6" : "0.28",
                    "stroke-width": simulated ? "2.4" : "1.5",
                  })
                  .children(
                    ...(animate
                      ? pulse(
                          alertRadius,
                          simulated ? 18 : 14,
                          simulated ? "0.9;0.18;0.9" : "0.52;0.12;0.52",
                          simulated ? "1.8s" : "2.8s",
                        )
                      : []),
                  ),
                readout(-12, 13, chartColors.text, `LOAD ${aggregate.averageLoad.toFixed(1)}`),
                readout(8, 11, chartColors.green, `BAL ${aggregate.averageBalance.toFixed(1)}`),
                readout(26, 11, selectedColor, simulated ? "SIM ALERT" : `RISK ${aggregate.averageRisk.toFixed(1)}`),
                ...nodes,
              ),
          ),
        h.div.class("chart-mud__details").children(
          h.div
            .class("chart-mud__selected")
            .children(
              h.div
                .class("chart-mud__name")
                .children(
                  selected.component,
                  simulated ? h.span.class("chart-mud__badge").children("Simulated Alert") : null,
                ),
              h.div.class("chart-mud__reasons").children(selected.explainability.join(" • ")),
            ),
          h.div.class("chart-mud__controls").children(
            h.button
              .class("chart-mud__toggle")
              .attrs({
                type: "button",
                "aria-pressed": state.alertsEnabled ? "true" : "false",
                disabled: alertsAvailable ? undefined : "",
                "data-on": state.alertsEnabled ? "true" : "false",
              })
              .on("click", Message.ToggledAlerts())
              .children(
                alertsAvailable
                  ? `${state.alertTest ? "Simulated " : ""}Alert Pulse ${state.alertsEnabled ? "On" : "Off"}`
                  : "No Critical Pulse",
              ),
            h.div
              .class("chart-mud__metrics")
              .children(
                ...metrics.map((metric) =>
                  h.div
                    .class("chart-mud__metric")
                    .children(
                      h.div.class("chart-mud__metric-label").children(metric.label),
                      h.div
                        .class("chart-mud__metric-value")
                        .attr("style", `color:${metric.color}`)
                        .children(metric.value.toFixed(1)),
                    ),
                ),
              ),
          ),
        ),
        h.div
          .class("chart-data-table")
          .children(
            h.table
              .attr("data-chart-table", "true")
              .children(
                h.caption.children(title),
                h.thead.children(
                  h.tr.children(
                    h.th.attr("scope", "col").children("Component"),
                    h.th.attr("scope", "col").children("Risk"),
                    h.th.attr("scope", "col").children("Tier"),
                  ),
                ),
                h.tbody.children(
                  ...snapshots.map((snapshot) =>
                    h.tr.children(
                      h.th.attr("scope", "row").children(snapshot.component),
                      h.td.children(snapshot.systemicRisk.toFixed(1)),
                      h.td.children(snapshot.riskTier),
                    ),
                  ),
                ),
              ),
          ),
      )
  },
})
