import { describe, expect, test } from "bun:test"

import { missingDataText } from "../../codeCity/coverageText.js"

describe("missingDataText", () => {
  test("names the missing data in words, not file names", () => {
    expect(missingDataText(["files_test.json"])).toBe("test files")
    expect(missingDataText(["units.json", "hotspots.json"])).toBe("units or hotspots")
    expect(missingDataText(["files_test.json", "component_dependencies.json", "impact.json"])).toBe(
      "test files, component dependencies or impact scores",
    )
  })

  test("keeps a name it does not know as it is", () => {
    expect(missingDataText(["owners.json"])).toBe("owners.json")
  })
})
