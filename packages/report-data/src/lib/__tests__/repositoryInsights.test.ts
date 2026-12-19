import { describe, expect, test } from "bun:test"
import {
  commitActivityClause,
  commitsLead,
  componentsLead,
  concernsLead,
  contributorDetailLead,
  contributorsLead,
  controlsLead,
  couplingLead,
  dependenciesLead,
  duplicationLead,
  latestDate,
  metricsLead,
  overviewLead,
  hotspotsLead,
  impactLead,
  languageMixClause,
  repositoryDashboardLead,
  topologyCounts,
  topologyLead,
} from "../insights/repository.js"

const noDominant = { structuralRisk: 0, changePressure: 0, coordinationCost: 0, knowledgeRisk: 0 }

describe("hotspotsLead", () => {
  test("says there are none critical or high, and which risk leads", () => {
    expect(
      hotspotsLead({
        total: 33,
        severity: { critical: 0, high: 0 },
        dominant: { ...noDominant, structuralRisk: 5, knowledgeRisk: 28 },
      }),
    ).toBe("33 hotspots, none critical or high. Knowledge risk leads 28 of them: code that too few people know.")
  })

  test("counts the critical and high ones", () => {
    expect(
      hotspotsLead({
        total: 12,
        severity: { critical: 2, high: 5 },
        dominant: { ...noDominant, coordinationCost: 7, changePressure: 5 },
      }),
    ).toBe(
      "12 hotspots, 2 critical and 5 high. Coordination cost leads 7 of them: changes that pull in other files and people.",
    )
    expect(hotspotsLead({ total: 3, severity: { critical: 0, high: 1 }, dominant: noDominant })).toBe(
      "3 hotspots, 1 high.",
    )
  })

  test("says all when one risk leads every hotspot", () => {
    expect(
      hotspotsLead({ total: 4, severity: { critical: 0, high: 0 }, dominant: { ...noDominant, structuralRisk: 4 } }),
    ).toBe("4 hotspots, none critical or high. Structural risk leads all 4: code that is large, complex or duplicated.")
    expect(
      hotspotsLead({ total: 1, severity: { critical: 0, high: 0 }, dominant: { ...noDominant, changePressure: 1 } }),
    ).toBe("1 hotspot, not critical or high. Change pressure leads it: code that changes often.")
  })

  test("groups thousands", () => {
    expect(
      hotspotsLead({
        total: 2717,
        severity: { critical: 89, high: 1728 },
        dominant: { ...noDominant, knowledgeRisk: 2514 },
      }),
    ).toBe(
      "2,717 hotspots, 89 critical and 1,728 high. Knowledge risk leads 2,514 of them: code that too few people know.",
    )
  })

  test("says when there are none", () => {
    expect(hotspotsLead({ total: 0, severity: { critical: 0, high: 0 }, dominant: noDominant })).toBe(
      "No hotspots were ranked.",
    )
  })
})

describe("languageMixClause", () => {
  test("names the one language that is most of the code", () => {
    expect(
      languageMixClause([
        { extension: "*.ts", linesOfCode: 91 },
        { extension: "*.json", linesOfCode: 9 },
      ]),
    ).toBe("TypeScript is 91% of the code")
  })

  test("adds languages, up to three, until they reach 60%", () => {
    expect(
      languageMixClause([
        { extension: "js", linesOfCode: 50 },
        { extension: "json", linesOfCode: 28 },
        { extension: "css", linesOfCode: 22 },
      ]),
    ).toBe("JavaScript and JSON are 78% of the code")
    expect(
      languageMixClause([
        { extension: "ts", linesOfCode: 20 },
        { extension: "rs", linesOfCode: 18 },
        { extension: "css", linesOfCode: 19 },
        { extension: "sql", linesOfCode: 18 },
        { extension: "md", linesOfCode: 25 },
      ]),
    ).toBe("Markdown, TypeScript and CSS are 64% of the code")
  })

  test("merges extensions of one language and measures against the whole given", () => {
    expect(
      languageMixClause(
        [
          { extension: "*.ts", linesOfCode: 40 },
          { extension: ".ts", linesOfCode: 30 },
        ],
        100,
      ),
    ).toBe("TypeScript is 70% of the code")
  })

  test("says all when the languages named are all the code", () => {
    expect(languageMixClause([{ extension: "ts", linesOfCode: 10 }])).toBe("all the code is TypeScript")
    expect(
      languageMixClause([
        { extension: "ts", linesOfCode: 5 },
        { extension: "json", linesOfCode: 4 },
      ]),
    ).toBe("all the code is in TypeScript and JSON")
  })

  test("is undefined with no code", () => {
    expect(languageMixClause([])).toBeUndefined()
    expect(languageMixClause([{ extension: "ts", linesOfCode: 0 }])).toBeUndefined()
  })
})

