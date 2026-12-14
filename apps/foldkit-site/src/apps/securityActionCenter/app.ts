import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { SecurityActionCenter } from "@planetnik/report-view-foldkit/security/securityActionCenter"
import "@planetnik/report-view-foldkit/styles/securityActionCenter.css"

/** The filter chips need a runtime; the cards and drilldowns render on the server. */
export default astroComponent(SecurityActionCenter)
