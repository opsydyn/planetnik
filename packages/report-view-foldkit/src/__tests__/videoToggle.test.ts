import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"

import { ApplyPaused, Message, ReadPreference, VideoToggle } from "../public/videoToggle.js"
import { serverRender } from "./serverRender.js"

const story = <A>(run: (s: Story.Steps<typeof VideoToggle>) => A): A =>
  Effect.runSync(Effect.scoped(Effect.map(Story.make(VideoToggle, {}), run)))

describe("public video toggle", () => {
  test("starts paused, reads the saved preference, and applies it", () => {
    const model = story((s) => {
      expect(s.model.paused).toBe(true)
      return s
        .expectExact(ReadPreference.make())
        .resolve(ReadPreference, Message.LoadedPreference({ paused: false }))
        .expectExact(ApplyPaused.make({ paused: false }))
        .resolve(ApplyPaused, Message.AppliedPaused()).model
    })

    expect(model.paused).toBe(false)
  })

  test("pressing it flips the media and applies the new state", () => {
    const model = story(
      (s) =>
        s
          .resolve(ReadPreference, Message.LoadedPreference({ paused: true }))
          .resolve(ApplyPaused, Message.AppliedPaused())
          .send(Message.Toggled())
          .expectExact(ApplyPaused.make({ paused: false }))
          .resolve(ApplyPaused, Message.AppliedPaused()).model,
    )

    expect(model.paused).toBe(false)
  })

  test("follows a change the page announced, without announcing it again", () => {
    const model = story((s) => {
      s.resolve(ReadPreference, Message.LoadedPreference({ paused: false })).resolve(
        ApplyPaused,
        Message.AppliedPaused(),
      )
      return s.send(Message.ChangedElsewhere({ paused: true })).expectNone().model
    })

    expect(model.paused).toBe(true)
  })
})

describe("public video toggle, server-rendered", () => {
  test("ships paused, offering to play", async () => {
    const html = await serverRender(HtmlServer.renderToHtml(VideoToggle, {}))

    expect(html).toContain('class="coming-soon-video-toggle"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-label="Play background media"')
    expect(html).toContain(">Play</span>")
  })
})
