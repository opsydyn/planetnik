# Design review: planetnik.opsydyn.xyz

Reviewed on 15 December 2026, against the live prod site (build `16402ac`):
- the landscape with 43 repositories and 1,046 pages;
- desktop at 1280×800 and mobile at 375×812;
- both themes.

There are three lenses:
- **Data visualisation:** the method in the `dataviz` skill. That covers chart form, colour by job, the six palette checks run with its validator, mark specs and the anti-pattern list.
- **Usability:** Nielsen Norman's ten heuristics, rated on their 0–4 severity scale (4 = usability catastrophe, fix before anything else).
- **Craft:** what a product team at Airbnb's level would hold the site to. That means typography, hierarchy, density, consistency and the small details.

## Verdict

The bones are good:
- **Navigation:** a sidebar with clear sections, a breadcrumb on every page, and ⌘K search.
- **Tables:** there is a table view behind most charts.
- **Theming:** light and dark themes.
- **Weight:** a site that ships no framework runtime.

But the surface undermines trust. Three problems:
1. **A broken headline chart:** the first chart on the home page draws wrong.
2. **Personal data published:** the site publishes 71 people's email addresses.
3. **Redirects instead of pages:** the root address and the 404 page are both bare redirect pages.

Beyond those, the charts follow one template, a donut and then a bar chart of the same numbers. That template repeats page after page and hides the one thing each page should say. The type is monospace throughout, and the muted text fails contrast, so the site reads as a terminal rather than a product.

Fix order:
1. **Correctness and trust.** One small PR.
2. **The chart system.** This touches every page through `packages/report-view-foldkit/src/charts`.
3. **Type, tokens and accessibility.**
4. **Information architecture and words.**

---

## 1. Correctness and trust (severity 4)

### 1.1 The Language Mix donut draws as a solid red ring
On `/landscape/` the legend says `.js` is 40.4% and `.json` is 37.9%, but the ring is one colour.

**Cause:** `PAD_ANGLE = 0.02` in `packages/report-view-foldkit/src/charts/donut.ts:20`.
- The last five slices are each smaller than the pad angle.
- So `arc()` sweeps the long way round, with the large-arc flag set, and draws each as a near-complete ring.
- The last one is red, and it covers everything beneath it.

Any donut with slices under ~1% breaks the same way.

**Fix:** clamp the pad to a fraction of each slice, or drop it for slices that small, and add a test with a 0.1% slice. Section 2.1 replaces most donuts anyway, but the ones that stay must draw right.

### 1.2 Contributor email addresses are published on a public site
71 distinct addresses appear on `/landscape/contributors/`. They also appear:
- on every repository dashboard, under each name;
- as the labels of the contributor bar charts;
- as node labels in the topology graph.

The topology page's headline figure, "Most connected", is a GitHub no-reply id (`32464864+…`). Most of these people are not you: they are the upstream authors of repos you forked, such as `next-app-playground`.

**Recommendation:**
- Add a public mode, on for prod, that shows names and never addresses.
- Merge aliases by name or by `.mailmap`. Delba de Oliveira appears three times on one repository, once per address.

**Related question:** `/landscape/security/` lists open Dependabot vulnerabilities by repository on a public page. Decide whether that should be public.

### 1.3 The root address and the 404 page are redirect pages
- **`/`:** serves `<meta http-equiv="refresh" content="2;url=/landscape">`. Every visitor stares at a blank page for two seconds before anything loads.
- **Unknown addresses:** they get an unstyled white page reading "Redirecting from /404/ to /". It explains nothing and dumps the visitor on the root, which then waits two seconds more.
  - Nielsen #9 (help users recognise, diagnose and recover from errors).
  - Nielsen #1 (visibility of system status).

**Fix:**
- Render the landscape at `/`, or redirect at the edge: a Cloudflare `_redirects` file is a one-line 301.
- Make `404.astro` a real page in the site shell: what happened, a search box, and links to the landscape and repositories.

### 1.4 File-matching patterns shown as language names
Languages are labelled `.*.js`, `.*.json` and `.*.tsx`, which are the analyzer's matching patterns. Show names instead ("JavaScript", "JSON", "TypeScript (TSX)"), or at the least the bare extension.

---

## 2. Data visualisation

### 2.1 One template everywhere: a donut, then a bar chart of the same numbers
| Page | Donut | Then | What the data actually is |
|---|---|---|---|
| Landscape | Language Mix (18 slices) | Largest Languages bars | 18 parts, two dominant |
| Hotspots | Severity Mix | Hotspots by Kind | 99% "Low" |
| Complexity | Complexity Risk | McCabe distribution bars | 98% "simple", **the same four bins twice** |
| File age | Age Risk (one slice, 100%) | Age distribution (one bar) | one number |

The skill's form table rules these out:
- **No donut for more than six parts or for close values.** Use ranked bars.
- **No one-slice pie or one-bar chart.** Use a stat tile.
- **No two charts answering one question.**

