import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { ForceGraph } from "@planetnik/report-view-foldkit/graphs/forceGraph"

/** Hover, drag and zoom need a runtime, so pages load it with `client:load`. */
export default astroComponent(ForceGraph)
