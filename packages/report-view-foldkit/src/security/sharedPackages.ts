/**
 * The packages with known vulnerabilities that several landscape repositories
 * share, as a force graph of packages joined to the repositories they affect.
 * The graph the React `SharedPackagesGraph` built, for the Effect UI force graph.
 */
import type { ForceGraphEdge, ForceGraphNode } from "../graphs/forceGraph.js"

export type SharedPackage = Readonly<{
  name: string
  ecosystem: string
  severity: string
  affectedRepos: ReadonlyArray<string>
}>

const SEVERITY_COLORS: Record<string, string> = {
  critical: "#ef4444",
  high: "#f59e0b",
  medium: "#eab308",
  low: "#22c55e",
}

const SEVERITY_EDGE_COLORS: Record<string, string> = {
  critical: "rgba(239, 68, 68, 0.40)",
  high: "rgba(245, 158, 11, 0.30)",
  medium: "rgba(234, 179, 8, 0.22)",
  low: "rgba(34, 197, 94, 0.18)",
}

const SEVERITY_PRIORITY: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 }

const REPO_NODE_COLOR = "#58A6FF"
const MAX_PACKAGES = 40

export type SharedPackagesGraph = Readonly<{
  nodes: ReadonlyArray<ForceGraphNode>
  edges: ReadonlyArray<ForceGraphEdge>
  footerNote: string
}>

export const sharedPackagesGraph = (
  packages: ReadonlyArray<SharedPackage>,
  repoHrefs: Readonly<Record<string, string>>,
): SharedPackagesGraph => {
  // The most severe packages first, then the most shared.
  const ranked = packages
    .toSorted(
      (left, right) =>
        (SEVERITY_PRIORITY[right.severity] ?? 0) - (SEVERITY_PRIORITY[left.severity] ?? 0) ||
        right.affectedRepos.length - left.affectedRepos.length,
    )
    .slice(0, MAX_PACKAGES)
  const repos = [...new Set(ranked.flatMap((pkg) => pkg.affectedRepos))]

  const packageNodes = ranked.map((pkg) => ({
    id: `pkg:${pkg.name}`,
    label: pkg.name,
    meta: `${pkg.ecosystem} • ${pkg.severity} • ${pkg.affectedRepos.length} repos`,
    size: Math.min(3 + pkg.affectedRepos.length * 0.3, 7),
    color: SEVERITY_COLORS[pkg.severity] ?? "#94a3b8",
  }))
  const repoNodes = repos.map((repo) => {
    const count = ranked.filter((pkg) => pkg.affectedRepos.includes(repo)).length
    const href = repoHrefs[repo]
    return {
      id: `repo:${repo}`,
      label: repo,
      meta: `${count} shared vulnerable package${count === 1 ? "" : "s"}`,
      size: Math.min(5 + Math.log2(count + 1) * 2, 12),
      color: REPO_NODE_COLOR,
      ...(href === undefined ? {} : { href }),
    }
  })
  const edges = ranked.flatMap((pkg) =>
    pkg.affectedRepos.map((repo) => ({
      id: `${pkg.name}->${repo}`,
      source: `pkg:${pkg.name}`,
      target: `repo:${repo}`,
      weight: 1,
      size: 0.5,
      color: SEVERITY_EDGE_COLORS[pkg.severity] ?? "rgba(148, 163, 184, 0.2)",
      label: `${pkg.name} (${pkg.severity})`,
    })),
  )

  const omitted = packages.length - ranked.length
  return {
    nodes: [...packageNodes, ...repoNodes],
    edges,
    footerNote:
      omitted > 0
        ? `Top ${ranked.length} packages across ${repos.length} repos (${omitted} lower-severity omitted)`
        : `${ranked.length} packages shared across ${repos.length} repositories`,
  }
}
