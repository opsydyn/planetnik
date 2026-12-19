/**
 * The landscape's dependency security as a ball: open alerts in the centre,
 * ringed by the severity mix, with the repositories carrying the most open
 * alerts orbiting it.
 *
 * Replaces the React/visx `SecurityBallChart`, with its behaviour: a
 * repository is selected by click, focus or Enter/Space and described under the
 * chart; repositories with critical alerts pulse, and the pulse can be turned
 * off; it stays off for a reader who asks for reduced motion. The hover tooltip
 * is a native one. It shares the big-ball-of-mud chart's detail styles.
 */

import { arc } from "@opsydyn/foldkit-viz/shape/arc"
import { pie } from "@opsydyn/foldkit-viz/shape/pie"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"

import { CARD_WIDTH } from "../scaffold/layout.js"
import { chartColors } from "../scaffold/palette.js"
import { accessibleName } from "../scaffold/render.js"
import { slicePad } from "../scaffold/arcs.js"

const HEIGHT = 500
const DETAIL_HEIGHT = 130
const ORBITING = 14
const LABELLED = 8

export const RepoSecurity = Schema.Struct({
  repo: Schema.String,
  href: Schema.optional(Schema.String),
  totalAlerts: Schema.Number,
  openAlerts: Schema.Number,
  critical: Schema.Number,
  high: Schema.Number,
  medium: Schema.Number,
  low: Schema.Number,
  mttrDays: Schema.NullOr(Schema.Number),
  oldestOpenDays: Schema.NullOr(Schema.Number),
})
export type RepoSecurity = typeof RepoSecurity.Type

const SeverityCounts = Schema.Struct({
  critical: Schema.Number,
  high: Schema.Number,
  medium: Schema.Number,
  low: Schema.Number,
})

