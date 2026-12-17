import { describe, expect, test } from "bun:test"
import { breadcrumbTrail } from "../shell/breadcrumbTrail.js"

const repositories = { label: "Repositories", href: "/landscape/repositories" }
const repository = { label: "C4-board", href: "/landscape/repositories/alan/c4-board" }

describe("breadcrumbTrail", () => {
  test("ends with the page's title", () => {
    expect(breadcrumbTrail([{ label: "Dashboard", href: "/" }], "Hotspots")).toEqual([
      { label: "Dashboard", href: "/" },
      { label: "Hotspots" },
    ])
  })

  test("drops the name the crumb before it already gives", () => {
    expect(breadcrumbTrail([repositories, repository], "C4-board Hotspots")).toEqual([
      repositories,
      repository,
      { label: "Hotspots" },
    ])
  })

  test("makes the crumb before it the current page when the title is only that name", () => {
    expect(breadcrumbTrail([repositories, repository], "C4-board")).toEqual([repositories, { label: "C4-board" }])
  })

  test("keeps a title that only begins with the same letters", () => {
    expect(breadcrumbTrail([repository], "C4-boards compared")).toEqual([repository, { label: "C4-boards compared" }])
  })

  test("works with no crumbs before it", () => {
    expect(breadcrumbTrail([], "Explore codebases")).toEqual([{ label: "Explore codebases" }])
  })
})
