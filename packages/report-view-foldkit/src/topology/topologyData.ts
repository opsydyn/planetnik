/**
 * The team topology's data: contributors linked by the files they share, the
 * summary the page shows of them, and the ZLOZ graph its structured view draws.
 *
 * Ported from the React `TopologyGraph` and its `topologyGraphState` atoms,
 * keeping their caps and ordering. The structured view's cards replace React
 * Flow nodes; ELK places them where dagre did.
 */

import type { ZlozGraph, ZlozNode } from "@opsydyn/foldkit-zloz"
import { Schema } from "effect"

export const NODE_WIDTH = 180
export const NODE_HEIGHT = 72
const STRUCTURED_NODE_THRESHOLD = 120
const STRUCTURED_EDGE_THRESHOLD = 600
const STRUCTURED_MAX_NODES = 84
const STRUCTURED_MAX_EDGES = 240
const SELECTED_EDGE_BONUS = 12
const STRONGEST_ROWS = 30

export const PeopleDep = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  count: Schema.Number,
  files: Schema.Array(Schema.String),
})
export type PeopleDep = typeof PeopleDep.Type

export const ImpactDimension = Schema.Literals([
  "complexity_reduction",
  "boundary_shaping",
  "knowledge_spread",
  "coordination_relief",
  "change_enablement",
])
export type ImpactDimension = typeof ImpactDimension.Type

export const DIMENSION_LABELS: Record<ImpactDimension, string> = {
  complexity_reduction: "Complexity reduction",
  boundary_shaping: "Boundary shaping",
  knowledge_spread: "Knowledge spread",
  coordination_relief: "Coordination relief",
  change_enablement: "Change enablement",
}

/** The fields of a contributor-impact record the topology reads. */
export const ContributorImpact = Schema.Struct({
  email: Schema.String,
  display_name: Schema.String,
  glue_score: Schema.Number,
  snacking_score: Schema.Number,
  structural_impact_score: Schema.Number,
  visible_activity_score: Schema.Number,
  collaborator_count: Schema.Number,
  shared_files_count: Schema.Number,
  files_touched: Schema.Number,
  components_touched: Schema.Number,
  dominant_dimension: ImpactDimension,
  top_components: Schema.Array(Schema.Struct({ name: Schema.String, files: Schema.Number, commits: Schema.Number })),
  reasons: Schema.Array(Schema.String),
  is_glue: Schema.Boolean,
  is_snacking: Schema.Boolean,
})
export type ContributorImpact = typeof ContributorImpact.Type

const edgeKey = (edge: Pick<PeopleDep, "from" | "to">): string =>
  [edge.from, edge.to].toSorted((left, right) => left.localeCompare(right)).join("::")

const countNodes = (edges: ReadonlyArray<PeopleDep>): number =>
  new Set(edges.flatMap((edge) => [edge.from, edge.to])).size

const byStrength = (edges: ReadonlyArray<PeopleDep>): ReadonlyArray<PeopleDep> =>
  edges.toSorted((left, right) => right.count - left.count || edgeKey(left).localeCompare(edgeKey(right)))

export type TopologyStats = Readonly<{
  contributorCount: number
  connectionCount: number
  mostConnected: string
  maxConnections: number
}>

export const topologyStats = (edges: ReadonlyArray<PeopleDep>): TopologyStats => {
  const connections = new Map<string, number>()
  for (const edge of edges) {
    connections.set(edge.from, (connections.get(edge.from) ?? 0) + 1)
    connections.set(edge.to, (connections.get(edge.to) ?? 0) + 1)
  }
  const best = [...connections.entries()].reduce(
    (current, [email, count]) => (count > current.count ? { email, count } : current),
    { email: "", count: 0 },
  )
  return {
    contributorCount: connections.size,
    connectionCount: edges.length,
    mostConnected: best.email.split("@")[0] ?? best.email,
    maxConnections: best.count,
  }
}

/** The table's rows: the strongest connections first. */
export const strongestEdges = (edges: ReadonlyArray<PeopleDep>): ReadonlyArray<PeopleDep> =>
  edges.toSorted((left, right) => right.count - left.count).slice(0, STRONGEST_ROWS)

/** The contributor first in the impact ranking who is in the graph, else the first edge's. */
export const defaultSelectedContributor = (
  edges: ReadonlyArray<PeopleDep>,
  contributors: ReadonlyArray<ContributorImpact>,
): string | null => {
  const inGraph = new Set(edges.flatMap((edge) => [edge.from, edge.to]))
  return (
    contributors.find((contributor) => inGraph.has(contributor.email))?.email ?? edges[0]?.from ?? edges[0]?.to ?? null
  )
}

export type StructuredTopology = Readonly<{
  edges: ReadonlyArray<PeopleDep>
  isCapped: boolean
  displayedNodeCount: number
  totalNodeCount: number
  hiddenConnectionCount: number
}>

/**
 * The links the structured view draws. A graph past 120 contributors or 600
 * links keeps its 84 most-connected contributors, plus the selected one's 12
 * strongest links, and at most 240 links between them.
 */
