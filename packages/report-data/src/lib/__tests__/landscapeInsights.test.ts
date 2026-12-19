import { describe, expect, test } from "bun:test"
import {
  landscapeContributorsLead,
  landscapeDashboardLead,
  landscapeRepositoriesLead,
  landscapeTagsLead,
  landscapeTeamsLead,
  portfolioActivityClause,
  portfolioContributorLead,
  securityLead,
} from "../insights/landscape.js"

describe("portfolioActivityClause", () => {
  test("counts the repositories still changing, or says when the last change was", () => {
    expect(portfolioActivityClause({ repositories: 43, changed30d: 1, changed90d: 4 })).toBe(
      "1 of the 43 repositories changed in the last 30 days",
    )
    expect(portfolioActivityClause({ repositories: 2, changed30d: 2, changed90d: 2 })).toBe(
      "both repositories changed in the last 30 days",
    )
    expect(portfolioActivityClause({ repositories: 43, changed30d: 0, changed90d: 3 })).toBe(
      "no repository changed in the last 30 days, but 3 did in the last 90",
    )
    expect(
      portfolioActivityClause({ repositories: 43, changed30d: 0, changed90d: 0, latestCommitDate: "2026-06-02" }),
    ).toBe("no repository has changed since 2 Jun 2026")
    expect(portfolioActivityClause({ repositories: 43, changed30d: 0, changed90d: 0 })).toBe(
      "no repository changed in the last 90 days",
    )
  })
})

describe("landscapeDashboardLead", () => {
  test("counts the portfolio, names its languages and says how alive it is", () => {
    expect(
      landscapeDashboardLead({
        repositories: 43,
        contributors: 68,
        languages: [
          { extension: "ts", linesOfCode: 50 },
          { extension: "js", linesOfCode: 28 },
          { extension: "css", linesOfCode: 22 },
        ],
        changed30d: 0,
        changed90d: 0,
        latestCommitDate: "2026-06-02",
      }),
    ).toBe(
      "43 repositories and 68 contributors. TypeScript and JavaScript are 78% of the code. No repository has changed since 2 Jun 2026.",
    )
  })

  test("says when there is nothing", () => {
    expect(
      landscapeDashboardLead({ repositories: 0, contributors: 0, languages: [], changed30d: 0, changed90d: 0 }),
    ).toBe("No repositories were analysed.")
  })
})

describe("landscapeRepositoriesLead", () => {
  const repository = (
    name: string,
    mainLinesOfCode: number,
    commits30d = 0,
    commits90d = 0,
    latestCommitDate?: string,
  ) => ({
    name,
    mainLinesOfCode,
    commits30d,
    commits90d,
    latestCommitDate,
  })

  test("names the biggest repository and its share, then the activity", () => {
    expect(
      landscapeRepositoriesLead([
        repository("planetnik", 75, 3, 10, "2026-12-14"),
        repository("C4-board", 25, 0, 0, "2026-08-02"),
      ]),
    ).toBe(
      "The biggest of the 2 repositories is planetnik, with 75% of the main code. 1 of the 2 repositories changed in the last 30 days.",
    )
    expect(
      landscapeRepositoriesLead([repository("a", 10, 0, 0, "2024-06-14"), repository("b", 30, 0, 0, "2026-06-02")]),
    ).toBe(
      "The biggest of the 2 repositories is b, with 75% of the main code. No repository has changed since 2 Jun 2026.",
    )
  })

  test("leaves out the share with one repository", () => {
    expect(landscapeRepositoriesLead([repository("solo", 10, 1, 1)])).toBe(
      "The one repository changed in the last 30 days.",
    )
    expect(landscapeRepositoriesLead([])).toBe("No repositories were analysed.")
  })
})

describe("landscapeContributorsLead", () => {
  test("counts the reach across repositories and the recent activity", () => {
    expect(landscapeContributorsLead({ contributors: 68, multiRepository: 12, active30d: 0 })).toBe(
      "68 contributors, 12 of them in more than one repository. None has committed in the last 30 days.",
    )
    expect(landscapeContributorsLead({ contributors: 5, multiRepository: 0, active30d: 1 })).toBe(
      "5 contributors, each in one repository. 1 has committed in the last 30 days.",
    )
    expect(landscapeContributorsLead({ contributors: 0, multiRepository: 0, active30d: 0 })).toBe(
      "No contributors: the analysis found no commit history.",
    )
  })
})

describe("portfolioContributorLead", () => {
  test("says where their commits went and when", () => {
    expect(
      portfolioContributorLead({
        commits: 541,
        commits30d: 0,
        commits90d: 0,
        latestCommitDate: "2025-12-14",
        repositories: [
          { name: "planetnik", commits: 498 },
          { name: "C4-board", commits: 40 },
          { name: "notes", commits: 3 },
        ],
      }),
    ).toBe("541 commits across 3 repositories, 92% of them in planetnik. None since 14 Dec 2025.")
    expect(
      portfolioContributorLead({
        commits: 12,
        commits30d: 4,
        commits90d: 12,
        repositories: [{ name: "planetnik", commits: 12 }],
      }),
    ).toBe("12 commits, all in planetnik. 4 of them in the last 30 days.")
    expect(
      portfolioContributorLead({
        commits: 12,
        commits30d: 0,
        commits90d: 5,
        repositories: [{ name: "planetnik", commits: 12 }],
      }),
    ).toBe("12 commits, all in planetnik. 5 in the last 90 days and none in the last 30.")
  })
})

describe("landscapeTagsLead", () => {
  test("counts the tags and the repositories without one", () => {
    expect(landscapeTagsLead({ tags: 12, groups: 3, repositories: 43, untagged: 5 })).toBe(
      "12 tags in 3 groups. 5 of the 43 repositories have none.",
    )
    expect(landscapeTagsLead({ tags: 1, groups: 1, repositories: 2, untagged: 0 })).toBe(
      "1 tag in 1 group. Every repository has at least one.",
    )
    expect(landscapeTagsLead({ tags: 0, groups: 0, repositories: 43, untagged: 43 })).toBe(
      "No tags are defined for this landscape.",
    )
  })
})

describe("landscapeTeamsLead", () => {
  test("counts the teams and names the biggest", () => {
    expect(
      landscapeTeamsLead([
        { name: "Platform", memberCount: 12 },
        { name: "Web", memberCount: 19 },
      ]),
    ).toBe("2 teams with 31 mapped members. The biggest is Web, with 19 members.")
    expect(landscapeTeamsLead([])).toBe("No teams are defined for this landscape.")
  })
})

describe("securityLead", () => {
  test("counts the alerts, the open ones and the critical ones", () => {
    expect(securityLead({ totalAlerts: 29, openAlerts: 16, reposWithAlerts: 2, totalRepos: 2, critical: 8 })).toBe(
      "29 dependency alerts across both repositories: 16 still open, 8 critical.",
    )
    expect(securityLead({ totalAlerts: 1234, openAlerts: 0, reposWithAlerts: 12, totalRepos: 43, critical: 0 })).toBe(
      "1,234 dependency alerts in 12 of the 43 repositories: none still open.",
    )
    expect(securityLead({ totalAlerts: 0, openAlerts: 0, reposWithAlerts: 0, totalRepos: 43, critical: 0 })).toBe(
      "No dependency alerts were found.",
    )
  })
})
