import { describe, expect, test } from "bun:test"

import { type ContentReader, getEntry } from "../contentReader.js"

const reader = (entries: ReadonlyArray<{ id: string; data: unknown }>): ContentReader => ({
  // The reader's entries are typed per collection; the test only needs ids.
  getCollection: async () => entries as never,
})

describe("getEntry", () => {
  test("finds the entry with the given id in its collection", async () => {
    const entry = await getEntry(
      reader([
        { id: "other", data: {} },
        { id: "summary", data: { metadata: {} } },
      ]),
      "analysis",
      "summary",
    )

    expect(entry?.id).toBe("summary")
  })

  test("is undefined when the collection has no such entry, as Astro's getEntry is", async () => {
    expect(await getEntry(reader([]), "analysis", "summary")).toBeUndefined()
  })
})
