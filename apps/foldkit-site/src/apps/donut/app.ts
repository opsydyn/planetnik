import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { Donut } from "@planetnik/report-view-foldkit/charts/donut"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the slices, legend and data table are in the HTML, and each slice names
 * itself with a native `<title>`, so a page can use the chart with no client
 * directive and ship no JavaScript for it.
 */
export default astroComponent(Donut)
