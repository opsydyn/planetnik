import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import { SystemIcon } from "@planetnik/report-ui/icons/SystemIcon.react"
import {
  SYSTEM_ICON_MARKUP,
  type SystemIconName,
  systemIconSvg,
} from "@planetnik/report-view-foldkit/shell/systemIconMarkup"

const names = Object.keys(SYSTEM_ICON_MARKUP) as ReadonlyArray<SystemIconName>

describe("system icons without React", () => {
  test("draw every icon exactly as the React icon does", () => {
    for (const name of names) {
      expect(systemIconSvg({ name, size: 16 })).toBe(
        renderToStaticMarkup(<SystemIcon name={name} size={16} aria-hidden={true} />),
      )
    }
  })

  test("carry a title, a class and an accessible name as the Astro icon passed them", () => {
    expect(systemIconSvg({ name: "moon", size: "1.2em", title: "Dark & calm", class: "theme-icon" })).toBe(
      renderToStaticMarkup(
        <SystemIcon
          name="moon"
          size="1.2em"
          title="Dark & calm"
          className="theme-icon"
          aria-label="Dark & calm"
          role="img"
        />,
      ),
    )
  })
})
