import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { LineChart } from "@planetnik/report-view-foldkit/charts/lineChart"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the lines, their dots and the data table are in the HTML. Hover only
 * enlarges a dot, and each dot carries a native `<title>`, so a page can use
 * the chart with no client directive and ship no JavaScript for it.
 */
export default astroComponent(LineChart)
