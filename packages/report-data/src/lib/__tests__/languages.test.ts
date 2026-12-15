import { describe, expect, test } from "bun:test"

import { extensionOf, languageName } from "../languages.js"

describe("extensionOf", () => {
  test("strips the analyzer's matching pattern and leading dot", () => {
    expect(extensionOf("*.js")).toBe("js")
    expect(extensionOf(".tsx")).toBe("tsx")
    expect(extensionOf("json")).toBe("json")
    expect(extensionOf("*.D.TS")).toBe("d.ts")
  })
})

describe("languageName", () => {
  test("names a known extension, whatever form it arrives in", () => {
    expect(languageName("*.js")).toBe("JavaScript")
    expect(languageName("ts")).toBe("TypeScript")
    expect(languageName(".json")).toBe("JSON")
  })

  test("keeps extensions that share a language apart", () => {
    const names = ["js", "mjs", "cjs", "jsx", "ts", "tsx", "mts"].map(languageName)
    expect(new Set(names).size).toBe(names.length)
  })

  test("falls back to the bare extension with its dot", () => {
    expect(languageName("*.zzz")).toBe(".zzz")
  })
})