**Rebuild each page around its question:**
- **Landscape languages:** ranked horizontal bars of the top 8 languages, with "Other" folded in, one hue, and the share printed at each bar end. Drop the donut.
- **Hotspots and complexity:** a *thin segmented bar* on the KPI row shows the split. The page's chart space goes to what matters: the few critical or complex units, listed and linked.
- **File age:** "All 193 files are over a year old" is a sentence or a stat tile, not two charts.

### 2.2 The same category changes colour from chart to chart
On the complexity page:
- "1–5 (simple)" is blue in the donut and green in the bars;
- "6–10 (moderate)" is bronze in the donut and yellow in the bars.

On file age, "Very High Risk" is blue in the donut and red in the bar.

Colour must follow the entity. Ordered scales (risk, severity, age bands) need one fixed mapping, defined once and used by every chart.

### 2.3 The series palette is the status palette, it cycles, and it fails the checks
**The series palette doubles as the status palette:**
- `--chart-palette-6` is `#C86464`, the same hex as `--chart-red`;
- palette 4 and 5 sit beside status green and orange.

So "series 6" reads as "critical".

**The palette wraps after six colours** (`seriesColor` takes the index modulo 6). In the Language Mix legend, `.rs` is red and `.vue` is blue again.

**The validator fails the dark palette.** I ran it against the dark card surface (`#0E1525`):
- **Lightness band:** 4 of the 6 colours fall outside it.
- **Chroma floor:** bronze and green fall below it, so they read as grey.
- **Normal-vision floor:** teal and green are ΔE 10.6 apart, below the 15 floor.

**Fix:**
- Build a categorical palette of up to 8 colours that passes the validator in both themes.
- Keep the four status colours for status only, always with a label or icon.
- Fold any 9th or later series into "Other".

### 2.4 Chart text renders at 6px
Charts draw into a fixed `viewBox` (for example 902×296) and are scaled down to fit their card. Axis and bar labels measure 6px on a 1280px desktop, and less on a phone. Text must not scale with the drawing.

**Fix:** render at the card's actual width (measure it, or lay out with CSS for the bar charts) and keep chart text at 11px or more.

### 2.5 Bars unranked and labelled by truncated addresses
- **Unranked:** "Broadest Repository Reach" bars are not sorted by value.
- **Clipped labels:** labels are clipped addresses or slugs (`laracasts__vue--ex…`).

Rank bars largest first, label them with names, and put long labels above the bar rather than clipping them.

### 2.6 The LOC vs McCabe scatter
- **Overplotting:** McCabe values are whole numbers, so units pile up into a few horizontal lines. Add jitter or transparency, or switch to a binned heat grid.
- **No legend:** red against blue has no legend, so the encoding is colour alone.
- **Squashed axis:** a linear x axis squeezes 90% of the units into the left fifth. A log scale fits.

### 2.7 The topology graph
- **Unreadable:** the force graph is a hairball, with addresses for labels and labels overlapping.
- **A better form:** for 68 people, a ranked list of collaboration pairs, or an adjacency matrix ordered by cluster, answers "who works with whom" better.
- **If the graph stays:**
  - label only the top nodes;
  - show the rest on hover;
  - give the nodes a 2px surface ring.

### 2.8 Interaction
Slices and bars name themselves only through native `<title>` tooltips:
- they're slow to appear;
- they never appear for keyboard or touch.

**Fix:** follow the skill's hover layer. That means a styled tooltip for each mark, the same content on keyboard focus, and hit targets of 24px or more. The table views already carry every value, which is the right fallback: keep them.

---

## 3. Usability: Nielsen's heuristics

| # | Heuristic | Finding | Sev |
|---|---|---|---|
| 1 | Visibility of system status | Nothing says when the data was analysed. The landscape refreshes weekly, but a reader can't tell whether the 0 commits in 30 days is current. Code City shows a snapshot hash, not a date. Add "Analysed 14 Dec 2026" to the page header. | 3 |
| 2 | Match with the real world | The pages are full of unexplained jargon:<br>• Glue score, Snack risk;<br>• the Signal column's "coordination relief";<br>• "Optional canonical shards are unavailable: files_test.json".<br>Addresses are encoded too: `alanpcurrie$2Fnext-app-playground` instead of `alanpcurrie/next-app-playground`. | 3 |
| 3 | User control and freedom | Good: breadcrumbs, a back link, and ⌘K search. | 0 |
| 4 | Consistency and standards | • `/explore/` has its own shell: a top bar, no sidebar and a different heading style.<br>• Repository pages repeat the repository name three times: the breadcrumb, the title and the subtitle.<br>• The floating theme switcher sits over the content as you scroll. | 2 |
| 5 | Error prevention | Four evidence links still lead to pages that were never generated. That was known from the port and is still open. | 2 |
| 6 | Recognition rather than recall | Metrics have no inline definitions, so a reader has to leave for the Guide to learn what "structural impact" means. Add a short definition on hover or focus to each metric label. | 2 |
| 7 | Flexibility and efficiency | Good: ⌘K search, column filters and sortable tables. | 0 |
| 8 | Aesthetic and minimalist design | • **Empty and duplicated content:** duplicated charts (section 2.1), and on the landscape, half the eight KPI tiles read 0: commits, active contributors, teams, tags.<br>• **Code City:** about 20 controls and implementation notes come before the city itself.<br>• **The sidebar logo:** it's 170px tall and pushes the navigation down. | 3 |
| 9 | Help users recover from errors | The 404 page (section 1.3). | 4 |
| 10 | Help and documentation | A Guide page exists. But "Explore datasets", the first item in the navigation, opens an empty catalogue: "0 ready", "Showing 0 datasets", "Coming soon". "Platform – Coming Soon" also takes a navigation slot. Leave unbuilt features out of the navigation. | 3 |

