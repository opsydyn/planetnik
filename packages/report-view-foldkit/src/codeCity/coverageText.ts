/**
 * The Code City data a report lacks, named as a reader would: "test files or
 * impact scores", not "files_test.json, impact.json".
 */

const NAMES: Readonly<Record<string, string>> = {
  "files_test.json": "test files",
  "units.json": "units",
  "component_dependencies.json": "component dependencies",
  "hotspots.json": "hotspots",
  "impact.json": "impact scores",
}

export const missingDataText = (shards: ReadonlyArray<string>): string => {
  const names = shards.map((shard) => NAMES[shard] ?? shard)
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`
}
