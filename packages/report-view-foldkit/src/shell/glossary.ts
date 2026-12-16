/**
 * What the report's own terms mean, in a sentence or two, so a reader can
 * learn "Glue Score" where it appears rather than on the Guide. Each one says
 * what the analyzer counts, from how it computes the figure.
 *
 * A page picks the definition for each label it shows: the same short label
 * can mean different things on different pages ("Knowledge" on Hotspots is a
 * 0–100 score; on Balanced Coupling it is 0–10).
 */

export const definitions = {
  // Contributor impact, 0–100 per person.
  glueScore:
    "How much this person connects others: the people they share files with, the components they work across, and how much coordination their changes save. 60 or more marks a glue contributor.",
  structuralImpact:
    "How far this person's changes reach the parts of the code that matter: complex units, component boundaries and shared files, scored 0–100.",
  snackRisk:
    "How far visible activity, commits and files touched, runs ahead of structural impact, scored 0–100. 60 or more marks snacking: easy work that is seen but changes little.",
  signal:
    "Where this person's impact is strongest: reducing complexity, shaping boundaries, spreading knowledge, relieving coordination, or enabling change.",
  snackingCandidates:
    "People whose visible activity runs well ahead of their structural impact: a snack risk of 60 or more.",

  // Hotspots, each dimension 0–100.
  hotspotScore:
    "How urgently this item needs attention, 0–100, combining its structural, change, coordination and knowledge risk.",
  hotspotPrimaryRisk: "The one of the four risks that scores highest for this item.",
  hotspotComplexity: "The McCabe complexity of the most complex unit in this item.",
  hotspotStructural: "Risk from the code itself: its size, its most complex unit, and any duplication. 0–100.",
  hotspotChange: "How often the item changes: its commit count, scored 0–100.",
  hotspotCoordination:
    "How much changing it involves other files and people: files changed with it in the same commits, and how many people change it. 0–100.",
  hotspotKnowledge:
    "Risk of knowledge held by too few people: one or two contributors on code that keeps changing. 0–100.",
  knowledgeLed: "Hotspots whose highest risk is knowledge held by too few people.",
  coordinationLed: "Hotspots whose highest risk is coordination: changes that pull in other files and people.",
  temporalLinks: "Files changed in the same commits as this one. Many links mean a change here tends to spread.",

  // Impact opportunities: what improving an item would gain, each 0–100.
  impactScore: "How much improving this item would gain, 0–100: its five impact dimensions, weighted about equally.",
  impactPrimaryDimension: "The dimension where improving this item would gain the most.",
  impactActivity: "How much visible activity the item attracts, scored 0–100.",
  impactGap: "How far visible activity runs ahead of structural impact. A wide gap is busy work with little leverage.",
  impactComplexity: "What cutting this item's complexity would gain: its structural risk. 0–100.",
  impactBoundaries:
    "What clarifying its boundaries would gain: how much its changes spread to other files or units. 0–100.",
  impactKnowledge: "What spreading knowledge of it would gain: how few people know it. 0–100.",
  impactCoordination:
    "What it would gain to change it without others: the files and people each change involves. 0–100.",
  impactChange: "What making it easier to change would gain: mostly how often it changes. 0–100.",

  impactOverall: "The repository's structural impact: the average of its five impact dimensions, 0–100.",

  // Units.
  mcCabe:
    "McCabe's cyclomatic complexity: the number of independent paths through a unit, one plus each branch and loop. Above 10 is hard to test; above 25 is very hard.",

  // Balanced coupling, each dimension 0–10 per component.
  couplingAverageRisk: "The mean systemic risk across components, 0–10.",
  couplingOverloaded: "Components with a systemic risk of 7.5 or more, out of 10.",
  couplingKnowledgeExposed: "Components changed by two people or fewer.",
  couplingRisk: "The component's systemic risk, 0–10: its overall load, raised when that load leans on one dimension.",
  couplingLoad:
    "How coupled the component is overall, 0–10: static, temporal and coordination coupling and knowledge risk, weighted.",
  couplingBalance:
    "How evenly the four dimensions share the load, 0–10. Low balance means one kind of coupling dominates.",
  couplingPrimaryDimension: "The dimension that scores highest for this component.",
  couplingStatic: "Dependencies in the code to and from other components, with the component's structural risk. 0–10.",
  couplingTemporal: "How often the component changes in the same commits as other components. 0–10.",
  couplingCoordination: "How many people the component shares with other components, with its coordination cost. 0–10.",
  couplingKnowledge: "Risk from too few people knowing the component. 0–10.",
  temporalPartners: "Other components changed in the same commits as this one.",
  contributorOverlap: "People who change this component and other components too.",

  // Team.
  knowledgeSignal:
    "A single-component specialist works in one component only; cross-context knowledge means work across five or more.",
  singleComponentSpecialists: "People who have worked in one component only.",
  crossComponentContributors: "People who have worked in three or more components.",
  lowBackup: "Components only one or two people have changed.",
  workingDays: "The weeks between the first and the latest commit, times five working days.",
  duplication:
    "The share of lines of code, blank lines and comments aside, in blocks of six or more lines that appear more than once.",
  rookies: "Active contributors whose first commit here was less than a year ago.",
  singleOwner: "Components only one person has changed. If they leave, nobody else knows the code.",
  unassignedFiles: "Files that no component's pattern matched, so they count towards no component.",

  // Goals and controls.
  tolerant: "Controls whose value is outside the desired range but still inside the tolerance around it.",
} as const satisfies Record<string, string>
