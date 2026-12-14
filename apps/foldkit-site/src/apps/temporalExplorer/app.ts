import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { TemporalExplorer } from "@planetnik/report-view-foldkit/temporal/temporalExplorer"

/**
 * The explorer fetches its rows from `dataUrl` once it runs, so pages load it
 * with `client:load`; the server renders its period tabs and search.
 */
export default astroComponent(TemporalExplorer)
