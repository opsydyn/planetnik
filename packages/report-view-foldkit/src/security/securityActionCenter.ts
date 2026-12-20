/**
 * The landscape security page's action center: filter chips over the most
 * actionable vulnerabilities, a card for each, and advisory drilldowns of the
 * repositories each one affects. The Effect UI port of the React
 * `SecurityActionCenter`, with the same classes and styles.
 */
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const Filter = Schema.Literals(["all", "kev", "critical", "patch", "exploit"])
type Filter = typeof Filter.Type

const FILTER_LABELS: Record<Filter, string> = {
  all: "All",
  kev: "KEV",
  critical: "Critical",
  patch: "Patch ready",
  exploit: "Exploit likely",
}
const FILTERS = Object.keys(FILTER_LABELS) as ReadonlyArray<Filter>

export const ActionItem = Schema.Struct({
  id: Schema.String,
  advisory: Schema.String,
  advisoryHref: Schema.String,
  repo: Schema.String,
  repoHref: Schema.optional(Schema.String),
  manifestPath: Schema.optional(Schema.String),
  severity: Schema.String,
  package: Schema.String,
  ecosystem: Schema.String,
  ageDays: Schema.Number,
  sharedRepoCount: Schema.Number,
  action: Schema.String,
  patchedVersion: Schema.optional(Schema.String),
  summary: Schema.String,
  knownExploited: Schema.optional(Schema.Boolean),
  epssPercentile: Schema.optional(Schema.NullOr(Schema.Number)),
  epssPercentileLabel: Schema.optional(Schema.String),
  hasPatch: Schema.optional(Schema.Boolean),
  isExploitLikely: Schema.optional(Schema.Boolean),
})
export type ActionItem = typeof ActionItem.Type

const AffectedRepo = Schema.Struct({
  id: Schema.String,
  repo: Schema.String,
  repoHref: Schema.optional(Schema.String),
  manifestPath: Schema.optional(Schema.String),
  package: Schema.String,
  ecosystem: Schema.String,
  ageDays: Schema.Number,
  action: Schema.String,
  patchedVersion: Schema.optional(Schema.String),
})

export const AdvisoryGroup = Schema.Struct({
  id: Schema.String,
  advisory: Schema.String,
  advisoryHref: Schema.String,
  severity: Schema.String,
  summary: Schema.String,
  packageCount: Schema.Number,
  repoCount: Schema.Number,
  openCount: Schema.Number,
  patchAvailableCount: Schema.Number,
  knownExploited: Schema.optional(Schema.Boolean),
  epssPercentile: Schema.optional(Schema.NullOr(Schema.Number)),
  epssPercentileLabel: Schema.optional(Schema.String),
  isExploitLikely: Schema.optional(Schema.Boolean),
  affectedRepos: Schema.Array(AffectedRepo),
})
export type AdvisoryGroup = typeof AdvisoryGroup.Type

export const Props = Schema.Struct({
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  items: Schema.Array(ActionItem),
  advisoryGroups: Schema.Array(AdvisoryGroup),
})
export type Props = typeof Props.Type

export const Message = UiSchema.TaggedEnum({
  SelectedFilter: { filter: Filter },
})
export type Message = typeof Message.Type

export const Model = Filter
export type Model = typeof Model.Type

export const update = (_filter: Model, message: Message): Model =>
  Message.match(message, { SelectedFilter: ({ filter }) => filter })

const normalizeSeverity = (value: string | undefined): string => String(value ?? "low").toLowerCase()

type Filterable = Readonly<{
  severity: string
  knownExploited?: boolean | undefined
  hasPatch?: boolean | undefined
  isExploitLikely?: boolean | undefined
}>

/** Whether an item or advisory group shows under a filter. */
export const matchesFilter = (filter: Filter, item: Filterable): boolean => {
  switch (filter) {
    case "kev":
      return item.knownExploited === true
    case "critical":
      return normalizeSeverity(item.severity) === "critical"
    case "patch":
      return item.hasPatch === true
    case "exploit":
      return item.isExploitLikely === true || item.knownExploited === true
    default:
      return true
  }
}

