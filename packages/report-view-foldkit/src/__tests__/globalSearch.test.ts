import { describe, expect, test } from "bun:test"
import type { SearchDocument } from "@planetnik/report-data/lib/search/types"
import { Effect, Option } from "effect"
import { HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import {
  DetectShortcut,
  FollowResult,
  GlobalSearch,
  groupResults,
  highlightSegments,
  LoadIndex,
  Message,
  PrefetchIndex,
  resultsFor,
} from "../search/globalSearch.js"
import { serverRender } from "./serverRender.js"

const doc = (id: string, kind: SearchDocument["kind"], title: string, subtitle?: string): SearchDocument => ({
  id,
  kind,
  title,
  ...(subtitle === undefined ? {} : { subtitle }),
  keywords: [],
  route: `/${id}`,
  section: "Reports",
  rank: 0,
})

const documents: ReadonlyArray<SearchDocument> = [
  doc("overview", "page", "Overview"),
  doc("complexity", "page", "Conditional Complexity"),
  doc("parse", "unit", "parseConfig", "src/config/parse.ts"),
  doc("render", "unit", "renderReport", "src/report/render.ts"),
  doc("alice", "contributor", "Alice Example"),
  ...Array.from({ length: 20 }, (_, index) => doc(`file-${index}`, "file", `module${index}.ts`)),
]

describe("search results", () => {
  test("show the first twelve documents when nothing is typed", () => {
    const results = resultsFor(documents, "")

    expect(results).toHaveLength(12)
    expect(results[0]?.item.id).toBe("overview")
    expect(results.every((result) => result.matches.length === 0)).toBe(true)
  })

  test("match on titles and subtitles, keeping where each matched", () => {
    const results = resultsFor(documents, "parse")

    expect(results[0]?.item.id).toBe("parse")
    expect(results[0]?.matches.some((match) => match.key === "title")).toBe(true)
  })

  test("stop at twenty-four", () => {
    expect(resultsFor(documents, "module").length).toBeLessThanOrEqual(24)
  })

  test("group by kind in the order results arrive, keeping each result's position", () => {
    const groups = groupResults(resultsFor(documents, "").slice(0, 5))

    expect(groups.map((group) => group.label)).toEqual(["Pages", "Units", "People"])
    expect(groups[1]?.items.map((item) => item.index)).toEqual([2, 3])
  })
})

describe("highlightSegments", () => {
  test("marks each matched range and keeps the text between", () => {
    expect(highlightSegments("parseConfig", [[0, 4]])).toEqual([
      { text: "parse", marked: true },
      { text: "Config", marked: false },
    ])
  })

  test("leaves text with no matches whole", () => {
    expect(highlightSegments("Overview", [])).toEqual([{ text: "Overview", marked: false }])
  })
})

const story = <A>(run: (s: Story.Steps<typeof GlobalSearch>) => A): A =>
  Effect.runSync(
    Effect.scoped(
      Effect.map(Story.make(GlobalSearch, { projectName: "planetnik" }), (s) =>
        run(
          // `init` reads the platform's shortcut and starts the prefetch timer.
          s
            .expectHas(DetectShortcut)
            .resolve(DetectShortcut, Message.DetectedShortcut({ label: "⌘K" }))
            .expectHas(PrefetchIndex)
            .resolve(PrefetchIndex, Message.RequestedIndex()),
        ),
      ),
    ),
  )

const loaded = (s: Story.Steps<typeof GlobalSearch>) =>
  s.expectHas(LoadIndex).resolve(LoadIndex, Message.LoadedIndex({ documents }))

describe("global search", () => {
  test("labels the shortcut for the platform and prefetches the index after a pause", () => {
    const model = story((s) => {
      expect(s.model.shortcutLabel).toBe("⌘K")
      expect(s.model.index).toBe("loading")
      return loaded(s).model
    })

    expect(model.index).toBe("ready")
    expect(model.open).toBe(false)
  })

  test("opens on the shortcut, focuses the field and shows the first documents", () => {
    const model = story(
      (s) =>
        loaded(s).send(Message.Opened()).expectHas(HtmlCommand.Focus).resolve(HtmlCommand.Focus, { found: true }).model,
    )

    expect(model.open).toBe(true)
    expect(model.results).toHaveLength(12)
  })

  test("asks for the index once, however many times it is wanted", () => {
    const inFlight = story((s) => {
      // The prefetch's fetch is in flight; hovering the trigger does not start another.
      s.keepPending(LoadIndex).send(Message.RequestedIndex())
      const count = s.pending.length
      loaded(s)
      return count
    })

    expect(inFlight).toBe(1)
  })

  test("asks again after a failed load", () => {
    const model = story((s) => {
      s.expectHas(LoadIndex).resolve(LoadIndex, Message.FailedToLoadIndex({ message: "offline" }))
      expect(s.model.error).toEqual(Option.some("offline"))
      return loaded(s.send(Message.RequestedIndex())).model
    })

    expect(model.index).toBe("ready")
    expect(Option.isNone(model.error)).toBe(true)
  })

  test("typing narrows the results and returns to the first", () => {
    const model = story(
      (s) =>
        loaded(s)
          .send(Message.Opened())
          .resolve(HtmlCommand.Focus, { found: true })
          .send(Message.MovedDown())
          .resolve(HtmlCommand.ScrollIntoView, { found: true })
          .send(Message.TypedQuery({ value: "render" })).model,
    )

    expect(model.query).toBe("render")
    expect(model.activeIndex).toBe(0)
    expect(model.results[0]?.item.id).toBe("render")
  })

  test("arrow keys move the selection within the results", () => {
    const indexes = story((s) => {
      loaded(s).send(Message.Opened()).resolve(HtmlCommand.Focus, { found: true })
      const seen = [s.send(Message.MovedUp()).resolve(HtmlCommand.ScrollIntoView, { found: true }).model.activeIndex]
      for (let step = 0; step < 15; step++) {
        s.send(Message.MovedDown()).resolve(HtmlCommand.ScrollIntoView, { found: true })
      }
      seen.push(s.model.activeIndex)
      return seen
    })

    expect(indexes).toEqual([0, 11])
  })

  test("Enter follows the selected result's link, which closes the search", () => {
    const model = story(
      (s) =>
        loaded(s)
          .send(Message.Opened())
          .resolve(HtmlCommand.Focus, { found: true })
          .send(Message.PressedEnter())
          .expectExact(FollowResult.make({ id: "global-search-result-0" }))
          .resolve(FollowResult, Message.ChoseResult()).model,
    )

    expect(model.open).toBe(false)
    expect(model.query).toBe("")
  })
})

describe("global search, server-rendered", () => {
  test("ships the trigger, closed, and no dialog", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(GlobalSearch, { projectName: "planetnik" }))

    expect(html).toContain('class="global-search-trigger"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain("Ctrl K")
    expect(html).not.toContain("global-search-dialog")
  })
})