---

## 4. Craft: type, tokens, layout

### 4.1 Monospace everywhere
Almost every text element sets the monospace `--font-ui`, which is Atkinson Hyperlegible Mono:
- prose;
- navigation;
- table names;
- KPI labels.

Of the elements measured on the landscape page, 193 use it and 5 use Space Grotesk. Mono prose is slower to read and makes every page look like log output. KPI labels add uppercase and wide letter spacing on top.

**Fix:**
- Use a proportional sans for the UI, for example Atkinson Hyperlegible Next, which keeps the family.
- Keep mono for paths, hashes and code.
- Use `tabular-nums` only where figures line up in columns.
- Hero numbers get proportional figures, per the skill.

### 4.2 Muted text fails contrast
`--color-text-muted` (`#66738F`) on the card (`#0E1525`) measures 3.8:1, which fails WCAG AA (4.5:1). It's used for 40 or more labels on the landscape page alone:
- every KPI label;
- every legend value;
- the page descriptions.

Raise it to at least 4.5:1 against the card in both themes.

### 4.3 Hierarchy
- **KPI tiles:** every tile carries equal weight, and every number is the same blue. Nothing tells the reader which figure matters.
- **Lead with the insight:** each page should open with the one thing it found, computed from the data. For example, "JavaScript and JSON are 78% of the code" or "3 units need attention". The rest follows from there.
- **Drop the empty tiles:** hide them or fold them into the lead sentence, such as "No commits since 14 Jun 2024".

### 4.4 Mobile
- **Tables:** wide tables scroll sideways with no hint that they do.
- **Charts:** they shrink their text further (section 2.4).
- **Header:** the title truncates to "Report for Alan Curr".

Fixes:
- On small screens, show tables as stacked cards with the name and two key figures.
- Keep a single line in the header.

### 4.5 Details
- **Fonts:** 12 controls fall back to Arial because buttons don't inherit the font family.
- **The light theme:** it keeps a dark sidebar. That's fine if intended, but check its contrast separately.

---

## 5. Accessibility summary

| Check | Result |
|---|---|
| `<h1>` per page | **Missing.** The landscape page starts at `<h2>`. Repository pages have no `<h1>` and no `<h2>`. |
| Skip link | **Missing.** |
| Text contrast | **Fails** for muted text (section 4.2). |
| Chart text size | **6px** (section 2.4). |
| Colour-only encoding | **The scatter** (section 2.6). The status colours on badges do carry labels. |
| Chart alternatives | **Good:** charts are `role="img"` with an accessible name, and most have a table view. |
| `lang`, image `alt` | **Good.** |

---

## Fix plan

Four PRs, each small enough to review. Each is checked on a `preview` deploy before it merges.

1. **Correctness and trust:**
   - the donut pad fix, with a test;
   - language names;
   - a real 404 page and a root that renders;
   - contributor addresses replaced by pseudonyms before the build, with `check-dist` refusing a build that still holds one.

   Merging each person's addresses into one contributor is not in this PR. It belongs in the analyzer, through a `.mailmap` or a name rule: the per-address scores (glue, structural impact) are computed per identity and cannot be added together afterwards.
2. **The chart system:**
   - a validated palette, kept apart from the status colours;
   - one colour per entity, defined once for each ordered scale;
   - charts drawn at their real width, with 11px text;
   - one chart per question, replacing the donut-plus-bars pairs;
   - ranked bars;
   - fixes to the scatter;
   - focus-visible tooltips.
3. **Type, tokens and accessibility:**
   - a sans UI font, keeping mono for code;
   - contrast tokens;
   - an `<h1>` on every page;
   - a skip link;
   - controls inheriting the font;
   - theme switcher placement;
   - tables as cards on mobile.
4. **Information architecture and words:**
   - an "Analysed" date on every page;
   - a lead insight on every page, with empty tiles folded into it;
   - definitions on metric labels;
   - unbuilt features out of the navigation;
   - Explore in the shared shell;
   - readable repository addresses (`owner/repo`), with redirects from the old ones;
   - Code City's controls behind a single "Options" disclosure.
