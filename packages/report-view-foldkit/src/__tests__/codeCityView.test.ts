import { describe, expect, test } from "bun:test"
import type { CodeCityBuilding, CodeCityDistrict, CodeCityModel, CodeCitySignals } from "@planetnik/common"
import { Effect } from "effect"
import { Component } from "effect/ui"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import {
  CodeCityView,
  CopyBrief,
  type Model,
  Message,
  type Props,
  ReadUrlState,
  ReplaceUrl,
} from "../codeCity/codeCityView.js"
import { serverRender } from "./serverRender.js"

const signals: CodeCitySignals = {
  footprint: { loc: 120, buildingCount: 1 },
  complexity: { maxMcCabe: null, unitCount: 0 },
  health: { score: null, severity: null, dominantDimension: null },
  change: { commits: null, temporalLinks: null },
  ownership: { contributorIds: [], contributorCount: 0 },
  impact: { score: null, dimension: null, sourceId: null },
}

const district = (key: string, label: string, path: string): CodeCityDistrict => ({
  id: `district:${key}`,
  kind: "component",
  label,
  decompositionKey: "primary",
  pathPrefix: path,
  buildingIds: [`file:${key}`],
  metrics: signals,
  evidence: [{ kind: "component", id: key, route: `/topology#${key}` }],
  derived: false,
})

const building = (key: string, path: string): CodeCityBuilding => ({
  id: `file:${key}`,
  relativePath: path,
  extension: "ts",
  sourceSets: ["main"],
  components: [key],
  districtIds: [`district:${key}`],
  primaryDistrictId: `district:${key}`,
  metrics: signals,
  evidence: [],
})

const model: CodeCityModel = {
  contractVersion: 1,
  snapshot: { repositoryId: "repo:fixture", title: "Fixture" },
  districts: [district("app", "App", "apps/app"), district("shared", "Shared", "packages/shared")],
  buildings: [building("app", "apps/app/src/main.ts"), building("shared", "packages/shared/src/index.ts")],
  units: [],
  edges: [
    {
      id: "edge:app-shared",
      kind: "component_dependency",
      decompositionKey: "primary",
      sourceDistrictId: "district:app",
      targetDistrictId: "district:shared",
      count: 8,
      locFrom: 25,
      evidenceCount: 1,
      resolution: "both",
      evidence: [{ kind: "component", id: "app-shared", route: "/topology#app-shared" }],
    },
  ],
  coverage: {
    presentShards: ["files_main.json", "component_dependencies.json"],
    missingOptionalShards: [],
    diagnostics: [],
    derivedDistrictIds: [],
    counts: { files: 2, districts: 2, units: 0, edges: 1, diagnostics: 0 },
  },
  layout: {
    contractVersion: 1,
    seed: "code-city-v1:fixture",
    districtOrder: ["district:app", "district:shared"],
    buildingOrder: ["file:app", "file:shared"],
    unitOrder: [],
  },
  legend: {
    channels: [
      { id: "footprint", label: "Footprint", unit: "LOC", source: "files_main.json" },
      { id: "health", label: "Health", unit: "score", source: "findings.json" },
    ],
  },
}

const props: Props = { model, evidenceBasePath: "/" }

type Steps = Story.Steps<typeof CodeCityView>

// Every story starts by reading the browser's URL, as the React view did after hydration.
type UrlState = Parameters<typeof Message.ReadUrl>[0]

const story = <A>(
  run: (s: Steps) => A,
  given: Props = props,
  url: UrlState = { audience: "onboarding", story: null },
): A =>
  Effect.runSync(
    Effect.scoped(
      Effect.map(Story.make(CodeCityView, given), (s) => run(s.resolve(ReadUrlState, Message.ReadUrl(url)))),
    ),
  )

const modelOf = (s: Steps): Model => s.model as Model

