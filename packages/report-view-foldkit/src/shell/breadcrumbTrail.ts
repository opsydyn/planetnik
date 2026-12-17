export interface BreadcrumbItem {
  label: string
  href?: string
}

/**
 * The crumbs that lead to a page, then the page itself. A page's title often
 * repeats the name of the crumb before it, "C4-board Hotspots" under
 * "C4-board", so the last crumb drops that name and reads "Hotspots"; a title
 * that is only that name is the page the crumb links to, so that crumb becomes
 * the current one.
 */
export function breadcrumbTrail(parents: ReadonlyArray<BreadcrumbItem>, title: string): BreadcrumbItem[] {
  const parent = parents.at(-1)
  if (parent === undefined) return [{ label: title }]
  if (title === parent.label) return [...parents.slice(0, -1), { label: title }]
  const prefix = `${parent.label} `
  const label = title.startsWith(prefix) ? title.slice(prefix.length) : title
  return [...parents, { label }]
}
