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