describe("commitActivityClause", () => {
  test("counts recent commits", () => {
    expect(commitActivityClause({ commits30d: 12, commits90d: 40 })).toBe("12 commits in the last 30 days")
    expect(commitActivityClause({ commits30d: 0, commits90d: 1 })).toBe(
      "1 commit in the last 90 days, none in the last 30",
    )
  })

  test("says who made them, when the page knows", () => {
    expect(commitActivityClause({ commits30d: 12, commits90d: 40, contributors30d: 3 })).toBe(
      "12 commits by 3 contributors in the last 30 days",
    )
    expect(commitActivityClause({ commits30d: 0, commits90d: 5, contributors90d: 1 })).toBe(
      "5 commits by 1 contributor in the last 90 days, none in the last 30",
    )
  })

  test("says when the last commit was when there are none lately", () => {
    expect(commitActivityClause({ commits30d: 0, commits90d: 0, latestCommitDate: "2024-06-14" })).toBe(
      "no commits since 14 Jun 2024",
    )
    expect(commitActivityClause({ commits30d: 0, commits90d: 0, latestCommitDate: "Unknown" })).toBe(
      "no commits in the last 90 days",
    )
  })
})

describe("repositoryDashboardLead", () => {
  test("says the language mix, the activity and what the code has none of", () => {
    expect(
      repositoryDashboardLead({
        extensions: [
          { extension: "*.ts", linesOfCode: 55 },
          { extension: "*.rs", linesOfCode: 7 },
          { extension: "*.css", linesOfCode: 38 },
        ],
        testLinesOfCode: 0,
        duplicatedLines: 0,
        activity: { commits30d: 0, commits90d: 0, latestCommitDate: "2026-08-02" },
      }),
    ).toBe("TypeScript and CSS are 93% of the code. No commits since 2 Aug 2026. No test code and no duplicated code.")
  })

  test("leaves out what the page does not show", () => {
    expect(
      repositoryDashboardLead({
        extensions: [{ extension: "ts", linesOfCode: 80 }],
        linesOfCode: 100,
        duplicatedLines: 12,
      }),
    ).toBe("TypeScript is 80% of the code.")
  })
})

describe("duplicationLead", () => {
  test("names the most duplicated file without a count when the count is short", () => {
    expect(
      duplicationLead({
        percentage: 0,
        duplicatedLines: 21818,
        blocks: 10124,
        mostDuplicatedFile: { name: "index.ts" },
      }),
    ).toBe("21,818 duplicated lines in 10,124 blocks. The most duplicated file is index.ts.")
  })

  test("gives the share, the lines and blocks, and the file in the most", () => {
    expect(
      duplicationLead({
        percentage: 4.2,
        duplicatedLines: 812,
        blocks: 31,
        mostDuplicatedFile: { name: "theme.ts", blocks: 12 },
      }),
    ).toBe("4% of the code is duplicated: 812 lines in 31 blocks. The most duplicated file is theme.ts, in 12 blocks.")
  })

  test("leaves the share out when the analysis gave none", () => {
    expect(duplicationLead({ percentage: 0, duplicatedLines: 81, blocks: 9 })).toBe("81 duplicated lines in 9 blocks.")
    expect(duplicationLead({ percentage: 0.4, duplicatedLines: 12, blocks: 1 })).toBe(
      "Under 1% of the code is duplicated: 12 lines in 1 block.",
    )
  })

  test("says when there is none", () => {
    expect(duplicationLead({ percentage: 0, duplicatedLines: 0, blocks: 0 })).toBe(
      "No duplicated code: no block of six or more lines appears twice.",
    )
  })
})

