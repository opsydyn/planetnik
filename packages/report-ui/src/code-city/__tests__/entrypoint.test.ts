import { describe, expect, test } from "bun:test"
import { resolveCodeCityMaterialSpec } from "@planetnik/report-view-foldkit/codeCity/materials"
import * as ReportUi from "../../index.js"

describe("the server-safe Report UI entrypoint", () => {
  test("keeps the browser-only texture factory out of its runtime exports", () => {
    expect(ReportUi.resolveCodeCityMaterialSpec).toBe(resolveCodeCityMaterialSpec)
    expect("createCodeCityTextureAtlas" in ReportUi).toBeFalse()
  })
})
