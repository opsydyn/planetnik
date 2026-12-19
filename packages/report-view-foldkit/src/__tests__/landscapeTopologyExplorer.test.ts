import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import {
  LandscapeTopologyExplorer,
  type Props,
  type Section,
  update,
  Message,
} from "../topology/landscapeTopologyExplorer.js"
import { serverRender } from "./serverRender.js"

const node = (id: string) => ({ id, label: id, size: 4, color: "#6366f1" })
const edge = (source: string, target: string, weight: number) => ({
  id: `${source}-${target}`,
  source,
  target,
  weight,
  size: 2,
  color: "#94a3b8",
  label: `${weight} shared files`,
})

const section = (periodKey: string, periodLabel: string, overrides: Partial<Section> = {}): Section => ({
  periodKey,
  periodLabel,
  connectionCount: 2400,
  period: {
    periodKey,
    periodLabel,
    contributorCount: 1234,
    connectionCount: 2400,
    cMean: 3.456,
    mostConnectedContributor: { email: "ann@x.io", displayName: "Ann Example", connectionCount: 40 },
    strongestConnections: [{ from: "ann@x.io", to: "bob@x.io", sharedFilesCount: 1500, sharedFiles: [] }],
  },
  nodes: [node("ann@x.io"), node("bob@x.io")],
  edges: [edge("ann@x.io", "bob@x.io", 1500)],
  isTrimmed: false,
  visibleCount: 2400,
  ...overrides,
})

const props: Props = {
  sections: [
    section("all_time", "All Time", { isTrimmed: true, visibleCount: 1800 }),
    section("last_year", "Last Year", { connectionCount: 12 }),
  ],
  helpText: "How people coordinate.",
}

describe("landscape topology explorer, state", () => {
  test("selecting a period selects it", () => {
    expect(update("all_time", Message.SelectedPeriod({ periodKey: "last_year" }))).toBe("last_year")
  })
})

describe("landscape topology explorer, server-rendered", () => {
  test("shows a tab per period with its link count, the first one active", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LandscapeTopologyExplorer, props))
    expect(html).toMatch(/class="topo-period-btn active"[^>]*>All Time<span class="topo-period-count">2,400</)
    expect(html).toMatch(/class="topo-period-btn"[^>]*>Last Year<span class="topo-period-count">12</)
  })

  test("turns off a period with no links, so it cannot open an empty graph, and starts on one that has some", async () => {
    const quiet: Props = {
      sections: [section("last_30_days", "Past 30 Days", { connectionCount: 0 }), section("all_time", "All Time")],
    }
    const html = await serverRender(HtmlServer.renderToHtml(LandscapeTopologyExplorer, quiet))
    expect(html).toMatch(
      /<button class="topo-period-btn"[^>]*\sdisabled[^>]*>Past 30 Days<span class="topo-period-count">0</,
    )
    expect(html).toMatch(/<button class="topo-period-btn active"[^>]*>All Time</)
    expect(html).not.toMatch(/<button class="topo-period-btn active"[^>]*\sdisabled/)
  })

  test("summarises the period", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LandscapeTopologyExplorer, props))
    expect(html).toContain('<div class="topo-card-value">1,234</div><div class="topo-card-label">Contributors</div>')
    expect(html).toContain('<div class="topo-card-value">3.5</div><div class="topo-card-label">Mean Coordination</div>')
    // A name is set smaller than a number, so a long one wraps onto fewer lines.
    expect(html).toContain('<div class="topo-card-value topo-card-value--name">Ann Example</div>')
  })

  test("says when the graph shows only the strongest links", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LandscapeTopologyExplorer, props))
    expect(html).toContain("Visualizing the strongest 1,800 of 2,400 links to keep the graph responsive.")
    expect(html).toContain("Showing the strongest 1,800 of 2,400 cross-repository contributor links in All Time.")
  })

  test("lists the strongest connections", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LandscapeTopologyExplorer, props))
    expect(html).toContain("<td><code>ann@x.io</code></td><td><code>bob@x.io</code></td>")
    expect(html).toContain('<td class="topo-num">1,500</td>')
  })

  test("says so when no topology was exported", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(LandscapeTopologyExplorer, { sections: [] }))
    expect(html).toContain("No landscape topology data was exported.")
  })
})
