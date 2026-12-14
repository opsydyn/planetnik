import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { DependencyMatrix } from "@planetnik/report-view-foldkit/charts/dependencyMatrix"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the cells, their labels and the table of links are in the HTML. Hover
 * only outlines a cell, and each linked cell carries a native `<title>`, so a page can use
 * the chart with no client directive and ship no JavaScript for it.
 */
export default astroComponent(DependencyMatrix)
