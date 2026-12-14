import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { LandscapeTopologyExplorer } from "@planetnik/report-view-foldkit/topology/landscapeTopologyExplorer"

/** Switching period and the graph's hover and drag need a runtime, so the page loads it with `client:load`. */
export default astroComponent(LandscapeTopologyExplorer)
