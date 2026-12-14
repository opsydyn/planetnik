import { astroComponent } from "@opsydyn/astro-effect-ui/component"
import "@planetnik/report-view-foldkit/styles/codeCity.css"
import { CodeCityView } from "@planetnik/report-view-foldkit/codeCity/codeCityView"

/**
 * The three.js city starts on its canvas in the browser, and the lenses,
 * story and inspector need a runtime, so pages load it with `client:load`.
 * The server renders the controls, brief, inspector and complete table.
 */
export default astroComponent(CodeCityView)
