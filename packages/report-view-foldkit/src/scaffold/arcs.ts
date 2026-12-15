/**
 * Gaps between the slices of a ring.
 *
 * `arc()` from `@opsydyn/foldkit-viz` cuts a slice's gap at its corners, as an
 * angle measured at the pad radius, `√(inner² + outer²)`. That radius lies
 * outside the ring, so the angle cut at each edge is wider than the pad angle:
 * about 1.7 times as wide at the inner edge of a typical donut. A slice
 * narrower than the cut reverses, and `arc()` then draws its edge the long way
 * round. The slice becomes a near-complete ring and hides the slices beneath it.
 */

/** Head-room kept between a slice's width and the widest cut, so a sliver stays visible. */
const SPARE = 1.25

/**
 * The gap to cut from a slice: the pad `pie()` gave it, or less when the slice
 * is too narrow to lose that much at either edge.
 */
export const slicePad = (
  slice: Readonly<{ startAngle: number; endAngle: number; padAngle: number }>,
  ring: Readonly<{ innerRadius: number; outerRadius: number }>,
): number => {
  const width = Math.abs(slice.endAngle - slice.startAngle)
  const padRadius = Math.hypot(ring.innerRadius, ring.outerRadius)
  // How much wider than the pad angle the cut is at the ring's narrowest edge.
  const widest = Math.max(
    ring.outerRadius > 0 ? padRadius / ring.outerRadius : 1,
    ring.innerRadius > 0 ? padRadius / ring.innerRadius : 1,
  )
  return Math.min(slice.padAngle, width / (widest * SPARE))
}
