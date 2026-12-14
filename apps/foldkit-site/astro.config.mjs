// @ts-check
import react from "@astrojs/react"
import effectUi from "@opsydyn/astro-effect-ui"
import { defineConfig, envField, fontProviders } from "astro/config"
import icon from "astro-icon"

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
  // The fonts, CSP and incremental build settings are apps/site's, which the
  // ported Dashboard layout depends on.
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Atkinson Hyperlegible Mono",
      cssVariable: "--font-body",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["monospace"],
    },
    {
      provider: fontProviders.google(),
      name: "Space Grotesk",
      cssVariable: "--font-heading",
      weights: [500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["sans-serif"],
    },
  ],
  security: { csp: false },
  experimental: { incrementalBuild: true },
  build: { concurrency: 1 },
  integrations: [effectUi(), react(), icon()],
})
