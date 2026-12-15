// @ts-check
import effectUi from "@opsydyn/astro-effect-ui"
import { defineConfig, envField, fontProviders } from "astro/config"
import icon from "astro-icon"

// The Effect UI port of apps/site. It renders no React: every island is an
// Effect UI component, and the server-rendered icons are inline SVG.
export default defineConfig({
  // Served at the root of planetnik.opsydyn.xyz. Set PLANETNIK_BASE to host it
  // under a path instead.
  base: process.env.PLANETNIK_BASE || "/",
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
    // The UI and prose: a proportional sans from the same family as the mono,
    // which is kept for paths, hashes and code.
    {
      provider: fontProviders.google(),
      name: "Atkinson Hyperlegible Next",
      cssVariable: "--font-text",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["sans-serif"],
    },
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
  integrations: [effectUi(), icon()],
})
