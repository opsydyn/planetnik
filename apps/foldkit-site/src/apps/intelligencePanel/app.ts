import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import { IntelligencePanel } from "@planetnik/report-view-foldkit/intelligence/intelligencePanel"

/**
 * The intelligence panel. The server renders its button and closed panel; the
 * island needs `client:load`, because ⌘I / Ctrl+I has to work as soon as the
 * page does.
 */
export default astroComponent(IntelligencePanel)
