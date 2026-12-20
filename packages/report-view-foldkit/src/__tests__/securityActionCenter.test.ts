import { describe, expect, test } from "bun:test"
import { HtmlServer } from "effect/ui/html"

import {
  type AdvisoryGroup,
  type ActionItem,
  Message,
  type Props,
  SecurityActionCenter,
  matchesFilter,
  update,
} from "../security/securityActionCenter.js"
import { serverRender } from "./serverRender.js"

const item = (id: string, overrides: Partial<ActionItem> = {}): ActionItem => ({
  id,
  advisory: `GHSA-${id}`,
  advisoryHref: `https://github.com/advisories/GHSA-${id}`,
  repo: "api",
  repoHref: "/landscape/repositories/api",
  manifestPath: "package.json",
  severity: "high",
  package: "lodash",
  ecosystem: "npm",
  ageDays: 12,
  sharedRepoCount: 2,
  action: "Upgrade lodash",
  patchedVersion: "4.17.21",
  summary: "Prototype pollution",
  ...overrides,
})

const group = (id: string, overrides: Partial<AdvisoryGroup> = {}): AdvisoryGroup => ({
  id,
  advisory: `GHSA-${id}`,
  advisoryHref: `https://github.com/advisories/GHSA-${id}`,
  severity: "high",
  summary: "Prototype pollution",
  packageCount: 1,
  repoCount: 2,
  openCount: 2,
  patchAvailableCount: 1,
  affectedRepos: [
    {
      id: `${id}-web`,
      repo: "web",
      manifestPath: "apps/web/package.json",
      package: "lodash",
      ecosystem: "npm",
      ageDays: 30,
      action: "Upgrade lodash",
      patchedVersion: "4.17.21",
    },
  ],
  ...overrides,
})

const props: Props = {
  items: [
    item("a", { severity: "critical", knownExploited: true, hasPatch: true, epssPercentileLabel: "97th" }),
    item("b", { hasPatch: true, isExploitLikely: true }),
    item("c", { severity: "low", patchedVersion: "—", repoHref: undefined }),
  ],
  advisoryGroups: [group("a", { severity: "critical", knownExploited: true }), group("c", { patchAvailableCount: 0 })],
}

const render = () => serverRender(HtmlServer.renderToHtml(SecurityActionCenter, props))

describe("security action center, state", () => {
  test("a chip selects its filter", () => {
    expect(update("all", Message.SelectedFilter({ filter: "kev" }))).toBe("kev")
  })
})

describe("security action center, server-rendered", () => {
  test("counts each filter's matches on its chip, with All pressed", async () => {
    const html = await render()
    expect(html).toMatch(
      /aria-pressed="true"[^>]*><span>All<\/span><span class="security-action-center__chip-count">3</,
    )
    expect(html).toMatch(/<span>KEV<\/span><span class="security-action-center__chip-count">1</)
    expect(html).toMatch(/<span>Patch ready<\/span><span class="security-action-center__chip-count">2</)
    expect(html).toMatch(/<span>Exploit likely<\/span><span class="security-action-center__chip-count">2</)
  })

  test("draws a card per item with its badges and patch target", async () => {
    const html = await render()
    expect(html).toContain('class="security-action-card security-action-card--critical"')
    expect(html).toContain('<span class="security-badge security-badge--kev">KEV</span>')
    expect(html).toContain('<span class="security-badge security-badge--epss">EPSS 97th</span>')
    expect(html).toContain('<a href="/landscape/repositories/api">api</a>')
    expect(html).toContain('<span class="security-action-card__metric-value">Review</span>')
  })

  test("groups advisories into drilldowns of the affected repositories", async () => {
    const html = await render()
    expect(html).toContain('<details class="security-advisory-group">')
    expect(html).toContain('<span class="security-badge security-badge--patch">1 patch-ready</span>')
    expect(html).toContain("lodash · npm · open 30d")
  })
})

describe("security action center, filters", () => {
  test("KEV and exploit-likely filters match what each claims", () => {
    const kev = { severity: "low", knownExploited: true }
    const likely = { severity: "low", isExploitLikely: true }
    expect([matchesFilter("kev", kev), matchesFilter("kev", likely)]).toEqual([true, false])
    expect([matchesFilter("exploit", kev), matchesFilter("exploit", likely)]).toEqual([true, true])
    expect(matchesFilter("critical", { severity: "CRITICAL" })).toBe(true)
  })
})

describe("security action center, long lists", () => {
  test("shows the first six cards and keeps the rest behind Show more", async () => {
    const many: Props = {
      items: Array.from({ length: 9 }, (_, index) => item(`m${index}`)),
      advisoryGroups: [],
    }
    const html = await serverRender(HtmlServer.renderToHtml(SecurityActionCenter, many))
    const [shown, rest] = html.split('<details class="security-action-center__more">')

    expect(rest).toBeDefined()
    expect(shown!.match(/<article /g)).toHaveLength(6)
    expect(rest).toContain("<summary>Show 3 more</summary>")
    expect(rest!.match(/<article /g)).toHaveLength(3)
  })

  test("needs no Show more for six cards or fewer", async () => {
    const html = await render()
    expect(html).not.toContain("security-action-center__more")
  })

  test("shows the first five advisory drilldowns and keeps the rest behind Show more", async () => {
    const many: Props = {
      items: [],
      advisoryGroups: Array.from({ length: 8 }, (_, index) => group(`g${index}`)),
    }
    const html = await serverRender(HtmlServer.renderToHtml(SecurityActionCenter, many))
    const [shown, rest] = html.split(
      '<details class="security-action-center__more security-action-center__more--groups">',
    )

    expect(rest).toBeDefined()
    expect(shown!.match(/<details class="security-advisory-group"/g)).toHaveLength(5)
    expect(rest).toContain("<summary>Show 3 more advisories</summary>")
    expect(rest!.match(/<details class="security-advisory-group"/g)).toHaveLength(3)
  })

  test("counts one repository and one package in the singular", async () => {
    const one: Props = { items: [], advisoryGroups: [group("solo", { repoCount: 1, packageCount: 1 })] }
    const html = await serverRender(HtmlServer.renderToHtml(SecurityActionCenter, one))
    expect(html).toContain(">1 repo<")
    expect(html).toContain(">1 package<")
  })

  test("needs no Show more for five advisory drilldowns or fewer", async () => {
    const html = await render()
    expect(html).not.toContain("security-action-center__more--groups")
  })
})
