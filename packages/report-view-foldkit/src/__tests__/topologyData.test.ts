import { describe, expect, test } from "bun:test"

import {
  buildStructuredTopologyEdges,
  buildTopologyGraph,
  contributorPills,
  type ContributorImpact,
  defaultSelectedContributor,
  nodeLabel,
  type PeopleDep,
  strongestEdges,
  topologyStats,
} from "../topology/topologyData.js"

const dep = (from: string, to: string, count: number): PeopleDep => ({ from, to, count, files: [] })

const impact = (email: string, overrides: Partial<ContributorImpact> = {}): ContributorImpact => ({
  email,
  display_name: "",
  glue_score: 50,
  snacking_score: 10,
  structural_impact_score: 40,
  visible_activity_score: 70,
  collaborator_count: 2,
  shared_files_count: 12,
  files_touched: 30,
  components_touched: 3,
  dominant_dimension: "knowledge_spread",
  top_components: [],
  reasons: [],
  is_glue: false,
  is_snacking: false,
  ...overrides,
})

const edges = [dep("ann@x.io", "bob@x.io", 33), dep("ann@x.io", "cy@x.io", 4), dep("bob@x.io", "cy@x.io", 9)]

describe("topology summary", () => {
  test("counts contributors and connections, and names the most connected by their email's local part", () => {
    expect(topologyStats(edges)).toEqual({
      contributorCount: 3,
      connectionCount: 3,
      mostConnected: "ann",
      maxConnections: 2,
    })
  })

  test("lists the 30 strongest connections, strongest first", () => {
    const many = Array.from({ length: 40 }, (_, index) => dep(`a${index}@x.io`, `b${index}@x.io`, index))
    const strongest = strongestEdges(many)
    expect(strongest).toHaveLength(30)
    expect(strongest[0]!.count).toBe(39)
  })

  test("selects the first impact-ranked contributor in the graph, else the first edge's", () => {
    expect(defaultSelectedContributor(edges, [impact("zed@x.io"), impact("cy@x.io")])).toBe("cy@x.io")
    expect(defaultSelectedContributor(edges, [])).toBe("ann@x.io")
    expect(defaultSelectedContributor([], [])).toBeNull()
  })
})

describe("structured topology", () => {
  test("keeps a small graph whole", () => {
    const structured = buildStructuredTopologyEdges(edges, null)
    expect(structured.isCapped).toBe(false)
    expect(structured.edges).toBe(edges)
    expect(structured.totalNodeCount).toBe(3)
  })

  test("caps a large graph to its heaviest contributors, adding the selected one's strongest links", () => {
    // 130 contributors in a ring: past the 120-node threshold.
    const ring = Array.from({ length: 130 }, (_, index) =>
      dep(`c${index}@x.io`, `c${(index + 1) % 130}@x.io`, 130 - index),
    )
    const capped = buildStructuredTopologyEdges(ring, null)
    expect(capped.isCapped).toBe(true)
    expect(capped.displayedNodeCount).toBeLessThanOrEqual(84)
    expect(capped.hiddenConnectionCount).toBe(130 - capped.edges.length)

    const withSelected = buildStructuredTopologyEdges(ring, "c100@x.io")
    expect(withSelected.edges.some((edge) => edge.from === "c100@x.io" || edge.to === "c100@x.io")).toBe(true)
  })
})

describe("topology nodes", () => {
  test("labels a node by first name, else by the email's local part, shortened", () => {
    expect(nodeLabel("ann@x.io", impact("ann@x.io", { display_name: "Ann Example" }))).toBe("Ann")
    expect(nodeLabel("ann@x.io", undefined)).toBe("ann")
    expect(nodeLabel("a-very-long-local-part-here@x.io", undefined)).toBe("a-very-long-loc...")
    expect(nodeLabel("Bartholomew-Maximilian@x.io", impact("x", { display_name: "Bartholomew-Maximilian" }))).toBe(
      "Bartholomew-M...",
    )
  })

  test("marks glue and snacking contributors", () => {
    expect(contributorPills(impact("a", { is_glue: true, is_snacking: true })).map((pill) => pill.label)).toEqual([
      "Glue",
      "Snack",
    ])
    expect(contributorPills(undefined)).toEqual([])
  })

  test("builds a card per contributor, joined top to bottom, coloured by their connections", () => {
    const graph = buildTopologyGraph(edges, new Map([["ann@x.io", impact("ann@x.io", { is_glue: true })]]))
    expect(graph.nodes.map((node) => node.id)).toEqual(["ann@x.io", "bob@x.io", "cy@x.io"])
    expect(graph.nodes[0]!.size).toEqual({ width: 180, height: 72 })
    expect(graph.nodes[0]!.ports.map((port) => [port.kind, port.side])).toEqual([
      ["input", "top"],
      ["output", "bottom"],
    ])
    // bob has the most shared files (42), so is the reddest; ann is glue.
    expect(graph.nodes[1]!.data).toMatchObject({ color: "rgb(239, 68, 68)", glue: false })
    expect(graph.nodes[0]!.data).toMatchObject({ glue: true, snack: false })
    expect(graph.edges[0]).toMatchObject({
      source: { node: "ann@x.io", port: "out" },
      target: { node: "bob@x.io", port: "in" },
      label: "33",
      data: { count: 33 },
    })
  })
})
