import { describe, expect, test } from "bun:test"
import { Option } from "effect"
import { HtmlServer } from "effect/ui/html"

import {
  type ForceGraphEdge,
  type ForceGraphNode,
  ForceGraph,
  chosenLabels,
  firstPaintLabels,
  initialModel,
  labelledIds,
  labelPlacement,
  layoutGraph,
  Message,
  update,
} from "../graphs/forceGraph.js"
import { serverRender } from "./serverRender.js"

const node = (id: string, size = 10, href?: string): ForceGraphNode => ({
  id,
  label: id,
  meta: `src/${id}.ts`,
  size,
  color: "#7c3aed",
  ...(href === undefined ? {} : { href }),
})

const edge = (source: string, target: string, weight: number): ForceGraphEdge => ({
  id: `${source}|${target}`,
  source,
  target,
  weight,
  size: weight,
  color: "rgba(88, 28, 135, 0.4)",
  label: `${weight} shared commits`,
  meta: "Latest commit 2026-12-14",
})

const nodes = ["a", "b", "c", "d", "e"].map((id) => node(id))
// Strongest first, as report-data's graph builders order them.
const edges = [edge("a", "b", 5), edge("b", "c", 4), edge("c", "d", 3), edge("d", "e", 2), edge("a", "e", 1)]

