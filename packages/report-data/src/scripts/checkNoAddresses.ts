/*
 * Fails if any file under the given folders holds a contributor email address,
 * in its text or its path. Run it on a built site before it is uploaded:
 *
 *   bun packages/report-data/src/scripts/checkNoAddresses.ts apps/foldkit-site/dist
 *
 * It prints counts and never an address or a path, since CI logs are public.
 */
import { countAddresses, describeCount, filesUnder } from "../lib/addressCheck.js"

const roots = process.argv.slice(2)
if (roots.length === 0) {
  console.error("Usage: checkNoAddresses.ts <dir> [<dir> …]")
  process.exit(1)
}

let failed = false
for (const root of roots) {
  const files = filesUnder(root)
  const count = countAddresses(root, files)
  if (count.files > 0) {
    console.error(`✗ ${root}: ${describeCount(count)}. Redact the analysis data before building.`)
    failed = true
  } else {
    console.log(`✓ ${root}: ${files.length} files, no addresses`)
  }
}
if (failed) process.exit(1)