describe("commitsLead", () => {
  test("says the recent activity, then the history", () => {
    expect(
      commitsLead({
        totalCommits: 346,
        contributors: 5,
        commits30d: 3,
        commits90d: 16,
        contributors30d: 1,
        contributors90d: 2,
      }),
    ).toBe("3 commits by 1 contributor in the last 30 days. 346 commits by 5 contributors in all.")
  })

  test("says when the last commit was in a quiet repository", () => {
    expect(
      commitsLead({ totalCommits: 4, contributors: 1, commits30d: 0, commits90d: 0, latestCommitDate: "2024-09-26" }),
    ).toBe("No commits since 26 Sept 2024. 4 commits by 1 contributor in all.")
  })

  test("says when there is no history", () => {
    expect(commitsLead({ totalCommits: 0, contributors: 0, commits30d: 0, commits90d: 0 })).toBe(
      "No commits: the analysis found no history.",
    )
  })
})

describe("latestDate", () => {
  test("picks the latest ISO date and skips blanks", () => {
    expect(latestDate(["2024-09-26", "", undefined, "2026-01-02", "2025-12-31"])).toBe("2026-01-02")
    expect(latestDate([])).toBeUndefined()
  })
})

describe("contributorsLead", () => {
  test("counts the contributors and bots, and the top committer's share", () => {
    expect(
      contributorsLead({ contributors: 5, bots: 3, totalCommits: 541, top: { name: "Alan Currie", commits: 498 } }),
    ).toBe("5 contributors, 3 of them bots. The top committer, Alan Currie, made 92% of the 541 commits.")
    expect(contributorsLead({ contributors: 2, bots: 1, totalCommits: 10, top: { name: "Ann", commits: 5 } })).toBe(
      "2 contributors, 1 of them a bot. The top committer, Ann, made 50% of the 10 commits.",
    )
  })

  test("says nothing of bots when none was found, since that depends on the bot patterns set", () => {
    expect(contributorsLead({ contributors: 3, bots: 0, totalCommits: 9, top: { name: "Ann", commits: 3 } })).toBe(
      "3 contributors. The top committer, Ann, made 33% of the 9 commits.",
    )
    expect(contributorsLead({ contributors: 3, totalCommits: 9 })).toBe("3 contributors.")
  })

  test("names the only contributor", () => {
    expect(contributorsLead({ contributors: 1, bots: 0, totalCommits: 346, top: { name: "alan", commits: 346 } })).toBe(
      "One contributor made all 346 commits: alan.",
    )
  })

  test("says when there are none", () => {
    expect(contributorsLead({ contributors: 0, totalCommits: 0 })).toBe(
      "No contributors: the analysis found no commit history.",
    )
  })
})

describe("controlsLead", () => {
  test("names the controls that fail", () => {
    expect(
      controlsLead({ total: 4, failed: 1, tolerant: 0, ignored: 1, failing: ["The number of very large files"] }),
    ).toBe("1 of 3 checked controls fails: the number of very large files.")
    expect(
      controlsLead({
        total: 6,
        failed: 3,
        tolerant: 1,
        ignored: 0,
        failing: ["System duplication", "API calls per unit", "The number of very complex units"],
      }),
    ).toBe(
      "3 of 6 controls fail: system duplication, API calls per unit and 1 more. 1 more is outside the desired range but within tolerance.",
    )
  })

  test("says when none fails", () => {
    expect(controlsLead({ total: 4, failed: 0, tolerant: 0, ignored: 0, failing: [] })).toBe("All 4 controls pass.")
    expect(controlsLead({ total: 4, failed: 0, tolerant: 0, ignored: 1, failing: [] })).toBe(
      "All 3 checked controls pass.",
    )
    expect(controlsLead({ total: 1, failed: 0, tolerant: 0, ignored: 0, failing: [] })).toBe("The one control passes.")
    expect(controlsLead({ total: 4, failed: 0, tolerant: 2, ignored: 0, failing: [] })).toBe(
      "No control fails. 2 are outside the desired range but within tolerance.",
    )
  })

  test("says when nothing could be checked", () => {
    expect(controlsLead({ total: 2, failed: 0, tolerant: 0, ignored: 2, failing: [] })).toBe(
      "No control could be checked: the metrics they need were not found.",
    )
    expect(controlsLead({ total: 0, failed: 0, tolerant: 0, ignored: 0, failing: [] })).toBe(
      "No controls are defined for this code.",
    )
  })
})