describe("force graph layout", () => {
  test("places every linked node inside the box, clear of its edges", () => {
    const layout = layoutGraph(nodes, edges, 902, 466)
    expect(layout.nodes).toHaveLength(5)
    for (const placed of layout.nodes) {
      expect(placed.x - placed.radius).toBeGreaterThanOrEqual(0)
      expect(placed.x + placed.radius).toBeLessThanOrEqual(902)
      expect(placed.y - placed.radius).toBeGreaterThanOrEqual(0)
      expect(placed.y + placed.radius).toBeLessThanOrEqual(466)
    }
  })

  test("lands the same graph the same way every time", () => {
    expect(layoutGraph(nodes, edges, 902, 466)).toEqual(layoutGraph(nodes, edges, 902, 466))
  })

  test("draws only the strongest links, and the nodes they touch", () => {
    const layout = layoutGraph(nodes, edges, 902, 466, 2)
    expect(layout.edges.map((kept) => kept.id)).toEqual(["a|b", "b|c"])
    expect(layout.nodes.map((placed) => placed.id)).toEqual(["a", "b", "c"])
    expect(layout.hiddenEdges).toBe(3)
  })

  test("skips links to unknown nodes and repeated links", () => {
    const layout = layoutGraph(nodes, [edge("a", "b", 5), edge("a", "b", 5), edge("a", "zz", 4)], 902, 466)
    expect(layout.edges).toHaveLength(1)
    expect(layout.hiddenEdges).toBe(0)
  })

  test("labels every node of a small graph, and the biggest of a large one", () => {
    const small = layoutGraph(nodes, edges, 902, 466).nodes
    expect(labelledIds(small, undefined).size).toBe(5)

    const many = Array.from({ length: 50 }, (_, index) => node(`n${index}`, index))
    const ring = many.map((from, index) => edge(from.id, many[(index + 1) % many.length]!.id, 1))
    const large = layoutGraph(many, ring, 902, 466).nodes
    const labelled = labelledIds(large, "n0")
    expect(labelled.size).toBeLessThanOrEqual(16)
    expect(labelled.has("n49")).toBe(true)
    expect(labelled.has("n0")).toBe(true)
  })

  test("leaves out a label that would cover a bigger node's", () => {
    const at = (id: string, size: number, x: number, y: number) => ({ ...node(id, size), x, y, radius: size * 0.6 })
    const crowded = [
      at("big", 16, 100, 100),
      at("near", 12, 104, 104),
      at("far", 8, 600, 300),
      ...Array.from({ length: 40 }, (_, index) => at(`dot${index}`, 1, 20 * index, 450)),
    ]
    const labelled = labelledIds(crowded, undefined)
    expect(labelled.has("big")).toBe(true)
    expect(labelled.has("near")).toBe(false)
    expect(labelled.has("far")).toBe(true)
  })

  test("keeps labelled rows a line apart, as a label renders 15px tall", () => {
    const at = (id: string, size: number, x: number, y: number) => ({ ...node(id, size), x, y, radius: 3 })
    const labelled = labelledIds([at("upper", 16, 100, 100), at("lower", 12, 100, 115)], undefined)
    expect([...labelled]).toEqual(["upper"])
  })

  test("fits fewer labels when the graph is drawn smaller, since a label keeps its size on screen", () => {
    const at = (id: string, size: number, x: number, y: number) => ({ ...node(id, size), x, y, radius: 3 })
    const rows = [at("upper", 16, 100, 100), at("lower", 12, 100, 130)]
    expect([...labelledIds(rows, undefined)].toSorted()).toEqual(["lower", "upper"])
    expect([...labelledIds(rows, undefined, 0.5)]).toEqual(["upper"])
  })

  test("before it is measured, gives each label the smallest drawing scale it fits at", () => {
    const at = (id: string, size: number, x: number, y: number) => ({ ...node(id, size), x, y, radius: 3 })
    const rows = [at("upper", 16, 100, 100), at("lower", 12, 100, 130)]
    const first = firstPaintLabels(rows, 902)
    // Rows 30 units apart: the lower label fits only once a label is under 30 units tall.
    expect(first.get("upper")?.minScale).toBe(0.2)
    expect(first.get("lower")?.minScale).toBe(0.65)
  })

  test("only adds labels once measured, to those the first paint showed at that scale", () => {
    const crowd = layoutGraph(
      Array.from({ length: 30 }, (_, index) => node(`node-${index}`, 30 - index)),
      Array.from({ length: 29 }, (_, index) => edge(`node-${index}`, `node-${index + 1}`, 1)),
      902,
      466,
    ).nodes
    const first = firstPaintLabels(crowd, 902)
    for (const scale of [0.34, 0.61, 0.96, 1]) {
      const shownFirst = [...first].filter(([, label]) => label.minScale <= scale).map(([id]) => id)
      const measured = labelledIds(crowd, undefined, scale, 902)
      for (const id of shownFirst) expect(measured.has(id)).toBe(true)
    }
  })

  test("never shows overlapping first-paint labels, whatever scale the graph is drawn at", () => {
    const crowd = layoutGraph(
      Array.from({ length: 30 }, (_, index) => node(`node-${index}`, 30 - index)),
      Array.from({ length: 29 }, (_, index) => edge(`node-${index}`, `node-${index + 1}`, 1)),
      902,
      466,
    ).nodes
    const first = firstPaintLabels(crowd, 902)
    for (const scale of [0.2, 0.34, 0.5, 0.61, 0.8, 1]) {
      const boxes = crowd
        .filter((placed) => (first.get(placed.id)?.minScale ?? Infinity) <= scale)
        .map((placed) => labelPlacement(placed, scale, 902, first.get(placed.id)!.placement.side).box)
      for (const [index, box] of boxes.entries()) {
        for (const other of boxes.slice(index + 1)) {
          const overlaps =
            box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom
          expect(overlaps).toBe(false)
        }
      }
    }
  })

  test("puts a label on its node's left when the right would run off the graph", () => {
    const at = (id: string, x: number) => ({
      ...node(id, 10),
      label: "../coupling/bigBallOfMud.ts",
      x,
      y: 100,
      radius: 3,
    })
    // Drawn a third of its layout size, as on a phone, a 27-character label takes 27 × 7 / 0.34 = 556 units.
    const nearEdge = labelPlacement(at("edge", 600), 0.34, 902)
    expect(nearEdge.side).toBe("left")
    expect(nearEdge.box.right).toBeLessThan(600 - 3)
    expect(nearEdge.box.left).toBeGreaterThanOrEqual(0)
    expect(labelPlacement(at("roomy", 100), 0.34, 902).side).toBe("right")
    // At full size the same label fits on the right.
    expect(labelPlacement(at("edge", 600), 1, 902).side).toBe("right")
  })

  test("leaves out a label that fits on neither side of its node, unless the pointer is on it", () => {
    const middle = { ...node("middle", 10), label: "../code-city/CodeCityInspector.ts", x: 450, y: 100, radius: 3 }
    // 33 characters at a third of full size take 33 × 7 / 0.34 = 679 units: more than either side's 450.
    expect(labelledIds([middle], undefined, 0.34, 902).size).toBe(0)
    expect(labelledIds([middle], "middle", 0.34, 902).has("middle")).toBe(true)
    expect(labelledIds([middle], undefined, 1, 902).has("middle")).toBe(true)
  })

  test("checks a turned label's overlap where it is drawn, on the left", () => {
    const at = (id: string, size: number, x: number) => ({
      ...node(id, size),
      label: "x".repeat(20),
      x,
      y: 100,
      radius: 3,
    })
    // "right" sits near the edge, so its label turns left. Each label keeps the side it was
    // chosen on, and the overlap is checked there: where both are drawn, they are clear.
    const nodesAt = [at("left", 16, 700), at("right", 12, 880)]
    const chosen = chosenLabels(nodesAt, 1, 902)
    expect(chosen.get("right")?.placement.side).toBe("left")
    const [first, second] = nodesAt.map(
      (placed) => labelPlacement(placed, 1, 902, chosen.get(placed.id)?.placement.side).box,
    )
    if (chosen.has("left") && chosen.has("right")) {
      expect(first!.right <= second!.left || second!.right <= first!.left).toBe(true)
    }
  })

  test("drops an overlapping label in a small graph too", () => {
    const at = (id: string, size: number, x: number, y: number) => ({ ...node(id, size), x, y, radius: size * 0.6 })
    const labelled = labelledIds([at("big", 16, 100, 100), at("near", 12, 104, 104), at("far", 8, 600, 300)], undefined)
    expect([...labelled].toSorted()).toEqual(["big", "far"])
    expect(labelledIds([at("big", 16, 100, 100), at("near", 12, 104, 104)], "near").has("near")).toBe(true)
  })
})

