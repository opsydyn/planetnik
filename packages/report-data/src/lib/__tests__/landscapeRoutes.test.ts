import { describe, expect, test } from "bun:test"
import {
  getLandscapeRepoRouteParam,
  getLandscapeRepositoryCodeCityHref,
  getLandscapeRepositoryHref,
  landscapeRepositoryRedirects,
  mapLandscapeRepositoryRoute,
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