export const buildStructuredTopologyEdges = (
  edges: ReadonlyArray<PeopleDep>,
  selected: string | null,
): StructuredTopology => {
  const totalNodeCount = countNodes(edges)
  if (totalNodeCount <= STRUCTURED_NODE_THRESHOLD && edges.length <= STRUCTURED_EDGE_THRESHOLD) {
    return { edges, isCapped: false, displayedNodeCount: totalNodeCount, totalNodeCount, hiddenConnectionCount: 0 }
  }

  const weights = new Map<string, number>()
  for (const edge of edges) {
    weights.set(edge.from, (weights.get(edge.from) ?? 0) + edge.count)
    weights.set(edge.to, (weights.get(edge.to) ?? 0) + edge.count)
  }
  const preferred = new Set(
    [...weights.entries()]
      .toSorted((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, STRUCTURED_MAX_NODES)
      .map(([id]) => id),
  )
  if (selected !== null) {
    preferred.add(selected)
    for (const edge of byStrength(edges.filter((edge) => edge.from === selected || edge.to === selected)).slice(
      0,
      SELECTED_EDGE_BONUS,
    )) {
      preferred.add(edge.from)
      preferred.add(edge.to)
    }
  }

  let structured = byStrength(edges.filter((edge) => preferred.has(edge.from) && preferred.has(edge.to))).slice(
    0,
    STRUCTURED_MAX_EDGES,
  )
  if (structured.length === 0) structured = byStrength(edges).slice(0, STRUCTURED_MAX_EDGES)

  const displayedNodeCount = countNodes(structured)
  return {
    edges: structured,
    isCapped: structured.length < edges.length || displayedNodeCount < totalNodeCount,
    displayedNodeCount,
    totalNodeCount,
    hiddenConnectionCount: Math.max(edges.length - structured.length, 0),
  }
}

const truncateEmail = (email: string): string => {
  const at = email.indexOf("@")
  if (at < 0) return email.length > 20 ? `${email.slice(0, 17)}...` : email
  const local = email.slice(0, at)
  return local.length > 18 ? `${local.slice(0, 15)}...` : local
}

/** A card's name: the contributor's first name, else their email's local part. */
export const nodeLabel = (email: string, contributor: ContributorImpact | undefined): string => {
  const displayName = contributor?.display_name.trim() ?? ""
  if (displayName === "") return truncateEmail(email)
  const firstName = displayName.split(/\s+/)[0] ?? displayName
  return firstName.length > 16 ? `${firstName.slice(0, 13)}...` : firstName
}

export type Pill = Readonly<{ label: "Glue" | "Snack"; kind: "glue" | "snack" }>

export const contributorPills = (contributor: ContributorImpact | undefined): ReadonlyArray<Pill> => [
  ...(contributor?.is_glue === true ? [{ label: "Glue" as const, kind: "glue" as const }] : []),
  ...(contributor?.is_snacking === true ? [{ label: "Snack" as const, kind: "snack" as const }] : []),
]

// The React cards ran from indigo to red as a contributor's shared files grew.
const nodeColor = (intensity: number): string =>
  `rgb(${Math.round(99 + (239 - 99) * intensity)}, ${Math.round(102 + (68 - 102) * intensity)}, ${Math.round(
    241 + (68 - 241) * intensity,
  )})`

/** What a card shows besides its name; kept on the node so the view needs nothing else. */
export type TopologyNodeData = Readonly<{
  title: string
  color: string
  glue: boolean
  snack: boolean
}>

export const nodeData = (node: ZlozNode): TopologyNodeData => {
  const data = (node.data ?? {}) as Partial<TopologyNodeData>
  return {
    title: data.title ?? node.id,
    color: data.color ?? nodeColor(0),
    glue: data.glue === true,
    snack: data.snack === true,
  }
}

/** The 1–6 px width of a link, by its share of the strongest. */
export const edgeThickness = (count: number, maxCount: number): number =>
  Math.max(1, Math.min(6, (count / Math.max(maxCount, 1)) * 6))

/**
 * One 180×72 card per contributor, joined from the bottom of one to the top of
 * the next, as React Flow drew dagre's top-to-bottom layout. Positions start
 * on a grid so the server's render is readable; ELK replaces them.
 */
export const buildTopologyGraph = (
  edges: ReadonlyArray<PeopleDep>,
  impact: ReadonlyMap<string, ContributorImpact>,
): ZlozGraph => {
  const shared = new Map<string, number>()
  for (const edge of edges) {
    shared.set(edge.from, (shared.get(edge.from) ?? 0) + edge.count)
    shared.set(edge.to, (shared.get(edge.to) ?? 0) + edge.count)
  }
  const maxShared = Math.max(1, ...shared.values())
  const ids = [...new Set(edges.flatMap((edge) => [edge.from, edge.to]))]
  const columns = Math.max(1, Math.ceil(Math.sqrt(ids.length)))

  return {
    nodes: ids.map((id, index) => {
      const contributor = impact.get(id)
      const data: TopologyNodeData = {
        title: id,
        color: nodeColor(Math.min((shared.get(id) ?? 0) / maxShared, 1)),
        glue: contributor?.is_glue === true,
        snack: contributor?.is_snacking === true,
      }
      return {
        id,
        label: nodeLabel(id, contributor),
        position: { x: (index % columns) * (NODE_WIDTH + 80), y: Math.floor(index / columns) * (NODE_HEIGHT + 120) },
        size: { width: NODE_WIDTH, height: NODE_HEIGHT },
        ports: [
          { id: "in", kind: "input", side: "top", offset: 0.5 },
          { id: "out", kind: "output", side: "bottom", offset: 0.5 },
        ],
        data,
      }
    }),
    edges: edges.map((edge, index) => ({
      id: `e-${index}`,
      source: { node: edge.from, port: "out" },
      target: { node: edge.to, port: "in" },
      label: String(edge.count),
      data: { count: edge.count },
    })),
  }
}
