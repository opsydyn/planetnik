import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { SecurityBall } from "@planetnik/report-view-foldkit/security/securityBall"

/** Selecting a repository, the pulse toggle and the reduced-motion check need a runtime, so pages load it with `client:load`. */
export default astroComponent(SecurityBall)
