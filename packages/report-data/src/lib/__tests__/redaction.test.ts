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

describe("addresses the analyzer writes in other forms", () => {
  const bot = "49699333+dependabot[bot]@users.noreply.github.com"

  test("a bot identity, with brackets before the @, is an address and is named", () => {
    const identities = collectIdentities([{ email: bot, userName: "dependabot[bot]" }])
    expect(identities.get(bot)).toBe("dependabot[bot]")
    expect(redactValue({ email: bot }, identities)).toEqual({ email: pseudonymFor(bot, "dependabot[bot]") })
  })

  test("an address inside a link, encoded as %40 or as the site's $40, is replaced with the same pseudonym", () => {
    const identities = new Map([["ada@example.com", "Ada Lovelace"]])
    const pseudonym = pseudonymFor("ada@example.com", "Ada Lovelace")
    expect(redactValue({ top_routes: ["/contributors/ada%40example.com", "/topology"] }, identities)).toEqual({
      top_routes: [`/contributors/${pseudonym}`, "/topology"],
    })
    expect(redactValue("/c/Ada$40Example.com/", identities)).toBe(`/c/${pseudonym}/`)
  })

  test("an encoded bot identity is replaced whole, leaving no part of the address", () => {
    const encoded = encodeURIComponent(bot)
    const redacted = redactValue(`/contributors/${encoded}`, new Map()) as string
    expect(redacted).toBe(`/contributors/${pseudonymFor(bot)}`)
    expect(findAddresses(redacted)).toEqual([])
    expect(findAddresses(encoded.replace(/%/g, "$"))).toEqual([bot])
  })

  test("a file named after an encoded bot identity is renamed", () => {
    expect(redactFileName(`${encodeURIComponent(bot)}.json`, new Map())).toBe(`${pseudonymFor(bot)}.json`)
  })
})

describe("addresses inside encoded paths", () => {
  test("an encoded slash before an address stays part of the path", () => {
    const pseudonym = pseudonymFor("ada@example.com")
    expect(redactValue("owner$2Frepo$2Fada$40example.com", new Map())).toBe(`owner$2Frepo$2F${pseudonym}`)
    expect(findAddresses("/r/owner%2Frepo%2Fada%40example.com")).toEqual(["ada@example.com"])
  })
})

describe("redaction never puts an address back", () => {
  test("a name holding an address is not used as the person's name", () => {
    const identities = collectIdentities([
      { email: "bob@example.com", userName: "Bob (bob@example.com)" },
      { email: "bob@example.com", displayName: "Bob Builder" },
    ])
    expect(identities.get("bob@example.com")).toBe("Bob Builder")
  })

  test("a name field swapped for the person's name holds no address", () => {
    const identities = new Map([["bob@example.com", "Bob <bob@other.org>"]])
    const redacted = redactValue({ displayName: "bob@example.com" }, identities)
    expect(findAddresses(JSON.stringify(redacted))).toEqual([])
  })

  test("text redacts until no address is left, even where one runs into the next", () => {
    const redacted = redactValue("a@b.com@c.com and x@y.org", new Map()) as string
    expect(findAddresses(redacted)).toEqual([])
  })
})

describe("JSON escapes", () => {
  test("a decorator after an escaped newline is code, not an address", () => {
    expect(findAddresses(JSON.stringify({ code: "def f():\n@app.route\n@pytest.fixture" }))).toEqual([])
    expect(findAddresses('"x\\u000a@app.route"')).toEqual([])
  })

  test("an address on the line after an escaped newline is still found", () => {
    expect(findAddresses(JSON.stringify({ message: "Signed-off-by:\nbob@example.com" }))).toEqual(["bob@example.com"])
    expect(findAddresses('"\\tbob@example.com"')).toEqual(["bob@example.com"])
  })
})