describe("force graph interaction", () => {
  test("names what the pointer is over and forgets it when it leaves", () => {
    const over = update(initialModel, Message.HoveredEdge({ id: "a|b" }))
    expect(over.hovered).toEqual(Option.some({ kind: "edge", id: "a|b" }))
    expect(update(over, Message.LeftItem()).hovered).toEqual(Option.none())
  })

  test("zooms within limits and resets", () => {
    let model = initialModel
    for (let step = 0; step < 10; step++) model = update(model, Message.ClickedZoomIn())
    expect(model.scale).toBe(4)
    model = update(model, Message.ClickedResetView())
    expect(model.scale).toBe(1)
    for (let step = 0; step < 10; step++) model = update(model, Message.ClickedZoomOut())
    expect(model.scale).toBe(0.25)
  })

  test("pans by the distance dragged, only while the canvas is held", () => {
    const ignored = update(initialModel, Message.MovedPointer({ x: 50, y: 50 }))
    expect([ignored.panX, ignored.panY]).toEqual([0, 0])

    const held = update(initialModel, Message.PressedCanvas({ x: 10, y: 10 }))
    const moved = update(update(held, Message.MovedPointer({ x: 30, y: 15 })), Message.MovedPointer({ x: 40, y: 5 }))
    expect([moved.panX, moved.panY]).toEqual([30, -5])
    const released = update(moved, Message.ReleasedCanvas())
    expect(update(released, Message.MovedPointer({ x: 99, y: 99 })).panX).toBe(30)
  })
})

