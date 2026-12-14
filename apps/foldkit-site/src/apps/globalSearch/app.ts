import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { GlobalSearch } from "@planetnik/report-view-foldkit/search/globalSearch"

/**
 * The header's search. The server renders the trigger; the island needs
 * `client:load`, because ⌘K / Ctrl+K has to work as soon as the page does.
 */
export default astroComponent(GlobalSearch)
