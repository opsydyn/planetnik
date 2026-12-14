import { describe, expect, test } from "bun:test"

import { sharedPackagesGraph } from "../security/sharedPackages.js"

const pkg = (name: string, severity: string, affectedRepos: string[]) => ({
  name,
  ecosystem: "npm",
  severity,
  affectedRepos,
})

describe("shared vulnerable packages graph", () => {
  test("joins each package to the repositories it affects, linking those with a page", () => {
    const graph = sharedPackagesGraph([pkg("lodash", "high", ["api", "web"])], { api: "/repos/api" })
    expect(graph.nodes.map((node) => node.id)).toEqual(["pkg:lodash", "repo:api", "repo:web"])
    expect(graph.nodes[0]).toMatchObject({ meta: "npm • high • 2 repos", color: "#f59e0b" })
    expect(graph.nodes[1]).toMatchObject({ href: "/repos/api", meta: "1 shared vulnerable package" })
    expect(graph.nodes[2]).not.toHaveProperty("href")
    expect(graph.edges.map((edge) => [edge.source, edge.target])).toEqual([
      ["pkg:lodash", "repo:api"],
      ["pkg:lodash", "repo:web"],
    ])
    expect(graph.footerNote).toBe("1 packages shared across 2 repositories")
  })

  test("keeps the 40 most severe, then most shared, packages and says how many it left out", () => {
    const many = [
      ...Array.from({ length: 41 }, (_, index) => pkg(`low-${index}`, "low", ["api"])),
      pkg("worst", "critical", ["api"]),
    ]
    const graph = sharedPackagesGraph(many, {})
    expect(graph.nodes[0]!.id).toBe("pkg:worst")
    expect(graph.nodes.filter((node) => node.id.startsWith("pkg:"))).toHaveLength(40)
    expect(graph.footerNote).toBe("Top 40 packages across 1 repos (2 lower-severity omitted)")
  })
})
