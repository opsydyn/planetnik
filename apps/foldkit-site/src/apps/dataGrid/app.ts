import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { DataGrid } from "@planetnik/report-view-foldkit/tables/dataGrid"

/**
 * Astro renders the component on the server whichever directive a page uses:
 * the first page of rows is in the HTML with its controls shut. Give it a
 * client directive to search, sort and page; it fetches the rest of its rows
 * once it hydrates.
 */
export default astroComponent(DataGrid)
