import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { BigBallOfMud } from "@planetnik/report-view-foldkit/coupling/bigBallOfMud"

/**
 * Selecting a component, the pulse toggle, the reduced-motion check and the
 * `?alert-test` address all need a runtime, so pages load it with
 * `client:load`, as the React chart was.
 */
export default astroComponent(BigBallOfMud)