const severityClass = (severity: string): string => {
  const normalized = normalizeSeverity(severity)
  const tier = normalized === "critical" || normalized === "high" || normalized === "medium" ? normalized : "low"
  return `security-badge security-badge--${tier}`
}

/** Cards shown before Show more. */
const CARDS_SHOWN = 6
const GROUPS_SHOWN = 5

const hasValue = (value: string | undefined): value is string => value !== undefined && value !== "" && value !== "—"

export const SecurityActionCenter = Html.component({
  name: "SecurityActionCenter",
  props: Props,
  model: Model,
  message: Message,
}).make({
  init: () => "all" as const,
  update: ($, message) => update($.model, message),
  view: (h, activeFilter) => {
    const { items, advisoryGroups } = h.props
    const title = h.props.title ?? "Action center"
    const description =
      h.props.description ??
      "Use the filters to isolate the issues that are most likely to bite first, then expand grouped advisories to see the affected repositories."
    const filteredItems = items.filter((item) => matchesFilter(activeFilter, item))
    const filteredGroups = advisoryGroups.filter((group) => matchesFilter(activeFilter, group))

    const badge = (modifier: string, text: string) =>
      h.span.class(`security-badge security-badge--${modifier}`).children(text)
    const repoLink = (repo: string, href: string | undefined, className?: string) =>
      href === undefined
        ? h.span.attr("class", className).children(repo)
        : h.a.attr("class", className).attr("href", href).children(repo)
    const intro = (heading: string, text: string) =>
      h.div.class("security-action-center__intro").children(h.h3.children(heading), h.p.children(text))
    const metric = (label: string, value: string) =>
      h.div
        .class("security-action-card__metric")
        .children(
          h.span.class("security-action-card__metric-label").children(label),
          h.span.class("security-action-card__metric-value").children(value),
        )

    const card = (item: ActionItem) =>
      h.article
        .class(`security-action-card security-action-card--${normalizeSeverity(item.severity)}`)
        .children(
          h.div
            .class("security-action-card__header")
            .children(
              h.div
                .class("security-action-card__title-wrap")
                .children(
                  h.p
                    .class("security-action-card__title")
                    .children(h.a.attr("href", item.advisoryHref).children(item.advisory)),
                  h.div
                    .class("security-action-card__repo")
                    .children(
                      repoLink(item.repo, item.repoHref),
                      hasValue(item.manifestPath)
                        ? h.span.class("security-action-card__path").children(item.manifestPath)
                        : null,
                    ),
                ),
              h.div
                .class("security-badge-row")
                .children(
                  h.span.class(severityClass(item.severity)).children(item.severity),
                  item.knownExploited === true ? badge("kev", "KEV") : null,
                  item.isExploitLikely === true ? badge("exploit", "Exploit likely") : null,
                  item.hasPatch === true ? badge("patch", "Patch ready") : null,
                  hasValue(item.epssPercentileLabel) ? badge("epss", `EPSS ${item.epssPercentileLabel}`) : null,
                ),
            ),
          h.p.class("security-action-card__summary").children(item.summary),
          h.div
            .class("security-action-card__metrics")
            .children(
              metric("Package", item.package),
              metric("Ecosystem", item.ecosystem),
              metric("Open", `${item.ageDays} days`),
              metric("Repos affected", String(item.sharedRepoCount)),
              metric("Patch", hasValue(item.patchedVersion) ? item.patchedVersion : "Review"),
            ),
          h.div
            .class("security-action-card__footer")
            .children(h.span.class("security-action-card__action").children(item.action)),
        )

    const drilldown = (group: AdvisoryGroup) =>
      h.details
        .class("security-advisory-group")
        .children(
          h.summary.children(
            h.div
              .class("security-advisory-group__summary-head")
              .children(
                h.div.children(
                  h.p
                    .class("security-advisory-group__title")
                    .children(h.a.attr("href", group.advisoryHref).children(group.advisory)),
                  h.p.class("security-advisory-group__summary").children(group.summary),
                  h.div
                    .class("security-advisory-group__counts")
                    .children(
                      h.span.class(severityClass(group.severity)).children(group.severity),
                      group.knownExploited === true ? badge("kev", "KEV") : null,
                      group.isExploitLikely === true ? badge("exploit", "Exploit likely") : null,
                      group.patchAvailableCount > 0 ? badge("patch", `${group.patchAvailableCount} patch-ready`) : null,
                      hasValue(group.epssPercentileLabel) ? badge("epss", `EPSS ${group.epssPercentileLabel}`) : null,
                      badge("metric", `${group.repoCount} ${group.repoCount === 1 ? "repo" : "repos"}`),
                      badge("metric", `${group.packageCount} ${group.packageCount === 1 ? "package" : "packages"}`),
                    ),
                ),
              ),
          ),
          h.div
            .class("security-advisory-group__content")
            .children(
              ...group.affectedRepos.map((repo) =>
                h.div
                  .class("security-advisory-group__repo-row")
                  .children(
                    h.div.children(
                      repoLink(repo.repo, repo.repoHref, "security-advisory-group__repo-link"),
                      hasValue(repo.manifestPath)
                        ? h.div.class("security-advisory-group__repo-path").children(repo.manifestPath)
                        : null,
                    ),
                    h.div
                      .class("security-advisory-group__summary")
                      .children(`${repo.package} · ${repo.ecosystem} · open ${repo.ageDays}d`),
                    h.div
                      .class("security-advisory-group__repo-meta")
                      .children(
                        hasValue(repo.patchedVersion) ? badge("patch", repo.patchedVersion) : null,
                        h.span.class("security-advisory-group__repo-action").children(repo.action),
                      ),
                  ),
              ),
            ),
        )

    return h.section.class("security-action-center").children(
      intro(title, description),
      h.div
        .class("security-action-center__chips")
        .attrs({ role: "toolbar", "aria-label": "Security filters" })
        .children(
          ...FILTERS.map((filter) =>
            h.button
              .class("security-action-center__chip")
              .attrs({ type: "button", "aria-pressed": activeFilter === filter ? "true" : "false" })
              .on("click", Message.SelectedFilter({ filter }))
              .children(
                h.span.children(FILTER_LABELS[filter]),
                h.span
                  .class("security-action-center__chip-count")
                  .children(String(items.filter((item) => matchesFilter(filter, item)).length)),
              ),
          ),
        ),
      filteredItems.length > 0
        ? h.div.class("security-action-center__cards").children(
            ...filteredItems.slice(0, CARDS_SHOWN).map(card),
            // The rest wait behind a toggle, so a long list stays a short page; it works before hydration.
            filteredItems.length > CARDS_SHOWN
              ? h.details
                  .class("security-action-center__more")
                  .children(
                    h.summary.children(`Show ${filteredItems.length - CARDS_SHOWN} more`),
                    h.div
                      .class("security-action-center__cards")
                      .children(...filteredItems.slice(CARDS_SHOWN).map(card)),
                  )
              : null,
          )
        : h.div.class("security-action-center__empty").children("No actionable vulnerabilities match this filter."),
      h.div.class("security-action-center__groups").children(
        intro("Advisories by repository", "Open an advisory to see every repository it affects."),
        ...(filteredGroups.length > 0
          ? [
              ...filteredGroups.slice(0, GROUPS_SHOWN).map(drilldown),
              // As with the cards, the rest wait behind a toggle that works before hydration.
              filteredGroups.length > GROUPS_SHOWN
                ? h.details
                    .class("security-action-center__more security-action-center__more--groups")
                    .children(
                      h.summary.children(`Show ${filteredGroups.length - GROUPS_SHOWN} more advisories`),
                      h.div
                        .class("security-action-center__groups")
                        .children(...filteredGroups.slice(GROUPS_SHOWN).map(drilldown)),
                    )
                : null,
            ]
          : [h.div.class("security-action-center__empty").children("No advisories match this filter.")]),
      ),
    )
  },
})