describe("force graph, drawn smaller than its layout", () => {
  test("pans by the distance dragged on screen, however small the graph is drawn", () => {
    const halfSize = update(initialModel, Message.MeasuredScale({ scale: 0.5 }))
    const held = update(halfSize, Message.PressedCanvas({ x: 10, y: 10 }))
    const moved = update(held, Message.MovedPointer({ x: 30, y: 15 }))
    expect([moved.panX, moved.panY]).toEqual([40, 10])
  })

  test("knows once it has been measured", () => {
    expect(initialModel.measured).toBe(false)
    expect(update(initialModel, Message.MeasuredScale({ scale: 0.5 })).measured).toBe(true)
  })

  test("keeps its zoom and pan when it is measured again", () => {
    const zoomed = update(update(initialModel, Message.ClickedZoomIn()), Message.MeasuredScale({ scale: 0.75 }))
    expect([zoomed.scale, zoomed.drawnScale]).toEqual([1.5, 0.75])
  })
})

describe("force graph, server-rendered", () => {
  test("draws each node and link and counts them under the graph", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes, edges }))
    expect(html).toContain('data-chart="force"')
    expect(html.match(/<circle /g)).toHaveLength(5)
    expect(html.match(/<line /g)).toHaveLength(5)
    expect(html).toContain("5 nodes · 5 links<")
    expect(html).toContain("<title>5 shared commits: a ↔ b</title>")
  })

  test("says how many of the links it drew when it leaves some out", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes, edges, maxEdges: 2 }))
    expect(html).toContain("5 nodes · 5 links · strongest 2 links drawn of 5<")
    expect(html.match(/<line /g)).toHaveLength(2)
  })

  test("gives the stylesheet the layout size and zoom, so labels are their real size before the graph is measured", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes, edges }))
    const viewBox = html.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/)
    expect(viewBox).not.toBeNull()
    // The canvas's size over the layout's is the drawing's scale: CSS works it out from these.
    expect(html).toContain(`--layout-w:${viewBox![1]}px;--layout-h:${viewBox![2]}px`)
    expect(html).toContain('style="--label-scale:1;--zoom:1"')
  })

  test("server-renders each label with the smallest drawing scale it shows at", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes, edges }))
    const labels = html.match(/<text[^>]*class="chart-force__label"[^>]*>/g) ?? []
    expect(labels.length).toBeGreaterThan(0)
    for (const label of labels) expect(label).toMatch(/style="--min-scale:[0-9.]+"/)
  })

  test("hides its data table in a box that cannot grow, since a table stretches to fit its rows", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes, edges }))
    expect(html).toContain('<div class="chart-data-table"><table data-chart-table="true"><caption>')
  })

  test("opens a node's linked record", async () => {
    const linked = [node("a", 10, "/contributors/a"), node("b")]
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes: linked, edges: [edge("a", "b", 1)] }))
    expect(html).toContain('<a href="/contributors/a"><circle')
  })

  test("puts a node with no record in the tab order, so focus names it as hover does", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(ForceGraph, { nodes, edges }))
    expect(html.match(/<circle [^>]*tabindex="0"/g)).toHaveLength(5)
    expect(html).toMatch(/<circle [^>]*aria-label="a[":]/)
  })

  test("shows the footer note, and the empty message without a graph", async () => {
    const noted = await serverRender(
      HtmlServer.renderToHtml(ForceGraph, { nodes, edges, footerNote: "Showing 5 pairs." }),
    )
    expect(noted).toContain(">Showing 5 pairs.<")

    const empty = await serverRender(
      HtmlServer.renderToHtml(ForceGraph, { nodes: [node("a")], edges: [], emptyMessage: "Nothing to draw." }),
    )
    expect(empty).toContain(">Nothing to draw.<")
    expect(empty).not.toContain("<svg")
  })
})
