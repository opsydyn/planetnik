import { describe, expect, test } from "bun:test"
import {
  countOf,
  formatCount,
  formatDay,
  isEmptyTileValue,
  joinList,
  percentOf,
  sentences,
  shownTiles,
} from "../insights/wording.js"

describe("formatCount", () => {
  test("groups thousands and rounds", () => {
    expect(formatCount(190467)).toBe("190,467")
    expect(formatCount(7.6)).toBe("8")
  })
})

describe("countOf", () => {
  test("says one, many and none", () => {
    expect(countOf(1, "file")).toBe("1 file")
    expect(countOf(1022, "line")).toBe("1,022 lines")
    expect(countOf(0, "file")).toBe("no files")
  })

  test("takes an irregular plural", () => {
    expect(countOf(2, "repository", "repositories")).toBe("2 repositories")
    expect(countOf(0, "repository", "repositories")).toBe("no repositories")
  })
})

describe("joinList", () => {
  test("joins with commas and a final and", () => {
    expect(joinList([])).toBe("")
    expect(joinList(["a"])).toBe("a")
    expect(joinList(["a", "b"])).toBe("a and b")
    expect(joinList(["a", "b", "c"])).toBe("a, b and c")
  })
})

describe("percentOf", () => {
  test("rounds to a whole percentage", () => {
    expect(percentOf(78, 100)).toBe("78%")
    expect(percentOf(1, 3)).toBe("33%")
  })

  test("never rounds a little to nothing or nearly all to all", () => {
    expect(percentOf(1, 1000)).toBe("under 1%")
    expect(percentOf(999, 1000)).toBe("over 99%")
    expect(percentOf(1000, 1000)).toBe("100%")
    expect(percentOf(0, 1000)).toBe("0%")
    expect(percentOf(5, 0)).toBe("0%")
  })
})

describe("formatDay", () => {
  test("says the day as a reader would", () => {
    expect(formatDay("2024-06-14")).toBe("14 Jun 2024")
    expect(formatDay("2024-06-14T23:10:00Z")).toBe("14 Jun 2024")
  })

  test("is undefined when the day is unknown", () => {
    expect(formatDay(undefined)).toBeUndefined()
    expect(formatDay("")).toBeUndefined()
    expect(formatDay("not a date")).toBeUndefined()
  })
})

describe("sentences", () => {
  test("capitalises each clause, ends it with a full stop and drops empty ones", () => {
    expect(sentences("no commits since 14 Jun 2024", undefined, false, "", "4 commits in all")).toBe(
      "No commits since 14 Jun 2024. 4 commits in all.",
    )
  })

  test("keeps punctuation a clause already has", () => {
    expect(sentences("Is it tested?", "yes.")).toBe("Is it tested? Yes.")
  })
})

describe("isEmptyTileValue", () => {
  test("treats zero in any spelling as empty", () => {
    for (const value of [0, "0", "0.0", "0%", "0.0%", "00"]) expect(isEmptyTileValue(value)).toBe(true)
  })

  test("treats placeholders as empty", () => {
    for (const value of ["", " ", "—", "–", "-", "Unknown", "N/A", "none", null, undefined, Number.NaN]) {
      expect(isEmptyTileValue(value)).toBe(true)
    }
  })

  test("keeps values that say something", () => {
    for (const value of [1, "1", "0.5", "0.1%", "1,022", "0/43", "8ms", "Alan Currie", "2024-09-26"]) {
      expect(isEmptyTileValue(value)).toBe(false)
    }
  })
})

describe("shownTiles", () => {
  test("drops the empty tiles and keeps the order of the rest", () => {
    const tiles = [
      { label: "Hotspots", value: "33" },
      { label: "Critical", value: "0" },
      { label: "Knowledge-Led", value: "28" },
      { label: "Latest Commit", value: "Unknown" },
    ]
    expect(shownTiles(tiles).map((tile) => tile.label)).toEqual(["Hotspots", "Knowledge-Led"])
  })
})
