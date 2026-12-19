import { afterEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { landscapeRepositoryHasTopology } from "../landscape.js"

const roots: string[] = []

// The landscape keeps its own reports three levels below the analysis root, and each repository's data under <root>/<repoKey>/data.
function landscapeWith(files: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), "landscape-topology-"))
  roots.push(root)
  const dataDir = join(root, "_planetnik_landscape", "reports", "data")
  mkdirSync(dataDir, { recursive: true })
  const repoDir = join(root, "alan", "repo", "data")
  mkdirSync(repoDir, { recursive: true })
  for (const [name, body] of Object.entries(files)) writeFileSync(join(repoDir, name), JSON.stringify(body))
  return dataDir
}

const edge = { from: "a", to: "b", count: 1, files: ["x.ts"] }

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe("landscapeRepositoryHasTopology", () => {
  test("is false when the repository has no people dependency files", () => {
    expect(landscapeRepositoryHasTopology("alan/repo", landscapeWith({}))).toBe(false)
  })

  test("is false when every period is empty", () => {
    const dataDir = landscapeWith({ "people_dependencies.json": [], "people_dependencies_30d.json": [] })
    expect(landscapeRepositoryHasTopology("alan/repo", dataDir)).toBe(false)
  })

  test("is true when any period links two people", () => {
    const dataDir = landscapeWith({ "people_dependencies.json": [], "people_dependencies_365d.json": [edge] })
    expect(landscapeRepositoryHasTopology("alan/repo", dataDir)).toBe(true)
  })
})
