/**
 * Contributor addresses out of analysis data, before a public site is built from it.
 *
 * The analyzer keys contributors by email address, and the address reaches the
 * site everywhere: tables, chart labels, search and page addresses. Rather than
 * hide it at each of those, the data is rewritten first. Every address becomes a
 * pseudonym made from the person's name and a short hash of the address, such as
 * `ada-lovelace-3f2a1c`, in values, in text, in object keys and in file names.
 * The pseudonym is stable from one analysis to the next, so page addresses stay
 * put, and it holds no `@`, so nothing downstream mistakes it for an address.
 */
import { createHash } from "node:crypto"
import { extname } from "node:path"

/**
 * An email address, as the analyzer writes it: plain, or inside a link with its
 * characters URI-encoded (`%40`) or in the site's route encoding (`$40`). The
 * part before the @ may hold brackets, as GitHub's bot identities do:
 * `49699333+dependabot[bot]@users.noreply.github.com`. Only the escapes for
 * `+`, `[` and `]` count as part of it, so an encoded `/` before an address in a
 * path (`owner$2Frepo`) is never read as part of one, nor are the hex digits of
 * an escape just before it. Nor is the letter of a JSON escape: raw JSON holds a
 * Python decorator at the start of a line as `\n@app.route`, which is code, not
 * the address `n@app.route`.
 */
const ADDRESS =
  /(?<![%$][0-9A-Fa-f]?)(?<!\\(?:u[0-9A-Fa-f]{0,3})?)(?:[A-Za-z0-9._+\-[\]]|[%$](?:2[Bb]|5[BbDd]))+(?:@|%40|\$40)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g

/** The address a match stands for, with any `%XX` or `$XX` escapes decoded. */
const decodeAddress = (match: string): string =>
  match.replace(/[%$]([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))

/** Fields that hold an address. */
const ADDRESS_KEYS = new Set(["email", "authorEmail", "committerEmail", "contributorEmail"])

/** Fields that hold a person's name, sometimes only an address when the name is unknown. */
const NAME_KEYS = new Set(["userName", "name", "displayName", "authorName", "committerName", "contributorName"])

const isAddress = (value: string): boolean => new RegExp(`^(?:${ADDRESS.source})$`).test(value)

const holdsAddress = (value: string): boolean => new RegExp(ADDRESS.source).test(value)

const slug = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

/** The pseudonym for an address: the name as a slug, or "contributor", and six hex digits of its hash. */
export const pseudonymFor = (address: string, name?: string): string => {
  const hash = createHash("sha256").update(address.toLowerCase()).digest("hex").slice(0, 6)
  const named = name === undefined || isAddress(name) ? "" : slug(name)
  return `${named || "contributor"}-${hash}`
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * Every address in the data, with the first real name found beside it: the
 * same object holds an address field and a name field that is not itself an
 * address.
 */
export const collectIdentities = (documents: Iterable<unknown>): Map<string, string> => {
  const identities = new Map<string, string>()
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!isRecord(value)) return
    const addresses = Object.entries(value)
      .filter(([key, field]) => ADDRESS_KEYS.has(key) && typeof field === "string" && isAddress(field))
      .map(([, field]) => decodeAddress(field as string).toLowerCase())
    const name = Object.entries(value).find(
      ([key, field]) => NAME_KEYS.has(key) && typeof field === "string" && field.trim() !== "" && !holdsAddress(field),
    )?.[1] as string | undefined
    for (const address of addresses) {
      if (name !== undefined && !identities.has(address)) identities.set(address, name.trim())
    }
    for (const field of Object.values(value)) visit(field)
  }
  for (const document of documents) visit(document)
  return identities
}

const pseudonymIn =
  (identities: ReadonlyMap<string, string>) =>
  (address: string): string =>
    pseudonymFor(address, identities.get(address.toLowerCase()))

// The pseudonym holds only letters, digits and hyphens, so it reads the same in
// a link as in text, and an encoded address needs no encoded replacement. One
// pass can leave an address behind where two run together (`a@b.com@c.com`
// leaves `<pseudonym>@c.com`), so it repeats until none is left.
const redactText = (text: string, identities: ReadonlyMap<string, string>): string => {
  let redacted = text
  for (let pass = 0; pass < 8 && holdsAddress(redacted); pass++) {
    redacted = redacted.replace(ADDRESS, (match) => pseudonymIn(identities)(decodeAddress(match)))
  }
  return redacted
}

/**
 * The value with every address replaced by its pseudonym. A name field that
 * held only an address gets the person's name instead, where one is known.
 */
export const redactValue = (value: unknown, identities: ReadonlyMap<string, string>): unknown => {
  if (typeof value === "string") return redactText(value, identities)
  if (Array.isArray(value)) return value.map((item) => redactValue(item, identities))
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => {
      const named =
        NAME_KEYS.has(key) && typeof field === "string" && isAddress(field)
          ? identities.get(decodeAddress(field).toLowerCase())
          : undefined
      return [
        redactText(key, identities),
        named === undefined ? redactValue(field, identities) : redactText(named, identities),
      ]
    }),
  )
}

/** A file name with any address in it replaced, keeping its URI encoding. */
export const redactFileName = (fileName: string, identities: ReadonlyMap<string, string>): string => {
  // The extension comes off first, or `ada@example.com.json` reads as an address at `example.com.json`.
  const extension = extname(fileName)
  const stem = fileName.slice(0, fileName.length - extension.length)
  const decoded = decodeURIComponent(stem)
  const redacted = redactText(decoded, identities)
  return redacted === decoded ? fileName : `${encodeURIComponent(redacted)}${extension}`
}

/** The addresses in a page or a path, decoded, including those in links. */
export const findAddresses = (text: string): Array<string> =>
  [...text.matchAll(ADDRESS)].map((match) => decodeAddress(match[0]))
