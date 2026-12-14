/**
 * The play/pause button over the coming-soon page's background video.
 *
 * Replaces the React `PublicVideoToggle`. The page's own script owns the media:
 * it starts and stops the video and audio, and announces each change as a
 * `planetnik:video-paused-change` event. The button shares that state through
 * the same localStorage key and the same event, so pressing it, or pressing the
 * page's keyboard shortcut, keeps the two in step.
 */

import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"

/** The key the page script reads; it stores "true" or "false". */
export const PUBLIC_VIDEO_PAUSED_KEY = "planetnik.publicVideoPaused"
const CHANGE_EVENT = "planetnik:video-paused-change"
const PLAYER_ID = "public-video-player"
const AUDIO_ID = "public-audio-player"

export const Message = UiSchema.TaggedEnum({
  LoadedPreference: { paused: Schema.Boolean },
  Toggled: {},
  ChangedElsewhere: { paused: Schema.Boolean },
  AppliedPaused: {},
})
export type Message = typeof Message.Type

export const Model = Schema.Struct({ paused: Schema.Boolean })
export type Model = typeof Model.Type

/** The saved preference, paused unless the reader chose otherwise. */
export const ReadPreference = Command.make("ReadPreference", {}, () =>
  Effect.sync(() => {
    let stored: string | null = null
    try {
      stored = globalThis.localStorage?.getItem(PUBLIC_VIDEO_PAUSED_KEY) ?? null
    } catch {
      // Storage can be unavailable (private mode, blocked cookies); stay paused.
    }
    return Message.LoadedPreference({ paused: stored !== "false" })
  }),
)

// The browser lets a page start audible media only after the reader has
// interacted with it, so audio waits for that; the video is muted and may play.
const canAutoplayAudibleMedia = () => {
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean; hasBeenActive: boolean } })
    .userActivation
  return Boolean(activation?.isActive || activation?.hasBeenActive)
}

/** Plays or pauses the media, saves the choice and tells the page script. */
export const ApplyPaused = Command.make("ApplyPaused", { args: { paused: Schema.Boolean } }, ({ paused }) =>
  Effect.sync(() => {
    const video = document.getElementById(PLAYER_ID)
    const audio = document.getElementById(AUDIO_ID)
    if (video instanceof HTMLVideoElement) {
      if (paused) {
        video.pause()
        if (audio instanceof HTMLAudioElement) audio.pause()
      } else {
        void video.play().catch(() => {})
        if (audio instanceof HTMLAudioElement && canAutoplayAudibleMedia()) void audio.play().catch(() => {})
      }
    }
    try {
      localStorage.setItem(PUBLIC_VIDEO_PAUSED_KEY, String(paused))
    } catch {
      // Not saved; the button still works for this visit.
    }
    document.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { paused } }))
    return Message.AppliedPaused()
  }),
)

// Phosphor's Play and Pause at bold weight, as the React button drew them.
const PLAY =
  "M234.49,111.07,90.41,22.94A20,20,0,0,0,60,39.87V216.13a20,20,0,0,0,30.41,16.93l144.08-88.13a19.82,19.82,0,0,0,0-33.86ZM84,208.85V47.15L216.16,128Z"
const PAUSE =
  "M200,28H160a20,20,0,0,0-20,20V208a20,20,0,0,0,20,20h40a20,20,0,0,0,20-20V48A20,20,0,0,0,200,28Zm-4,176H164V52h32ZM96,28H56A20,20,0,0,0,36,48V208a20,20,0,0,0,20,20H96a20,20,0,0,0,20-20V48A20,20,0,0,0,96,28ZM92,204H60V52H92Z"

export const VideoToggle = Html.component({
  name: "VideoToggle",
  model: Model,
  message: Message,
}).make({
  init: ($) => $.set({ paused: true }).run(ReadPreference.make()),
  update: ($, message) =>
    Message.match(message, {
      LoadedPreference: ({ paused }) => $.set({ paused }).run(ApplyPaused.make({ paused })),
      Toggled: () => {
        const paused = !$.model.paused
        return $.set({ paused }).run(ApplyPaused.make({ paused }))
      },
      // The page already acted on its own change; following it is enough.
      // Announcing it again would only bounce the event back.
      ChangedElsewhere: ({ paused }) => ({ paused }),
      AppliedPaused: () => $.model,
    }),
  subscriptions: () => [
    HtmlSubscription.onCustomEvent(CHANGE_EVENT, ({ detail }) => {
      const paused = (detail as { paused?: unknown } | null)?.paused
      return typeof paused === "boolean" ? Message.ChangedElsewhere({ paused }) : undefined
    }),
  ],
  view: (h, { paused }) =>
    h.button
      .class("coming-soon-video-toggle")
      .attrs({
        type: "button",
        "aria-pressed": `${paused}`,
        "aria-label": paused ? "Play background media" : "Pause background media",
      })
      .on("click", Message.Toggled())
      .children(
        h
          .el("svg")
          .attrs({
            xmlns: "http://www.w3.org/2000/svg",
            width: "15",
            height: "15",
            fill: "currentColor",
            viewBox: "0 0 256 256",
            "aria-hidden": "true",
          })
          .children(h.el("path").attr("d", paused ? PLAY : PAUSE)),
        h.span.children(paused ? "Play" : "Pause"),
      ),
})
