import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { Distribution } from "@planetnik/report-view-foldkit/charts/distribution"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the bars, details and data table are in the HTML, and each bar names itself
 * with a native `<title>`, so a page can use the chart with no client
 * directive and ship no JavaScript for it.
 */
export default astroComponent(Distribution)
