/**
 * Chart colour tokens.
 *
 * Every colour is a CSS custom property set in dashboard-shell.css, once per
 * theme, so a chart follows the theme switcher without knowing about it. Each
 * family has one job:
 *
 * - **Series** (`--chart-palette-1` to `8`): which thing a mark is. Eight
 *   colours, used in this order and never wrapped. A ninth thing is "Other".
 * - **Ordered scale** (`--chart-scale-1` to `5`): where a mark sits on a scale
 *   whose order matters, such as risk, severity, complexity or age. One warm
 *   hue, light to dark (dark to light in the dark theme), so the order shows in
 *   the colour.
 * - **Sequential** (`--chart-seq-1` to `5`): how much, such as commits in a
 *   day. One blue, from little to much.
 * - **Status** (`--chart-green`, `yellow`, `orange`, `red`): a state such as
 *   passed or failed. Status colours always sit beside a label.
 *
 * The series and scale steps pass the dataviz skill's palette checks
 * (scripts/validate_palette.js) on both themes' card colours, #FCFBF7 and
 * #0E1525. Re-run them for any change.
 */

export const chartColors = {
  accent: "var(--chart-accent)",
  accentLight: "var(--chart-accent-light)",
  textMuted: "var(--chart-text-muted)",
  border: "var(--chart-border)",
  card: "var(--chart-card)",
  bg: "var(--chart-bg)",
  barBg: "var(--chart-bar-bg)",
  text: "var(--chart-text)",
  green: "var(--chart-green)",
  yellow: "var(--chart-yellow)",
  orange: "var(--chart-orange)",
  red: "var(--chart-red)",
  /** Everything past the eighth series, folded together. */
  other: "var(--chart-other)",
} as const

/** Series palette, in order, for multi-category charts. The order is part of what passes the checks. */
export const chartPalette: ReadonlyArray<string> = Array.from(
  { length: 8 },
  (_, index) => `var(--chart-palette-${index + 1})`,
)

/** The colour for the series at an index. Past the eighth there are no more colours: it is "Other". */
export const seriesColor = (index: number): string => chartPalette[index] ?? chartColors.other

type Part = Readonly<{ label: string; value: number }>

/**
 * At most eight parts: the seven largest, and the rest summed as "Other".
 * Eight or fewer are left as they are, in their order.
 */
export const foldToOther = <A extends Part>(parts: ReadonlyArray<A>, limit = chartPalette.length): Array<A | Part> => {
  if (parts.length <= limit) return [...parts]
  const ranked = [...parts].sort((a, b) => b.value - a.value)
  const rest = ranked.slice(limit - 1).reduce((sum, part) => sum + part.value, 0)
  return [...ranked.slice(0, limit - 1), { label: "Other", value: rest }]
}

const SCALE_STEPS = 5

/**
 * The colours for an ordered scale of `steps` categories, lowest first. A
 * scale of fewer than five spreads across the ramp and keeps both ends, so its
 * highest category is always the ramp's strongest colour.
 */
export const orderedScale = (steps: number): Array<string> =>
  Array.from({ length: steps }, (_, index) => {
    const step = steps <= 1 ? SCALE_STEPS : Math.round(1 + (index * (SCALE_STEPS - 1)) / (steps - 1))
    return `var(--chart-scale-${step})`
  })

/** Hotspot and alert severity, lowest first. */
export const SEVERITY_SCALE = ["Low", "Medium", "High", "Critical"] as const

/**
 * The colour of a category on its ordered scale, given the whole scale lowest
 * first. It depends only on the category's place in the scale, so a chart that
 * leaves out the empty categories does not repaint the rest. A label not on
 * the scale is "Other".
 */
export const colorOnScale = (scale: ReadonlyArray<string>, label: string): string => {
  const index = scale.indexOf(label)
  return index < 0 ? chartColors.other : orderedScale(scale.length)[index]!
}

const SEQUENTIAL_STEPS = 5

/** The sequential ramp's steps, least first. */
export const sequentialScale: ReadonlyArray<string> = Array.from(
  { length: SEQUENTIAL_STEPS },
  (_, index) => `var(--chart-seq-${index + 1})`,
)
