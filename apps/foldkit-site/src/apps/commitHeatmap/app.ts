import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { CommitHeatmap } from "@planetnik/report-view-foldkit/charts/commitHeatmap"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the day cells, the key and the table of active days are in the HTML.
 * Hover only outlines a day, and each day carries a native `<title>`, so a page can use
 * the chart with no client directive and ship no JavaScript for it.
 */
export default astroComponent(CommitHeatmap)