describe("metricsLead", () => {
  test("compares the test code with the main code", () => {
    expect(metricsLead({ mainLinesOfCode: 91595, testLinesOfCode: 27676 })).toBe(
      "Test code is 30% the size of the main code: 27,676 lines against 91,595.",
    )
    expect(metricsLead({ mainLinesOfCode: 100, testLinesOfCode: 150 })).toBe(
      "Test code is 150% the size of the main code: 150 lines against 100.",
    )
    expect(metricsLead({ mainLinesOfCode: 100000, testLinesOfCode: 7 })).toBe(
      "Test code is under 1% the size of the main code: 7 lines against 100,000.",
    )
  })

  test("says when there is no test code", () => {
    expect(metricsLead({ mainLinesOfCode: 1022, testLinesOfCode: 0 })).toBe(
      "1,022 lines of main code and no test code.",
    )
    expect(metricsLead({ mainLinesOfCode: 0, testLinesOfCode: 0 })).toBe("No code was measured.")
  })
})

describe("componentsLead", () => {
  test("counts the components one person has changed, and files in none", () => {
    expect(componentsLead({ components: 12, singleOwner: 5, lowBackup: 7, unassignedFiles: 40 })).toBe(
      "5 of the 12 components have been changed by one person only. 40 files belong to no component.",
    )
    expect(componentsLead({ components: 3, singleOwner: 1, lowBackup: 1, unassignedFiles: 1 })).toBe(
      "1 of the 3 components has been changed by one person only. 1 file belongs to no component.",
    )
    expect(componentsLead({ components: 4, singleOwner: 4, lowBackup: 4, unassignedFiles: 0 })).toBe(
      "All 4 components have been changed by one person only.",
    )
  })

  test("says when none rests on one person", () => {
    expect(componentsLead({ components: 6, singleOwner: 0, lowBackup: 2, unassignedFiles: 0 })).toBe(
      "No component rests on one person, but 2 of the 6 components have only two people who have changed them.",
    )
    expect(componentsLead({ components: 6, singleOwner: 0, lowBackup: 0, unassignedFiles: 0 })).toBe(
      "All 6 components have three or more people who have changed them.",
    )
  })

  test("says when there are none", () => {
    expect(componentsLead({ components: 0, singleOwner: 0, lowBackup: 0, unassignedFiles: 12 })).toBe(
      "No components: no logical decomposition groups the files.",
    )
  })
})

describe("dependenciesLead", () => {
  test("counts the links and names the most depended-on component", () => {
    expect(dependenciesLead({ links: 14, decompositions: 1, mostDependedOn: { name: "core", references: 212 } })).toBe(
      "14 links between components. The most depended-on component is core, with 212 references to it.",
    )
    expect(dependenciesLead({ links: 1, decompositions: 2 })).toBe("1 link between components in 2 decompositions.")
  })

  test("is undefined with no links, which the page's empty state says", () => {
    expect(dependenciesLead({ links: 0, decompositions: 0 })).toBeUndefined()
  })
})

describe("couplingLead", () => {
  test("counts the overloaded components and names the riskiest", () => {
    expect(couplingLead({ components: 5, overloaded: 2, riskiest: { name: "core", risk: 8.04 } })).toBe(
      "2 of the 5 components are overloaded. The riskiest is core, at 8.0 out of 10.",
    )
    expect(couplingLead({ components: 5, overloaded: 0, riskiest: { name: "ui", risk: 6.2 } })).toBe(
      "None of the 5 components is overloaded. The riskiest is ui, at 6.2 out of 10.",
    )
    expect(couplingLead({ components: 1, overloaded: 0, riskiest: { name: "ui", risk: 2 } })).toBe(
      "The one component is not overloaded.",
    )
  })

  test("is undefined with no components", () => {
    expect(couplingLead({ components: 0, overloaded: 0 })).toBeUndefined()
  })
})

describe("impactLead", () => {
  test("names the biggest opportunity and what to do there", () => {
    expect(
      impactLead({
        opportunities: 15,
        top: {
          name: "apps/runtime/src/lib/report-datasets.ts",
          kind: "file",
          score: 81.1,
          action: "Break this file down, remove duplication, and trim local complexity.",
        },
      }),
    ).toBe(
      "15 impact opportunities. The biggest is the file report-datasets.ts, at 81 out of 100: break this file down, remove duplication, and trim local complexity.",
    )
    expect(impactLead({ opportunities: 1, top: { name: "core", score: 40 } })).toBe(
      "One impact opportunity: core, at 40 out of 100.",
    )
  })

  test("says when there are none", () => {
    expect(impactLead({ opportunities: 0 })).toBe("No impact opportunities were found.")
    expect(impactLead({ opportunities: 3 })).toBe("3 impact opportunities.")
  })
})

