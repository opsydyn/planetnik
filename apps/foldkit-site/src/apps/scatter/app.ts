import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { Scatter } from "@planetnik/report-view-foldkit/charts/scatter"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the points, axes and threshold guides are in the HTML, and each point names
 * itself with a native `<title>`, so a page can use the chart with no client
 * directive and ship no JavaScript for it.
 */
export default astroComponent(Scatter)
