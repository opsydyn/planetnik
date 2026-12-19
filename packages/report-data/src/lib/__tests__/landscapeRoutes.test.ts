import { describe, expect, test } from "bun:test"
import {
  getLandscapeRepoRouteParam,
  getLandscapeRepositoryCodeCityHref,
  emptyRepositoryTopologyRedirects,
  getLandscapeRepositoryHref,
  landscapeRepositoryRedirects,
  mapLandscapeRepositoryRoute,
  singleRepositoryPageRedirects,
} from "../landscapeRoutes.js"

describe("landscape repository addresses", () => {
  test("reads as owner/repo", () => {
    expect(getLandscapeRepoRouteParam("alan/xmas-advent")).toBe("alan/xmas-advent")
    expect(getLandscapeRepositoryHref("alan/xmas-advent")).toBe("/landscape/repositories/alan/xmas-advent")
  })

  test("keeps a key with no owner as one segment", () => {
    expect(getLandscapeRepoRouteParam("c4-board")).toBe("c4-board")
  })

  test("encodes each segment on its own", () => {
    expect(getLandscapeRepoRouteParam("my org/repo+1")).toBe("my$20org/repo$2B1")
  })

  test("puts the Code City page under the readable address", () => {
    expect(getLandscapeRepositoryCodeCityHref("alan/xmas-advent")).toBe(
      "/landscape/repositories/alan/xmas-advent/code-city",
    )
    expect(mapLandscapeRepositoryRoute("alan/xmas-advent", "/code-city")).toBe(
      "/landscape/repositories/alan/xmas-advent/code-city",
    )
  })
})

describe("redirects from the old repository addresses", () => {
  test("send the old address and every page under it to the readable one", () => {
    expect(landscapeRepositoryRedirects(["alan/xmas-advent"])).toEqual({
      rules: [
        "/landscape/repositories/alan$2Fxmas-advent /landscape/repositories/alan/xmas-advent/ 301",
        "/landscape/repositories/alan$2Fxmas-advent/* /landscape/repositories/alan/xmas-advent/:splat 301",
      ],
      dropped: [],
    })
  })

  test("need none for a key whose address has not changed", () => {
    expect(landscapeRepositoryRedirects(["c4-board"])).toEqual({ rules: [], dropped: [] })
  })

  test("list the static rules before the wildcard ones, as Cloudflare requires", () => {
    const { rules } = landscapeRepositoryRedirects(["a/one", "b/two"])
    expect(rules.map((rule) => rule.includes("*"))).toEqual([false, false, true, true])
  })

  test("stop at Cloudflare's 100 wildcard rules and name the repositories left out", () => {
    const keys = Array.from({ length: 102 }, (_, index) => `owner/repo-${String(index).padStart(3, "0")}`)
    const { rules, dropped } = landscapeRepositoryRedirects(keys)
    expect(rules.filter((rule) => rule.includes("*"))).toHaveLength(100)
    expect(rules.filter((rule) => !rule.includes("*"))).toHaveLength(102)
    expect(dropped).toEqual(["owner/repo-100", "owner/repo-101"])
  })
})

describe("redirects from the single-repository pages in a landscape build", () => {
  const rules = singleRepositoryPageRedirects()
  const source = (rule: string) => rule.split(" ")[0]!
  const target = (from: string) => rules.find((rule) => source(rule) === from)?.split(" ")[1]

  test("send a page every repository has to the list of repositories", () => {
    expect(target("/hotspots")).toBe("/landscape/repositories/")
    expect(target("/units/complexity")).toBe("/landscape/repositories/")
    expect(target("/code-city")).toBe("/landscape/repositories/")
  })

  test("send a page the landscape has its own version of to that version", () => {
    expect(target("/contributors")).toBe("/landscape/contributors/")
    expect(target("/topology")).toBe("/landscape/topology/")
  })

  test("send a page no repository has to the landscape dashboard", () => {
    expect(target("/overview")).toBe("/landscape/")
    expect(target("/trends")).toBe("/landscape/")
  })

  test("match each address with and without its trailing slash", () => {
    expect(rules).toContain("/overview /landscape/ 302")
    expect(rules).toContain("/overview/ /landscape/ 302")
    const pages = rules.map(source).filter((path) => !path.endsWith("/"))
    expect(rules.map(source).toSorted()).toEqual([...pages, ...pages.map((page) => `${page}/`)].toSorted())
  })

  test("are temporary, since the same address is a page in a single-repository build", () => {
    expect(rules.filter((rule) => !rule.endsWith(" 302"))).toEqual([])
  })

  test("are static, so they can go before the repositories' wildcard rules", () => {
    expect(rules.filter((rule) => /[*:]/.test(source(rule)))).toEqual([])
  })

  test("leave alone the pages both kinds of build share", () => {
    for (const shared of ["/", "/about", "/guide", "/technology", "/explore", "/coming-soon", "/landscape"]) {
      expect(target(shared)).toBeUndefined()
      expect(target(`${shared}/`.replace("//", "/"))).toBeUndefined()
    }
  })
})

describe("emptyRepositoryTopologyRedirects", () => {
  test("sends a repository's missing topology page to the landscape's, with and without the slash", () => {
    expect(emptyRepositoryTopologyRedirects(["alan/xmas-advent"])).toEqual([
      "/landscape/repositories/alan/xmas-advent/topology /landscape/topology/ 302",
      "/landscape/repositories/alan/xmas-advent/topology/ /landscape/topology/ 302",
    ])
  })

  test("writes nothing when every repository has a topology", () => {
    expect(emptyRepositoryTopologyRedirects([])).toEqual([])
  })
})
