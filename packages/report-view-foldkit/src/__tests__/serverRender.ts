import { Effect } from "effect"

/**
 * The body markup of an `HtmlServer.renderToHtml` render: what astro-effect-ui
 * puts in the page, and all a reader gets for an island with no client
 * directive. Taking the render, rather than a component and props, leaves
 * `renderToHtml` to infer and check the props at the call site, and a render
 * that still needs a service fails to compile here.
 */
export const serverRender = (rendering: Effect.Effect<{ readonly html: string }>): Promise<string> =>
  Effect.runPromise(rendering).then((rendered) => rendered.html)
