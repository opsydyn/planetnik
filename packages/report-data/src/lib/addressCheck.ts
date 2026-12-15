/**
 * The check that no contributor address is left: in analysis data after it is
 * redacted, and in a built site before it is uploaded. It counts and never
 * names, since what it would name (an address, or a path holding one) is what
 * must stay out of public CI logs.
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import { extname, join, relative } from "node:path"

import { findAddresses } from "./redaction.js"

/** Files read as text, where an address could be read. */
export const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
  ".json",
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".svg",
  ".xml",
  ".txt",
  ".csv",
  ".md",
  ".yaml",
  ".yml",
  ".webmanifest",
])

const SKIPPED = new Set([".git", "node_modules"])

/** Every file under the root, skipping version control and installed packages. */
export const filesUnder = (root: string): Array<string> => {
  const files: Array<string> = []
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      if (SKIPPED.has(name)) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) visit(path)
      else files.push(path)
    }
  }
  visit(root)
  return files
}

export type AddressCount = Readonly<{ files: number; inPaths: number }>

/**
 * How many of the files hold an address, in their path below the root (a page
 * named after a contributor) or in their text, and how many of those in the path.
 */
export const countAddresses = (root: string, files: Iterable<string>): AddressCount => {
  let count = 0
  let inPaths = 0
  for (const file of files) {
    const inPath = findAddresses(relative(root, file)).length > 0
    if (inPath) inPaths++
    if (inPath || (TEXT_EXTENSIONS.has(extname(file)) && findAddresses(readFileSync(file, "utf8")).length > 0)) count++
  }
  return { files: count, inPaths }
}

/** The count as one line for a log. */
export const describeCount = ({ files, inPaths }: AddressCount): string =>
  `${files} ${files === 1 ? "file holds" : "files hold"} an email address (${inPaths} in the file's path)`

/**
 * Where in a file an address is, safe to log: its extension, and for JSON the
 * names of the fields that hold one. Field names come from the analyzer's
 * schema, never from contributor data; one that is itself an address, as in a
 * map keyed by address, is shown only as "a key".
 */
export const describeWhere = (file: string): string => {
  const extension = extname(file) || "(no extension)"
  if (extension !== ".json") return `${extension} text`
  const fields = new Set<string>()
  const visit = (value: unknown, field: string): void => {
    if (typeof value === "string") {
      if (findAddresses(value).length > 0) fields.add(field)
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item, field)
    } else if (typeof value === "object" && value !== null) {
      for (const [key, item] of Object.entries(value)) {
        const safeKey = findAddresses(key).length > 0 ? "a key" : key
        if (safeKey === "a key") fields.add(safeKey)
        visit(item, safeKey)
      }
    }
  }
  try {
    visit(JSON.parse(readFileSync(file, "utf8")) as unknown, "(top level)")
  } catch {
    return ".json that does not parse"
  }
  return fields.size === 0 ? ".json, outside any string value" : `.json in ${[...fields].sort().join(", ")}`
}