describe("code city, state", () => {
  test("starts on the health lens for onboarding, with nothing selected and the map loading", () => {
    const state = story(modelOf)
    expect(state).toMatchObject({
      activeLens: "health",
      audience: "onboarding",
      storyState: { tag: "idle" },
      selection: null,
      requestedView: "map",
      rendererStatus: "pending",
    })
  })

  test("resumes the audience and story step named in the URL", () => {
    const state = story(modelOf, props, { audience: "architecture-review", story: "orient" })
    expect(state.audience).toBe("architecture-review")
    expect(state.storyState).toEqual({ tag: "active", stepIndex: 0, focused: false })
  })

  test("selecting from the table selects without moving the camera", () => {
    const state = story((s) => modelOf(s.send(Message.SelectedEntity({ id: "district:app" }))))
    expect(state.selection).toEqual({ kind: "district", id: "district:app" })
    expect(state.focusAnnouncement).toBe("Selected App. Camera position unchanged.")
  })

  test("focus waits for the map, then asks the renderer to focus the selection", () => {
    const state = story((s) => {
      const selected = s.send(Message.SelectedEntity({ id: "district:app" }))
      const early = modelOf(selected.send(Message.ClickedFocus()))
      expect(early.focusAnnouncement).toBe("Interactive map is still loading. Try focusing again.")
      expect(early.focusRequest.seq).toBe(0)
      return modelOf(selected.send(Message.RendererReady()).send(Message.ClickedFocus()))
    })
    expect(state.focusRequest).toEqual({ seq: 1, id: "district:app" })
    expect(state.focusAnnouncement).toBe("Focused on App.")
  })

  test("Home resets the overview once the map is ready", () => {
    const state = story((s) => modelOf(s.send(Message.RendererReady()).send(Message.RequestedReset())))
    expect(state.resetRequest).toBe(1)
    expect(state.focusAnnouncement).toBe("Overview restored.")
  })

  test("a map that cannot start falls back to the table", () => {
    const state = story((s) => modelOf(s.send(Message.RendererUnavailable({ reason: "webgl-context-unavailable" }))))
    expect(state.rendererStatus).toBe("unavailable")
    expect(state.rendererUnavailable).toBe("webgl-context-unavailable")
  })

  test("changing audience keeps the city, records it in the URL and says so", () => {
    const state = story((s) => {
      const changed = s.send(Message.SelectedAudience({ audience: "stakeholder" }))
      return modelOf(changed.resolve(ReplaceUrl, Component.noop))
    })
    expect(state.audience).toBe("stakeholder")
    expect(state.focusAnnouncement).toBe("Stakeholder audience selected. The city geometry is unchanged.")
  })

  test("the story selects each step's target, and exiting restores the earlier selection", () => {
    const state = story((s) => {
      const selected = s.send(Message.SelectedEntity({ id: "file:shared" }))
      const started = selected.send(Message.StoryEvent({ event: "start" })).resolve(ReplaceUrl, Component.noop)
      expect(modelOf(started).storyState).toEqual({ tag: "active", stepIndex: 0, focused: false })
      return modelOf(started.send(Message.StoryEvent({ event: "exit" })).resolve(ReplaceUrl, Component.noop))
    })
    expect(state.storyState).toEqual({ tag: "idle" })
    expect(state.selection).toEqual({ kind: "building", id: "file:shared" })
    expect(state.focusAnnouncement).toBe("Story exited. Previous selection and overview restored.")
  })

  test("copying the brief reports the outcome, until the brief changes", () => {
    const state = story((s) => {
      const copied = s
        .send(Message.ClickedCopyBrief())
        .resolve(CopyBrief, Message.CopiedBrief({ audience: "onboarding", ok: true }))
      expect(modelOf(copied).briefCopyStatus).toBe("success")
      return modelOf(
        copied.send(Message.SelectedAudience({ audience: "stakeholder" })).resolve(ReplaceUrl, Component.noop),
      )
    })
    expect(state.briefCopyStatus).toBe("idle")
  })

  test("the table can narrow to the selection", () => {
    const state = story((s) =>
      modelOf(s.send(Message.SelectedEntity({ id: "district:app" })).send(Message.ToggledSelectionFilter())),
    )
    expect(state.selectionFilter).toBe(true)
  })

  test("the table turns its pages, and narrowing to the selection starts again at the first", () => {
    const state = story((s) => {
      const turned = modelOf(s.send(Message.SelectedTablePage({ page: 2 })))
      expect(turned.tablePage).toBe(2)
      return modelOf(
        s
          .send(Message.SelectedTablePage({ page: 2 }))
          .send(Message.SelectedEntity({ id: "district:app" }))
          .send(Message.ToggledSelectionFilter()),
      )
    })
    expect(state.tablePage).toBe(0)
  })
})

