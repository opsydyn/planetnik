import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import { ALL_PERIODS_KEY, type TemporalSection } from "../temporal/temporalData.js"
import {
  LOAD_FAILED,
  LoadTemporalRows,
  Message,
  type Props,
  SettleQuery,
  TemporalExplorer,
} from "../temporal/temporalExplorer.js"
import { serverRender } from "./serverRender.js"

const sections: ReadonlyArray<TemporalSection> = [
  {
    periodKey: "30_days",
    periodLabel: "Past 30 Days",
    periodDays: 30,
    rows: [
      {
        periodKey: "30_days",
        periodLabel: "Past 30 Days",
        periodDays: 30,
        file1: "apps/site/a.ts",
        file2: "apps/site/b.ts",
        sameCommits: 2,
        commitsFile1: 2,
        commitsFile2: 4,
        latestCommit: "2026-12-10",
      },
      {
        periodKey: "30_days",
        periodLabel: "Past 30 Days",
        periodDays: 30,
        file1: "packages/x/one.ts",
        file2: "packages/x/two.ts",
        sameCommits: 1,
        commitsFile1: 3,
        commitsFile2: 3,
        latestCommit: "2026-12-01",
      },
    ],
  },
]

const props: Props = {
  dataUrl: "/files/temporal.json",
  periods: [{ periodKey: "30_days", periodLabel: "Past 30 Days", periodDays: 30, count: 2 }],
}

const story = <A>(run: (s: Story.Steps<typeof TemporalExplorer>) => A): A =>
  Effect.runSync(Effect.scoped(Effect.map(Story.make(TemporalExplorer, props), run)))

const loaded = (s: Story.Steps<typeof TemporalExplorer>) =>
  s.resolve(LoadTemporalRows, Message.LoadedRows({ sections }))

describe("temporal explorer, state", () => {
  test("fetches the rows when it starts, showing every period", () => {
    const model = story((s) => loaded(s.expectExact(LoadTemporalRows.make({ url: "/files/temporal.json" }))).model)
    expect(model.selectedPeriod).toBe(ALL_PERIODS_KEY)
    expect(model.view?.rows).toHaveLength(2)
  })

  test("offers to try again when the rows cannot be loaded", () => {
    const failed = story((s) => {
      const after = s.resolve(LoadTemporalRows, Message.FailedToLoad({ message: LOAD_FAILED }))
      expect(after.model.loadError).toBe(LOAD_FAILED)
      const retried = after
        .send(Message.RetriedLoad())
        .expectExact(LoadTemporalRows.make({ url: "/files/temporal.json" }))
      expect(retried.model.loadError).toBeNull()
      return loaded(retried)
    })
    expect(failed.model.view?.rows).toHaveLength(2)
  })

  test("a period tab narrows the view", () => {
    const model = story((s) => loaded(s).send(Message.SelectedPeriod({ periodKey: "30_days" })).model)
    expect(model.view?.periodLabel).toBe("Past 30 Days")
  })

  test("searches once typing pauses, and only for the latest text", () => {
    const model = story((s) => {
      const typed = loaded(s)
        .send(Message.TypedQuery({ value: "pack" }))
        .keepPending(SettleQuery)
        .send(Message.TypedQuery({ value: "packages" }))
      expect(typed.model.view?.rows).toHaveLength(2)
      return typed
        .resolve(SettleQuery.make({ value: "pack" }), Message.SettledQuery({ value: "pack" }))
        .resolve(SettleQuery.make({ value: "packages" }), Message.SettledQuery({ value: "packages" }))
    }).model
    expect(model.appliedQuery).toBe("packages")
    expect(model.view?.rows).toHaveLength(1)
  })
})

describe("temporal explorer, server-rendered", () => {
  test("shows the period tabs with their counts while the rows load", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(TemporalExplorer, props))
    expect(html).toContain('role="tablist"')
    expect(html).toMatch(/<span>All Periods<\/span><strong>2<\/strong>/)
    expect(html).toMatch(/<span>Past 30 Days<\/span><strong>2<\/strong>/)
    expect(html).toContain("Loading file pairs…")
    expect(html).toContain('placeholder="Filter by file path, period, date, or count"')
  })
})
