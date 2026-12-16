import manifest from "../../data/dataset-catalog.json"
import { resolveDatasetsRoot } from "../../loaders/planetnik-loader.js"
import { buildDatasetCatalog, type DatasetCatalogBuildResult, parseDatasetCatalogSeeds } from "./datasetCatalog.js"

export function loadDatasetCatalog(options: { datasetsRoot?: string } = {}): DatasetCatalogBuildResult {
  return buildDatasetCatalog({
    datasetsRoot: options.datasetsRoot ?? resolveDatasetsRoot(),
    curation: parseDatasetCatalogSeeds(manifest),
  })
}

const readyCounts = new Map<string, number>()

/**
 * How many datasets a reader can open. The navigation lists Explore only when
 * there is one, and asks on every page, so the count is kept per root for the
 * life of the build.
 */
export function countReadyDatasets(options: { datasetsRoot?: string } = {}): number {
  const datasetsRoot = options.datasetsRoot ?? resolveDatasetsRoot()
  const known = readyCounts.get(datasetsRoot)
  if (known !== undefined) return known
  const count = loadDatasetCatalog({ datasetsRoot }).catalog.datasets.filter(
    (dataset) => dataset.availability === "ready",
  ).length
  readyCounts.set(datasetsRoot, count)
  return count
}