describe("code city, server-rendered", () => {
  test("renders the controls, the brief and a canvas waiting for the map", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CodeCityView, props))
    expect(html).toContain('class="code-city__active-lens" aria-live="polite">Health<')
    expect(html).toMatch(/aria-pressed="true"[^>]*>Health</)
    expect(html).toMatch(/aria-pressed="true"[^>]*>Onboarding</)
    expect(html).toContain(">Copy brief<")
    expect(html).toContain('aria-label="Interactive Code City map"')
    expect(html).toContain('data-renderer-status="pending"')
  })

  test("keeps the lenses in the toolbar, with only the audience behind Options", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CodeCityView, props))
    const controls = html.match(/<header class="code-city__controls">([\s\S]*?)<\/header>/)
    const options = html.match(/<details class="code-city__options">([\s\S]*?)<\/details>/)

    expect(controls).not.toBeNull()
    expect(controls![1]).toContain('aria-label="Code City lenses"')
    expect(options).not.toBeNull()
    expect(options![1]).toContain("<summary>Audience</summary>")
    expect(options![1]).toContain('aria-label="Code City audience"')
    expect(options![1]).not.toContain('aria-label="Code City lenses"')
    expect(html).not.toMatch(/<small>[^<]*\.json/)
  })

  test("puts the map and a side panel in one workspace, with the explanation in the panel", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CodeCityView, props))
    const workspaceAt = html.indexOf('class="code-city__workspace"')
    const mapAt = html.indexOf('aria-label="Interactive Code City map"')
    const sideAt = html.indexOf('class="code-city__side"')
    const workspaceEnd = html.indexOf('id="code-city-fallback"')

    expect(workspaceAt).toBeGreaterThan(-1)
    expect(mapAt).toBeGreaterThan(workspaceAt)
    expect(sideAt).toBeGreaterThan(mapAt)
    for (const marker of [
      'id="code-city-inspector-title"',
      'id="code-city-audience-title"',
      'id="code-city-story-title"',
      ">Copy brief<",
      'aria-label="Lens legend"',
      'id="code-city-structure-legend-title"',
    ]) {
      const at = html.indexOf(marker)
      expect(at).toBeGreaterThan(sideAt)
      expect(at).toBeLessThan(workspaceEnd)
    }
    expect(html).toMatch(/<details class="code-city__panel"><summary>Shareable brief<\/summary>/)
    expect(html).toMatch(/<details class="code-city__panel"><summary>Legend<\/summary>/)
  })

  test("lists every district and building in the table", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(CodeCityView, props))
    expect(html).toContain('<th scope="row">App</th>')
    expect(html).toContain("<code>packages/shared/src/index.ts</code>")
    expect(html).toContain('aria-label="Inspect district App"')
    expect(html).not.toContain('aria-label="Code City table pages"')
  })

  test("shows a large city's table a page at a time", async () => {
    const keys = Array.from({ length: 120 }, (_, index) => `f${String(index).padStart(3, "0")}`)
    const large: CodeCityModel = {
      ...model,
      districts: [{ ...district("big", "Big", "big"), buildingIds: keys.map((key) => `file:${key}`) }],
      buildings: keys.map((key) => ({
        ...building(key, `big/${key}.ts`),
        components: ["big"],
        districtIds: ["district:big"],
        primaryDistrictId: "district:big",
      })),
      edges: [],
    }
    const html = await serverRender(HtmlServer.renderToHtml(CodeCityView, { ...props, model: large }))
    const rows = html.match(/<tbody>([\s\S]*?)<\/tbody>/)![1]!.match(/<tr/g) ?? []

    expect(rows).toHaveLength(50)
    expect(html).toContain('aria-label="Code City table pages"')
    expect(html).toContain("Rows 1–50 of 121")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Previous</)
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Next</)
  })
})
