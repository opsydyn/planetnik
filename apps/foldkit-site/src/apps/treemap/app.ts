import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { Treemap } from "@planetnik/report-view-foldkit/charts/treemap"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the tiles, their labels and the data table are in the HTML. Hover only
 * brightens a tile, and each tile carries a native `<title>`, so a page can use
 * the chart with no client directive and ship no JavaScript for it.
 */
export default astroComponent(Treemap)
