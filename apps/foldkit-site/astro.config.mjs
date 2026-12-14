// @ts-check
import react from "@astrojs/react"
import effectUi from "@opsydyn/astro-effect-ui"
import { defineConfig, envField } from "astro/config"

// Strangler target for apps/site. React stays registered so unported islands
// can be retained rather than blocking a page: astro-effect-ui claims a
// component only when it is an Effect UI component (`Component.isComponent`),
// and it is listed first, so the two renderers coexist.
export default defineConfig({
  base: "/planetnik",
  env: {
    schema: {
      PLANETNIK_DATA_DIR: envField.string({ context: "server", access: "secret", optional: true }),
      PLANETNIK_LANDSCAPE_DATA_DIR: envField.string({ context: "server", access: "secret", optional: true }),
      PLANETNIK_DATASETS_ROOT: envField.string({ context: "server", access: "secret", optional: true }),
      PLANETNIK_DATASET: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
  build: { concurrency: 1 },
  integrations: [effectUi(), react()],
})
