import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import "@opsydyn/foldkit-zloz/effect-ui.css"
import "@planetnik/report-view-foldkit/styles/topology.css"
import { TopologyGraph } from "@planetnik/report-view-foldkit/topology/topologyGraph"

/**
 * The structured view's layout runs in the browser (ZLOZ's ELK and force
 * adapters), and selecting a contributor needs a runtime, so pages load it
 * with `client:load`. The server renders the summary, the profile and the
 * table, with the cards on a starting grid until the layout arrives.
 */
export default astroComponent(TopologyGraph)
