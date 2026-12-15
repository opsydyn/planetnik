import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { Breakdown } from "@planetnik/report-view-foldkit/charts/breakdown"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the segments or bars, their key and the data table are in the HTML, and the
 * tooltips are CSS, so a page uses the chart with no client directive and
 * ships no JavaScript for it.
 */
export default astroComponent(Breakdown)
