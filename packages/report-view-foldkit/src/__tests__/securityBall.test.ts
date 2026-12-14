import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import { Message, type Props, type RepoSecurity, SecurityBall } from "../security/securityBall.js"
import { serverRender } from "./serverRender.js"

const repo = (name: string, overrides: Partial<RepoSecurity> = {}): RepoSecurity => ({
  repo: name,
  href: `/landscape/repositories/${name}`,
  totalAlerts: 10,
  openAlerts: 6,
  critical: 0,
  high: 2,
  medium: 3,
  low: 1,
  mttrDays: 12,
  oldestOpenDays: 40,
  ...overrides,
})

const props: Props = {
  repos: [
    repo("quiet", { totalAlerts: 0, openAlerts: 0, high: 0, medium: 0, low: 0 }),
    repo("api", { openAlerts: 9, critical: 2 }),
    repo("web", { href: undefined, mttrDays: null }),
  ],
  totalOpen: 15,
  severityCounts: { critical: 2, high: 4, medium: 6, low: 2 },
  exposureScore: 0.42,
}

const story = <A>(given: Props, run: (s: Story.Steps<typeof SecurityBall>) => A): A =>
  Effect.runSync(Effect.scoped(Effect.map(Story.make(SecurityBall, given), run)))

describe("security ball, state", () => {
  test("selects the first repository with alerts and pulses when any alert is critical", () => {
    const state = story(props, (s) => s.model)
    expect(state.selectedRepo).toBe("api")
    expect(state.alertsEnabled).toBe(true)
  })

  test("does not pulse without critical alerts, and cannot be turned on", () => {
    const calm: Props = { ...props, repos: [repo("web")], severityCounts: { ...props.severityCounts, critical: 0 } }
    const state = story(calm, (s) => s.send(Message.ToggledAlerts()).model)
    expect(state.alertsEnabled).toBe(false)
  })

  test("the pulse can be turned off, and stays off for a reader who asks for reduced motion", () => {
    expect(story(props, (s) => s.send(Message.ToggledAlerts()).model.alertsEnabled)).toBe(false)
    expect(story(props, (s) => s.send(Message.ChangedReducedMotion({ reduce: true })).model.alertsEnabled)).toBe(false)
  })

  test("selecting a repository describes it", () => {
    expect(story(props, (s) => s.send(Message.SelectedRepo({ repo: "web" })).model.selectedRepo)).toBe("web")
  })
})

describe("security ball, server-rendered", () => {
  test("reads out the landscape's open, critical and exposure figures", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(SecurityBall, props))
    expect(html).toContain(">15 OPEN<")
    expect(html).toContain(">2 CRITICAL<")
    expect(html).toContain(">42% EXPOSURE<")
  })

  test("orbits only the repositories with alerts, labelled and linked where they have a page", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(SecurityBall, props))
    expect(html).not.toContain(">quiet<")
    expect(html).toMatch(/<a href="\/landscape\/repositories\/api"[^>]*><text[^>]*>api<\/text><\/a>/)
    expect(html).toMatch(/<text[^>]*>web<\/text>/)
    expect(html).toContain("<title>api: 9 open / 10 total. Critical 2 • High 2 • Med 3 • Low 1. MTTR 12 days</title>")
  })

  test("describes the selected repository under the chart", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(SecurityBall, props))
    expect(html).toContain('<a href="/landscape/repositories/api">api ↗</a>')
    expect(html).toContain("9 open of 10 total alerts • MTTR 12d • Oldest open 40d")
    expect(html).toContain(">Critical Pulse On<")
  })

  test("draws nothing when no repository has alerts", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(SecurityBall, { ...props, repos: [props.repos[0]!] }))
    expect(html).toContain("hidden")
    expect(html).not.toContain("OPEN")
  })
})