describe("topologyLead", () => {
  test("counts the pairs who change the same files and the people they link", () => {
    expect(topologyLead({ pairs: 23, people: 12 })).toBe(
      "23 pairs of contributors change the same files, linking 12 people.",
    )
    expect(topologyLead({ pairs: 1, people: 2 })).toBe(
      "1 pair of contributors changes the same files, linking 2 people.",
    )
  })

  test("is undefined with no pairs", () => {
    expect(topologyLead({ pairs: 0, people: 0 })).toBeUndefined()
  })

  test("counts each person once", () => {
    expect(
      topologyCounts([
        { from: "a", to: "b" },
        { from: "b", to: "c" },
        { from: "a", to: "c" },
      ]),
    ).toEqual({ pairs: 3, people: 3 })
  })
})

describe("contributorDetailLead", () => {
  const base = { commits: 541, activeDays: 68, firstCommitDate: "2022-08-02", latestCommitDate: "2026-12-14" }

  test("counts the recent commits of someone still active", () => {
    expect(contributorDetailLead({ ...base, commits30d: 12, commits90d: 40 })).toBe(
      "541 commits on 68 days since 2 Aug 2022, 12 of them in the last 30 days.",
    )
    expect(contributorDetailLead({ ...base, commits30d: 0, commits90d: 5 })).toBe(
      "541 commits on 68 days since 2 Aug 2022, 5 of them in the last 90 days and none in the last 30.",
    )
    expect(
      contributorDetailLead({
        commits: 3,
        activeDays: 2,
        firstCommitDate: "2026-12-01",
        latestCommitDate: "2026-12-14",
        commits30d: 3,
        commits90d: 3,
      }),
    ).toBe("3 commits on 2 days since 1 Dec 2026, all of them in the last 30 days.")
  })

  test("gives the span of someone who has stopped", () => {
    expect(contributorDetailLead({ ...base, latestCommitDate: "2025-12-14", commits30d: 0, commits90d: 0 })).toBe(
      "541 commits on 68 days, from 2 Aug 2022 to 14 Dec 2025.",
    )
  })

  test("says one day once", () => {
    expect(
      contributorDetailLead({
        commits: 4,
        activeDays: 1,
        firstCommitDate: "2026-12-14",
        latestCommitDate: "2026-12-14",
        commits30d: 4,
        commits90d: 4,
      }),
    ).toBe("4 commits, all on 14 Dec 2026.")
    expect(
      contributorDetailLead({
        commits: 1,
        activeDays: 1,
        firstCommitDate: "2026-12-14",
        latestCommitDate: "2026-12-14",
        commits30d: 0,
        commits90d: 0,
      }),
    ).toBe("1 commit, on 14 Dec 2026.")
  })

  test("says when there are none", () => {
    expect(contributorDetailLead({ commits: 0, activeDays: 0, commits30d: 0, commits90d: 0 })).toBe(
      "No commits were found for this contributor.",
    )
  })
})

describe("overviewLead", () => {
  test("gives the language mix, then the test code beside the main code", () => {
    expect(
      overviewLead({
        extensions: [
          { extension: "ts", linesOfCode: 91 },
          { extension: "css", linesOfCode: 9 },
        ],
        mainLinesOfCode: 100,
        testLinesOfCode: 30,
      }),
    ).toBe("TypeScript is 91% of the code. Test code is 30% the size of the main code: 30 lines against 100.")
    expect(overviewLead({ extensions: [], mainLinesOfCode: 0, testLinesOfCode: 0 })).toBe("No code was measured.")
  })
})

describe("concernsLead", () => {
  test("counts the features of interest and names the biggest", () => {
    expect(
      concernsLead(
        [
          { name: "logging", files: 12, linesOfCode: 800 },
          { name: "security", files: 3, linesOfCode: 120 },
        ],
        10000,
      ),
    ).toBe("2 features of interest. The biggest is logging, in 12 files with 8% of the code.")
    expect(concernsLead([{ name: "logging", files: 1, linesOfCode: 50 }], 100)).toBe(
      "One feature of interest, logging, in 1 file with 50% of the code.",
    )
  })

  test("is undefined with none, which the page's empty state says", () => {
    expect(concernsLead([], 100)).toBeUndefined()
  })
})
