import { describe, expect, test } from "bun:test"

import { collectIdentities, findAddresses, pseudonymFor, redactFileName, redactValue } from "../redaction.js"

describe("pseudonymFor", () => {
  test("is the person's name as a slug, with a short stable suffix", () => {
    const pseudonym = pseudonymFor("delba@example.com", "Delba de Oliveira")
    expect(pseudonym).toMatch(/^delba-de-oliveira-[0-9a-f]{6}$/)
    expect(pseudonymFor("delba@example.com", "Delba de Oliveira")).toBe(pseudonym)
  })

  test("keeps two addresses of one person apart", () => {
    expect(pseudonymFor("delba@example.com", "Delba")).not.toBe(pseudonymFor("delba@other.org", "Delba"))
  })

  test("ignores case in the address", () => {
    expect(pseudonymFor("Delba@Example.com", "Delba")).toBe(pseudonymFor("delba@example.com", "Delba"))
  })

  test("falls back to 'contributor' with no usable name, and never holds an @", () => {
    expect(pseudonymFor("x@example.com")).toMatch(/^contributor-[0-9a-f]{6}$/)
    expect(pseudonymFor("x@example.com", "x@example.com")).toMatch(/^contributor-[0-9a-f]{6}$/)
    expect(pseudonymFor("x@example.com", "Ñandú Ölçer")).toMatch(/^nandu-olcer-[0-9a-f]{6}$/)
  })
})

describe("collectIdentities", () => {
  test("pairs each address with the first real name found beside it", () => {
    const identities = collectIdentities([
      { contributors: [{ email: "a@example.com", displayName: "a@example.com" }] },
      { contributors: [{ email: "A@example.com", userName: "Ada Lovelace" }] },
      { authorEmail: "b@example.com", authorName: "Brendan" },
    ])
    expect(identities.get("a@example.com")).toBe("Ada Lovelace")
    expect(identities.get("b@example.com")).toBe("Brendan")
  })
})

describe("redactValue", () => {
  const identities = new Map([["ada@example.com", "Ada Lovelace"]])

  test("replaces addresses in values, inside text, and in keys", () => {
    const redacted = redactValue(
      {
        email: "ada@example.com",
        message: "Signed-off-by: Ada <ada@example.com>",
        byEmail: { "ada@example.com": 3 },
      },
      identities,
    ) as Record<string, unknown>
    const pseudonym = pseudonymFor("ada@example.com", "Ada Lovelace")
    expect(redacted.email).toBe(pseudonym)
    expect(redacted.message).toBe(`Signed-off-by: Ada <${pseudonym}>`)
    expect(redacted.byEmail).toEqual({ [pseudonym]: 3 })
  })

  test("shows the person's name where a name field held only an address", () => {
    const redacted = redactValue({ email: "ada@example.com", displayName: "ada@example.com" }, identities)
    expect(redacted).toEqual({ email: pseudonymFor("ada@example.com", "Ada Lovelace"), displayName: "Ada Lovelace" })
  })

  test("names an unknown address by pseudonym, and leaves other values alone", () => {
    const redacted = redactValue(["who@example.org", 4, null, true, "react@18.2.0", "@types/node"], identities)
    expect(redacted).toEqual([pseudonymFor("who@example.org"), 4, null, true, "react@18.2.0", "@types/node"])
  })
})

describe("redactFileName", () => {
  test("renames a file named after an address, keeping its encoding", () => {
    const identities = new Map([["ada+x@example.com", "Ada"]])
    expect(redactFileName(`${encodeURIComponent("ada+x@example.com")}.json`, identities)).toBe(
      `${encodeURIComponent(pseudonymFor("ada+x@example.com", "Ada"))}.json`,
    )
    expect(redactFileName("units.json", identities)).toBe("units.json")
  })
})

describe("findAddresses", () => {
  test("finds addresses in text and in encoded links, and nothing in a pseudonym", () => {
    expect(
      findAddresses('<td>ada@example.com</td><a href="/x/ada%40example.com"><a href="/c/noah.gift$40gmail.com">'),
    ).toEqual(["ada@example.com", "ada@example.com", "noah.gift@gmail.com"])
    expect(findAddresses(`<td>${pseudonymFor("ada@example.com", "Ada")}</td>`)).toEqual([])
  })
})