export const Props = Schema.Struct({
  repos: Schema.Array(RepoSecurity),
  totalOpen: Schema.Number,
  severityCounts: SeverityCounts,
  exposureScore: Schema.Number,
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  /** The width to draw at: the card's width when it is narrower than a full one. */
  width: Schema.optionalKey(Schema.Number),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  ChangedReducedMotion: { reduce: Schema.Boolean },
  SelectedRepo: { repo: Schema.String },
  ToggledAlerts: {},
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({
  selectedRepo: Schema.String,
  alertsEnabled: Schema.Boolean,
})
export type Model = typeof Model.Type

type Severity = keyof typeof SeverityCounts.Type

const SEVERITY_COLORS: Record<Severity, string> = {
  critical: chartColors.red,
  high: chartColors.orange,
  medium: chartColors.yellow,
  low: chartColors.green,
}

const tierOf = (repo: RepoSecurity): Severity =>
  repo.critical > 0 ? "critical" : repo.high > 0 ? "high" : repo.medium > 0 ? "medium" : "low"

const withAlerts = (repos: ReadonlyArray<RepoSecurity>): ReadonlyArray<RepoSecurity> =>
  repos.filter((repo) => repo.totalAlerts > 0)

const hasCritical = (repos: ReadonlyArray<RepoSecurity>): boolean => repos.some((repo) => repo.critical > 0)

const truncateLabel = (label: string): string => (label.length > 18 ? `${label.slice(0, 16)}…` : label)

const repoText = (repo: RepoSecurity): string =>
  `${repo.repo}: ${repo.openAlerts} open / ${repo.totalAlerts} total. Critical ${repo.critical} • High ${repo.high} • Med ${repo.medium} • Low ${repo.low}${repo.mttrDays === null ? "" : `. MTTR ${repo.mttrDays} days`}`

const isActivation = ({ key }: { readonly key: string }): boolean => key === "Enter" || key === " "

export const SecurityBall = Html.component({
  name: "SecurityBall",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: ($) => ({
    selectedRepo: withAlerts($.props.repos)[0]?.repo ?? "",
    alertsEnabled: $.props.severityCounts.critical > 0,
  }),
  update: ($, message) =>
    Message.match(message, {
      ChangedReducedMotion: ({ reduce }) => (reduce ? { ...$.model, alertsEnabled: false } : $.model),
      SelectedRepo: ({ repo }) => ({ ...$.model, selectedRepo: repo }),
      ToggledAlerts: () =>
        hasCritical(withAlerts($.props.repos)) ? { ...$.model, alertsEnabled: !$.model.alertsEnabled } : $.model,
    }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(prefers-reduced-motion: reduce)", (reduce) =>
      Message.ChangedReducedMotion({ reduce }),
    ),
  ],
  view: (h, state) => {
    const props = h.props
    const repos = withAlerts(props.repos)
    const title = props.title ?? "Security landscape"
    const description = props.description

    // The React chart drew nothing at all without alerts.
    if (repos.length === 0) return h.figure.attrs({ "data-chart": "security-ball", hidden: "" })

    const { severityCounts, exposureScore } = props
    const width = props.width ?? CARD_WIDTH
    const selected = repos.find((repo) => repo.repo === state.selectedRepo) ?? repos[0]!
    const orbiting = repos.toSorted((left, right) => right.openAlerts - left.openAlerts).slice(0, ORBITING)
    const pulsing = new Set(repos.filter((repo) => repo.critical > 0).map((repo) => repo.repo))
    const alertsAvailable = pulsing.size > 0
    const animate = state.alertsEnabled && alertsAvailable

    // The React chart's geometry, for the height left above the details.
    const chartHeight = Math.max(HEIGHT - DETAIL_HEIGHT, 260)
    const maxRadius = Math.max(Math.min(width, chartHeight) / 2 - 30, 80)
    const mudRadius = Math.min(maxRadius * 0.5, Math.max(50, exposureScore * 72))
    const ringInner = mudRadius + 14
    const ringOuter = Math.min(maxRadius * 0.82, ringInner + 28)
    const orbitRadius = Math.min(maxRadius - 18, ringOuter + 34)
    const alertRadius = Math.min(maxRadius, mudRadius + Math.min(exposureScore * 40, 30))
    const selectedColor = SEVERITY_COLORS[tierOf(selected)]
    const gradientId = "security-ball-gradient"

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

    const severities = (["critical", "high", "medium", "low"] as const)
      .map((id) => ({ id, value: severityCounts[id], color: SEVERITY_COLORS[id] }))
      .filter((slice) => slice.value > 0)

    const ring = pie(severities, { value: (slice) => Math.max(slice.value, 0.1), sort: null, padAngle: 0.03 }).map(
      (slice) =>
        h.el("path").attrs({
          d: arc({
            innerRadius: ringInner,
            outerRadius: ringOuter,
            startAngle: slice.startAngle,
            endAngle: slice.endAngle,
            padAngle: slicePad(slice, { innerRadius: ringInner, outerRadius: ringOuter }),
          }),
          fill: slice.data.color,
          "fill-opacity": "0.5",
          stroke: slice.data.color,
          "stroke-opacity": "0.8",
        }),
    )

    const readout = (y: number, size: number, weight: number, fill: string, text: string) =>
      h
        .el("text")
        .attrs({
          x: "0",
          y: String(y),
          "text-anchor": "middle",
          fill,
          "font-size": String(size),
          "font-weight": String(weight),
          class: "chart-mud__readout",
        })
        .children(text)

    const nodes = orbiting.map((repo, index) => {
      const angle = (index / orbiting.length) * Math.PI * 2 - Math.PI / 2
      const x = Math.cos(angle) * orbitRadius
      const y = Math.sin(angle) * orbitRadius
      const radius = 6 + Math.min(repo.openAlerts * 0.08, 10)
      const isSelected = repo.repo === selected.repo
      const color = SEVERITY_COLORS[tierOf(repo)]
      const select = Message.SelectedRepo({ repo: repo.repo })
      const label =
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
              })
              .children(truncateLabel(repo.repo))
          : null
      return h.el("g").children(
        animate && pulsing.has(repo.repo)
          ? h
              .el("circle")
              .attrs({
                cx: String(x),
                cy: String(y),
                r: String(radius + 6),
                fill: "none",
                stroke: chartColors.red,
                "stroke-opacity": "0.46",
                "stroke-width": "2",
              })
              .children(...pulse(radius + 5, 10, "0.6;0;0.6", "2.2s", `${index * 0.14}s`))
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
            "aria-label": `Select ${repo.repo}`,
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
          .children(h.el("title").children(repoText(repo))),
        label === null ? null : repo.href === undefined ? label : h.el("a").attr("href", repo.href).children(label),
      )
    })

    const detail = [
      `${selected.openAlerts} open of ${selected.totalAlerts} total alerts`,
      selected.mttrDays === null ? null : `MTTR ${selected.mttrDays}d`,
      selected.oldestOpenDays === null ? null : `Oldest open ${selected.oldestOpenDays}d`,
    ]
      .filter((part) => part !== null)
      .join(" • ")

    const metrics = [
      { label: "Critical", value: selected.critical, color: chartColors.red },
      { label: "High", value: selected.high, color: chartColors.orange },
      { label: "Medium", value: selected.medium, color: chartColors.yellow },
      { label: "Low", value: selected.low, color: chartColors.green },
    ]

    return h.figure
      .class("chart-mud")
      .attr("data-chart", "security-ball")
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
                  h.el("stop").attrs({ offset: "0%", "stop-color": selectedColor, "stop-opacity": "0.40" }),
                  h.el("stop").attrs({ offset: "55%", "stop-color": chartColors.bg, "stop-opacity": "0.15" }),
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
                  fill: `url(#${gradientId})`,
                  stroke: chartColors.border,
                  "stroke-width": "2",
                }),
                h
                  .el("circle")
                  .attrs({
                    r: String(alertRadius),
                    fill: "none",
                    stroke: selectedColor,
                    "stroke-opacity": "0.28",
                    "stroke-width": "1.5",
                  })
                  .children(...(animate ? pulse(alertRadius, 14, "0.52;0.08;0.52", "2.8s") : [])),
                readout(-14, 13, 700, chartColors.text, `${props.totalOpen.toLocaleString("en-US")} OPEN`),
                readout(6, 11, 700, chartColors.red, `${severityCounts.critical} CRITICAL`),
                readout(24, 10, 600, chartColors.textMuted, `${Math.round(exposureScore * 100)}% EXPOSURE`),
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
                  selected.href === undefined
                    ? selected.repo
                    : h.a.attr("href", selected.href).children(`${selected.repo} ↗`),
                ),
              h.div.class("chart-mud__reasons").children(detail),
            ),
          h.div.class("chart-mud__controls").children(
            h.button
              .class("chart-mud__toggle")
              .attrs({
                type: "button",
                "aria-pressed": state.alertsEnabled ? "true" : "false",
                disabled: alertsAvailable ? undefined : "",
                "data-on": animate ? "true" : "false",
              })
              .on("click", Message.ToggledAlerts())
              .children(
                alertsAvailable ? `Critical Pulse ${state.alertsEnabled ? "On" : "Off"}` : "No Critical Alerts",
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
                        .children(String(metric.value)),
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
                    h.th.attr("scope", "col").children("Repository"),
                    h.th.attr("scope", "col").children("Open"),
                    h.th.attr("scope", "col").children("Total"),
                    h.th.attr("scope", "col").children("Critical"),
                  ),
                ),
                h.tbody.children(
                  ...repos.map((repo) =>
                    h.tr.children(
                      h.th.attr("scope", "row").children(repo.repo),
                      h.td.children(String(repo.openAlerts)),
                      h.td.children(String(repo.totalAlerts)),
                      h.td.children(String(repo.critical)),
                    ),
                  ),
                ),
              ),
          ),
      )
  },
})
