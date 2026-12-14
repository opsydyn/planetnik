import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import type { ContributorImpact, PeopleDep } from "../topology/topologyData.js"
import { ArrangeTopology, type Model, Message, type Props, TopologyGraph } from "../topology/topologyGraph.js"
import { serverRender } from "./serverRender.js"

const dep = (from: string, to: string, count: number): PeopleDep => ({ from, to, count, files: [] })

const impact = (
  email: string,
  display_name: string,
  overrides: Partial<ContributorImpact> = {},
): ContributorImpact => ({
  email,
  display_name,
  glue_score: 94.7,
  snacking_score: 39.1,
  structural_impact_score: 60.9,
  visible_activity_score: 100,
  collaborator_count: 4,
  shared_files_count: 42,
  files_touched: 379,
  components_touched: 5,
  dominant_dimension: "knowledge_spread",
  top_components: [{ name: "packages/app", files: 120, commits: 300 }],
  reasons: ["shares files with four collaborators"],
  is_glue: false,
  is_snacking: false,
  ...overrides,
})

const props: Props = {
  periods: {
    "All Time": [dep("ann@x.io", "bob@x.io", 33), dep("ann@x.io", "cy@x.io", 4)],
    "1 Year": [dep("bob@x.io", "cy@x.io", 3)],
  },
  impactPeriods: {
    "All Time": [impact("ann@x.io", "Ann Example", { is_glue: true }), impact("bob@x.io", "Bob Example")],
    "1 Year": [impact("cy@x.io", "Cy Example", { is_snacking: true })],
  },
  contributorHrefs: { "ann@x.io": "/contributors/ann", "bob@x.io": "/contributors/bob" },
  componentsHref: "/components",
}

type Steps = Story.Steps<typeof TopologyGraph>

const story = <A>(run: (s: Steps) => A): A =>
  Effect.runSync(Effect.scoped(Effect.map(Story.make(TopologyGraph, props), run)))

const modelOf = (s: Steps): Model => s.model as Model

// A layout like ELK's, answered by the story so no engine runs in the test.
const arranged = (s: Steps): Steps => {
  const active = modelOf(s).active!
  const positions = active.graph.nodes.map((node, index) => ({ id: node.id, x: index * 260, y: index * 190 }))
  return s.resolve(
    ArrangeTopology,
    Message.CompletedLayout({
      result: { requestId: active.requestId, revision: active.revision, positions, routes: [] },
    }),
  )
}

describe("topology graph, state", () => {
  test("starts on the first period, selects the top-ranked contributor and asks ELK for a layout", () => {
    const model = story((s) => {
      const started = modelOf(s)
      expect(started.selectedPeriod).toBe("All Time")
      expect(started.selectedEmail).toBe("ann@x.io")
      expect(started.editor.readOnly).toBe(true)
      expect(started.editor.graph.nodes.map((node) => node.label)).toEqual(["Ann", "Bob", "cy"])
      return modelOf(arranged(s))
    })
    expect(model.active).toBeNull()
    expect(model.editor.graph.nodes.map((node) => node.position)).toEqual([
      { x: 0, y: 0 },
      { x: 260, y: 190 },
      { x: 520, y: 380 },
    ])
  })

  test("ignores a layout that a newer one has overtaken", () => {
    const model = story((s) => {
      const first = modelOf(s).active!
      const switched = s.send(Message.SelectedLayout({ mode: "force" }))
      // The switch cancels the first layout; a late answer to it is still ignored.
      const stale = switched.send(
        Message.CompletedLayout({
          result: { requestId: first.requestId, revision: first.revision, positions: [], routes: [] },
        }),
      )
      expect(modelOf(stale).active?.requestId).not.toBe(first.requestId)
      return modelOf(arranged(stale))
    })
    expect(model.layout).toBe("force")
    expect(model.editor.graph.nodes[1]!.position).toEqual({ x: 260, y: 190 })
  })

  test("a new period rebuilds the graph, keeping the selection only if that contributor is in it", () => {
    const model = story((s) => modelOf(arranged(arranged(s).send(Message.SelectedPeriod({ period: "1 Year" })))))
    expect(model.selectedPeriod).toBe("1 Year")
    expect(model.selectedEmail).toBe("cy@x.io")
    expect(model.editor.graph.nodes.map((node) => node.id)).toEqual(["bob@x.io", "cy@x.io"])
  })

  test("selecting a card selects its contributor", () => {
    const model = story((s) =>
      modelOf(
        arranged(s).send(
          Message.ObservedCanvasInput({ event: { type: "NodeSelected", id: "bob@x.io", additive: false } }),
        ),
      ),
    )
    expect(model.selectedEmail).toBe("bob@x.io")
  })

  test("keeps the layout when it cannot be computed, and says so", () => {
    const model = story((s) =>
      modelOf(s.resolve(ArrangeTopology, Message.FailedLayout({ requestId: modelOf(s).active!.requestId }))),
    )
    expect(model.layoutFailed).toBe(true)
    expect(model.active).toBeNull()
  })
})

describe("topology graph, server-rendered", () => {
  test("summarises the period and draws a card per contributor", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(TopologyGraph, props))
    expect(html).toMatch(/topology-card__value">3<\/div><div class="topology-card__label">Contributors</)
    expect(html).toContain(">Most Connected (2)<")
    expect(html).toContain(">Top Glue (94.7)<")
    expect(html).toContain('data-glue="true"')
    expect(html).toContain(">Ann<")
  })

  test("profiles the selected contributor and links their page", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(TopologyGraph, props))
    expect(html).toContain(">Ann Example<")
    expect(html).toContain('href="/contributors/ann">Open contributor detail<')
    expect(html).toContain(">Glue contributor<")
    expect(html).toContain(">Knowledge spread<")
    expect(html).toContain('href="/components">Components<')
  })

  test("lists the strongest connections, linking contributors that have a page", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(TopologyGraph, props))
    expect(html).toContain('<a href="/contributors/bob">bob@x.io</a>')
    expect(html).toContain("<span>cy@x.io</span>")
    expect(html).toMatch(/topology-table__num">33</)
  })
})
