/*
 * Rewrites analysis data in place so no contributor address reaches a public
 * build. See ../lib/redaction.ts for what replaces each address.
 *
 *   bun packages/report-data/src/scripts/redactContributors.ts <dir> [<dir> …]
 *
 * Give it the analysis output: `_reports` for one repository, or the landscape
 * root, `_landscape`, which holds the landscape's data and each repository's.
 * Only files under a `data` folder change, so the cloned sources beside them are
 * left alone. Then it checks its own work, and fails if any address is left,
 * so a deploy stops before the build. It prints counts and never an address,
 * since CI logs are public.
 */
import { readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
import { basename, dirname, extname, join, sep } from "node:path"

import { countAddresses, describeCount, describeWhere, filesUnder, TEXT_EXTENSIONS } from "../lib/addressCheck.js"
import { collectIdentities, redactFileName, redactValue } from "../lib/redaction.js"
const SKIPPED = new Set([".git", "node_modules"])

/** Every file and folder under the root, deepest first, so renaming one never moves another still to visit. */
const walk = (root: string): Array<string> => {
  const entries: Array<string> = []
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      if (SKIPPED.has(name)) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) visit(path)
      entries.push(path)
    }
  }
  visit(root)
  return entries
}

const isUnderData = (path: string): boolean => path.split(sep).includes("data")

const roots = process.argv.slice(2)
if (roots.length === 0) {
  console.error("Usage: redactContributors.ts <dir> [<dir> …]")
  process.exit(1)
}

const entries = roots.flatMap(walk).filter(isUnderData)
const files = entries.filter((path) => statSync(path).isFile())
const jsonFiles = files.filter((path) => extname(path) === ".json")
const textFiles = files.filter((path) => extname(path) !== ".json" && TEXT_EXTENSIONS.has(extname(path)))

// Pass 1: who each address belongs to, from every file, so a name found in one
// repository's data names the same person in the landscape's.
const identities = collectIdentities(
  (function* () {
    for (const path of jsonFiles) yield JSON.parse(readFileSync(path, "utf-8")) as unknown
  })(),
)

// Pass 2: rewrite the contents.
let rewritten = 0
for (const path of jsonFiles) {
  const before = JSON.parse(readFileSync(path, "utf-8")) as unknown
  const after = JSON.stringify(redactValue(before, identities))
  if (after !== JSON.stringify(before)) {
    writeFileSync(path, after)
    rewritten++
  }
}
for (const path of textFiles) {
  const before = readFileSync(path, "utf-8")
  const after = redactValue(before, identities) as string
  if (after !== before) {
    writeFileSync(path, after)
    rewritten++
  }
}

// Pass 3: rename files and folders named after an address, deepest first.
let renamed = 0
for (const path of entries) {
  const name = basename(path)
  const redacted = redactFileName(name, identities)
  if (redacted !== name) {
    renameSync(path, join(dirname(path), redacted))
    renamed++
  }
}

console.log(
  `Redacted contributor addresses: ${identities.size} named, ${rewritten} files rewritten, ${renamed} files renamed.`,
)

// Check: nothing the site could publish still holds an address. On failure it
// says where (file type and field), never which file or what address.
const left = roots
  .map((root) => countAddresses(root, filesUnder(root).filter(isUnderData)))
  .reduce((total, count) => ({ files: total.files + count.files, inPaths: total.inPaths + count.inPaths }))
if (left.files > 0) {
  const where = new Set(
    roots
      .flatMap((root) => filesUnder(root).filter(isUnderData))
      .filter((file) => countAddresses(dirname(file), [file]).files > 0)
      .map(describeWhere),
  )
  console.error(`✗ After redaction, ${describeCount(left)}. Fix the redaction before building a public site.`)
  for (const place of where) console.error(`  found in ${place}`)
  process.exit(1)
}
