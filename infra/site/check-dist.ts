/*
 * Checks apps/foldkit-site/dist is fit to deploy to Cloudflare, before Alchemy uploads it:
 *
 * - it exists and has an index page;
 * - it was built for the root (PLANETNIK_BASE=/), not for GitHub Pages' /planetnik base;
 * - no file is over Cloudflare's 25 MiB limit for a static asset, and there are no more
 *   files than a Worker version may hold;
 * - no contributor email address is left in it. The deploy redacts them from the data
 *   before the build (packages/report-data/src/scripts/redactContributors.ts), and this
 *   is the check that it did. It names the files, never the addresses: CI logs are public.
 *
 * Exits non-zero, naming what is wrong.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { extname, join, relative } from "node:path"

import { findAddresses } from "@planetnik/report-data/lib/redaction"

const dist = join(import.meta.dir, "../../apps/foldkit-site/dist")
const MAX_FILE_BYTES = 25 * 1024 * 1024
const MAX_FILES = 20_000
/** Files the site serves as text, where an address could be read. */
const TEXT_EXTENSIONS = new Set([".html", ".json", ".js", ".mjs", ".xml", ".txt", ".css", ".svg", ".webmanifest"])

const files: Array<{ path: string; size: number }> = []
const walk = (dir: string): void => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const stat = statSync(path)
    if (stat.isDirectory()) walk(path)
    else files.push({ path, size: stat.size })
  }
}

const problems: string[] = []
const index = join(dist, "index.html")
if (!existsSync(index)) {
  problems.push(`${dist} has no index.html. Build the site first: bun run build:site`)
} else {
  walk(dist)
  if (/(?:href|src|url)=["']?\/planetnik\//.test(readFileSync(index, "utf8"))) {
    problems.push("dist was built for GitHub Pages' /planetnik base. Build it with PLANETNIK_BASE=/")
  }
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      const mib = (file.size / 1024 / 1024).toFixed(1)
      problems.push(`${relative(dist, file.path)} is ${mib} MiB; Cloudflare serves static assets of up to 25 MiB`)
    }
  }
  if (files.length > MAX_FILES) {
    problems.push(`dist holds ${files.length} files; a Worker version may hold ${MAX_FILES}`)
  }
  // A page's own address can hold one too: contributor pages are folders named after them.
  const withAddresses = files.filter(
    (file) =>
      findAddresses(relative(dist, file.path)).length > 0 ||
      (TEXT_EXTENSIONS.has(extname(file.path)) && findAddresses(readFileSync(file.path, "utf8")).length > 0),
  )
  if (withAddresses.length > 0) {
    const shown = withAddresses.slice(0, 10).map((file) => `  ${relative(dist, file.path)}`)
    problems.push(
      [
        `${withAddresses.length} files hold email addresses. Redact the data before building:`,
        "bun packages/report-data/src/scripts/redactContributors.ts <analysis folder>",
        ...shown,
        ...(withAddresses.length > shown.length ? [`  …and ${withAddresses.length - shown.length} more`] : []),
      ].join("\n"),
    )
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`)
  process.exit(1)
}
const largest = Math.max(...files.map((file) => file.size)) / 1024 / 1024
console.log(`✓ dist is ready: ${files.length} files, the largest ${largest.toFixed(1)} MiB, built for /, no addresses`)
