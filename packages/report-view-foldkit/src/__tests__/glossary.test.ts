import { describe, expect, test } from "bun:test"

import { definitions } from "../shell/glossary.js"

describe("glossary", () => {
  test("defines each term in a sentence or two a tooltip can hold", () => {
    for (const [term, definition] of Object.entries(definitions)) {
      expect(definition.length, term).toBeGreaterThan(20)
      expect(definition.length, term).toBeLessThanOrEqual(220)
      expect(definition, term).toMatch(/^[A-Z].*\.$/)
    }
  })
})
