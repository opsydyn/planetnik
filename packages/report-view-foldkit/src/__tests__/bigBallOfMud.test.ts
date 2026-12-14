import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import {
  BigBallOfMud,
  type CouplingModel,
  type CouplingSnapshot,
  Message,
  type Props,
  pulseIds,
  ReadAlertTest,
} from "../coupling/bigBallOfMud.js"
import { serverRender } from "./serverRender.js"

const snapshot = (id: string, riskTier: CouplingSnapshot["riskTier"], systemicRisk: number): CouplingSnapshot => ({
  id,
  component: id,
  files: 12,
  loc: 3400,
  staticCoupling: 6.2,
  temporalCoupling: 4.1,
  coordinationCoupling: 2.5,
  knowledgeRisk: 7.3,
  systemicRisk,
  riskTier,
  dominantDimension: "knowledgeRisk",
  explainability: [`${id} changes with many partners`, "one contributor owns most of it"],
})

const model = (
  overrides: Partial<CouplingModel["aggregate"]> = {},
  snapshots = [snapshot("analyzer", "High", 7.5), snapshot("reports", "Medium", 4.2), snapshot("common", "Low", 1.1)],
): CouplingModel => ({
  snapshots,
  aggregate: {
    averageLoad: 5.5,
    averageBalance: 6.1,
    averageRisk: 4.3,
    maxRisk: 7.5,
    overloadedComponents: 0,
    topRiskComponent: "analyzer",
    dimensionMix: [
      { id: "staticCoupling", value: 4, color: "#3b82f6" },
      { id: "temporalCoupling", value: 3, color: "#8b5cf6" },
      { id: "coordinationCoupling", value: 2, color: "#06b6d4" },
      { id: "knowledgeRisk", value: 5, color: "#ef4444" },
    ],
    ...overrides,
  },
})

const story = <A>(props: Props, run: (s: Story.Steps<typeof BigBallOfMud>) => A): A =>
  Effect.runSync(Effect.scoped(Effect.map(Story.make(BigBallOfMud, props), run)))

// The query is read once the chart is in a browser; a story resolves that
// read itself.
const read = (s: Story.Steps<typeof BigBallOfMud>, enabled = false) =>
  s.resolve(ReadAlertTest, Message.ReadAlertTestQuery({ enabled }))

describe("big ball of mud, state", () => {
  test("selects the riskiest component and checks the page address for an alert test", () => {
    const state = story({ model: model() }, (s) => read(s.expectExact(ReadAlertTest.make())).model)
    expect(state.selectedId).toBe("analyzer")
    expect(state.alertTest).toBe(false)
  })

  test("pulses only when a component is overloaded, unless the page asks for a test", () => {
    expect(story({ model: model() }, (s) => read(s).model.alertsEnabled)).toBe(false)
    expect(story({ model: model({ overloadedComponents: 2 }) }, (s) => read(s).model.alertsEnabled)).toBe(true)
    expect(story({ model: model(), alertTest: true }, (s) => read(s).model.alertsEnabled)).toBe(true)
  })

  test("turns the alert test on from ?alert-test in the address", () => {
    const state = story({ model: model() }, (s) => read(s, true).model)
    expect(state.alertTest).toBe(true)
    expect(state.alertsEnabled).toBe(true)
  })

  test("stops pulsing for a reader who asks for reduced motion, except in an alert test", () => {
    const busy = model({ overloadedComponents: 2 })
    expect(
      story({ model: busy }, (s) => read(s).send(Message.ChangedReducedMotion({ reduce: true })).model.alertsEnabled),
    ).toBe(false)
    expect(
      story(
        { model: busy, alertTest: true },
        (s) => read(s).send(Message.ChangedReducedMotion({ reduce: true })).model.alertsEnabled,
      ),
    ).toBe(true)
  })

  test("selects a component when it is clicked or chosen from the keyboard", () => {
    const selected = story({ model: model() }, (s) => read(s).send(Message.SelectedComponent({ id: "common" })).model)
    expect(selected.selectedId).toBe("common")
  })

  test("toggles the pulse only when there is something to pulse", () => {
    const quiet = story({ model: model() }, (s) => read(s).send(Message.ToggledAlerts()).model)
    expect(quiet.alertsEnabled).toBe(false)

    const critical = model({}, [snapshot("analyzer", "Critical", 9.1), snapshot("reports", "Low", 1)])
    const toggled = story({ model: critical }, (s) => read(s).send(Message.ToggledAlerts()).model)
    expect(toggled.alertsEnabled).toBe(true)
  })
})

describe("big ball of mud, which components pulse", () => {
  test("pulses the critical components", () => {
    const critical = model({}, [snapshot("analyzer", "Critical", 9.1), snapshot("reports", "Low", 1)])
    expect([...pulseIds(critical, false)]).toEqual(["analyzer"])
  })

  test("in an alert test with nothing critical, pulses the first three", () => {
    const quiet = model({}, [
      snapshot("a", "Low", 1),
      snapshot("b", "Low", 1),
      snapshot("c", "Low", 1),
      snapshot("d", "Low", 1),
    ])
    expect([...pulseIds(quiet, true)]).toEqual(["a", "b", "c"])
  })
})

describe("big ball of mud, server-rendered", () => {
  test("draws each component as a button that names itself, round the load readout", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(BigBallOfMud, { model: model() }))

    expect(html).toContain('data-chart="mud"')
    expect(html.match(/role="button" tabindex="0"/g)).toHaveLength(3)
    expect(html).toContain(">LOAD 5.5</text>")
    expect(html).toContain(">BAL 6.1</text>")
    expect(html).toContain(">RISK 4.3</text>")
    expect(html).toContain("<title>analyzer: risk 7.5, High. knowledge pressure. 12 files, 3,400 LOC</title>")
  })

  test("describes the selected component under the chart", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(BigBallOfMud, { model: model() }))

    expect(html).toContain("analyzer changes with many partners • one contributor owns most of it")
    expect(html).toContain(">No Critical Pulse<")
    expect(html).toMatch(/>Knowledge<\/div><div[^>]*>7\.3</)
  })

  test("animates the pulse only while it is on", async () => {
    const quiet = await serverRender(HtmlServer.renderToHtml(BigBallOfMud, { model: model() }))
    expect(quiet).not.toContain("<animate")

    const busy = await serverRender(
      HtmlServer.renderToHtml(BigBallOfMud, { model: model({ overloadedComponents: 1 }), alertTest: true }),
    )
    expect(busy).toContain("<animate")
    expect(busy).toContain(">SIM ALERT</text>")
    expect(busy).toContain(">Simulated Alert Pulse On<")
  })

  test("lists every component in its table", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(BigBallOfMud, { model: model() }))
    expect(html).toMatch(/<th scope="row">reports<\/th><td>4\.2<\/td><td>Medium<\/td>/)
  })
})
