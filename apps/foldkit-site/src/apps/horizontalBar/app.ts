import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { HorizontalBar } from "@planetnik/report-view-foldkit/charts/horizontalBar"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the bars, their values and the data table are in the HTML. Hover only
 * darkens a bar, and each bar carries a native `<title>`, so a page can use
 * the chart with no client directive and ship no JavaScript for it.
 */
export default astroComponent(HorizontalBar)
