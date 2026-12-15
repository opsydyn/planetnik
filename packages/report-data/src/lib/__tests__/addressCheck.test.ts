import { afterAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { countAddresses, describeCount, describeWhere, filesUnder } from "../addressCheck.js"

const root = mkdtempSync(join(tmpdir(), "address-check-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const write = (path: string, text: string): void => {
  const full = join(root, path)
  mkdirSync(join(full, ".."), { recursive: true })
  writeFileSync(full, text)
}

describe("countAddresses", () => {
  test("counts files holding an address in their text or their path, and nothing else", () => {
    write("index.html", "<p>ada-lovelace-3f2a1c</p>")
    write("topology/index.html", '<a href="/contributors/ada%40example.com">Ada</a>')
    write("contributors/49699333$2Bdependabot$5Bbot$5D$40users.noreply.github.com/index.html", "<p>bot</p>")
    write("logo.png", "ada@example.com")
    write("node_modules/x/readme.md", "ada@example.com")

    const count = countAddresses(root, filesUnder(root))
    expect(count).toEqual({ files: 2, inPaths: 1 })
    expect(describeCount(count)).toBe("2 files hold an email address (1 in the file's path)")
  })

  test("the description never holds an address", () => {
    expect(describeCount({ files: 1, inPaths: 0 })).not.toMatch(/@|%40|\$40/)
  })
})

describe("describeWhere", () => {
  test("names the extension and the fields holding an address, never the address", () => {
    write("data/impact.json", JSON.stringify({ c: [{ top_routes: ["/c/ada%40example.com"], n: 1 }], "x@y.org": 2 }))
    write("data/notes.md", "ada@example.com")
    const where = describeWhere(join(root, "data/impact.json"))
    expect(where).toBe(".json in a key, top_routes")
    expect(describeWhere(join(root, "data/notes.md"))).toBe(".md text")
    expect(where).not.toMatch(/@|%40|\$40|example/)
  })
})
