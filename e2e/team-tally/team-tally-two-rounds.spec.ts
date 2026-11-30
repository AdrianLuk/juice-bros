import { expect, test, type Locator, type Page } from "@playwright/test";

import { deleteTeamEventOrganizer, playMatchup, seedTeamEvent } from "../support/team-tally.ts";

/**
 * Team Tally: two opening rounds and one-Round Flights (issue #747).
 *
 *   - the setup form takes a second round (it starts from a rotation that
 *     repeats no first-round pairing) and a one-Round Flight, and the Brief
 *     prints the second round on the first round's courts;
 *   - on the night a Score Link moves to its Team's second round Matchup once its
 *     own first round Matchup is done, the Flights wait for both rounds, and a
 *     one-Round Flight shows one Round.
 *
 * Names are PPA Tour pros: this repo is public.
 */

const ORGANIZER_EMAIL = `team-tally-two-rounds-${Date.now()}@example.com`;
const ORGANIZER_PASSWORD = "pickleball123";

const TEAMS = [
  { captain: "Ben Johns", slots: ["Anna Leigh Waters", "Collin Johns", "Anna Bright"], nickname: "Golden Set", court: "16" },
  { captain: "Federico Staksrud", slots: ["Catherine Parenteau", "Andrei Daescu", "Jorja Johnson"], nickname: "", court: "19" },
  { captain: "Hayden Patriquin", slots: ["Tyra Black", "Gabriel Tardio", "Lea Jansen"], nickname: "Kitchen Kings", court: "17" },
  { captain: "Christian Alshon", slots: ["Jessie Irvine", "JW Johnson", "Kaitlyn Christian"], nickname: "", court: "18" },
];

/** 60-49 to the red side, four Games to two. */
const RED_WINS: [number, number][] = [
  [11, 8],
  [11, 9],
  [7, 11],
  [11, 6],
  [9, 11],
  [11, 4],
];

/** Fills a controlled field until the value holds, in case hydration wiped it. */
async function fillUntilSet(field: Locator, value: string): Promise<void> {
  await expect(async () => {
    await field.fill(value);
    await expect(field).toHaveValue(value, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
}

async function fillTeam(page: Page, legend: string, team: (typeof TEAMS)[number]) {
  const group = page.getByRole("group", { name: legend });
  await fillUntilSet(group.getByLabel("Captain"), team.captain);
  await fillUntilSet(group.getByLabel("Player A"), team.slots[0]);
  await fillUntilSet(group.getByLabel("Player B"), team.slots[1]);
  await fillUntilSet(group.getByLabel("Player C"), team.slots[2]);
  if (team.nickname) await fillUntilSet(group.getByLabel("Nickname"), team.nickname);
  await fillUntilSet(group.getByLabel("Home court"), team.court);
}

test("an Organizer sets up two opening rounds and one-Round Flights, and the Brief prints the second round", async ({ page }) => {
  await page.goto("/tools/team-tally/sign-in");
  await page.getByRole("button", { name: "Create an account with a password" }).click();
  await page.getByLabel("Email").fill(ORGANIZER_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ORGANIZER_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your Team Events" })).toBeVisible();
  await page.getByRole("link", { name: "New Team Event" }).click();

  await fillUntilSet(page.getByLabel("Name of the night"), "Two Rounds Night");
  await fillTeam(page, "Match 1, team 1", TEAMS[0]);
  await fillTeam(page, "Match 1, team 2", TEAMS[1]);
  await fillTeam(page, "Match 2, team 1", TEAMS[2]);
  await fillTeam(page, "Match 2, team 2", TEAMS[3]);

  await page.getByLabel("Before the Flights").selectOption("2");
  // The second round starts from a rotation: no first-round pairing repeats.
  const match3Red = page.getByLabel("Match 3, team 1");
  await expect(match3Red.locator("option:checked")).toHaveText("Golden Set");
  await expect(page.getByLabel("Match 3, team 2").locator("option:checked")).toHaveText("Team Christian Alshon");
  await expect(page.getByText("Courts 16 & 19").last()).toBeVisible();

  // A rematch is refused on save, naming the two Teams.
  await page.getByLabel("Match 3, team 2").selectOption({ label: "Team Federico Staksrud" });
  await page.getByLabel("Match 4, team 2").selectOption({ label: "Team Christian Alshon" });
  await page.getByRole("button", { name: "Save and write the brief" }).click();
  await expect(page.getByText("Team Ben Johns and Team Federico Staksrud already play each other in the first round.")).toBeVisible();

  await page.getByLabel("Match 3, team 2").selectOption({ label: "Kitchen Kings" });
  await page.getByLabel("Match 4, team 1").selectOption({ label: "Team Federico Staksrud" });
  await page.getByLabel("Each Flight").selectOption("1");
  await page.getByRole("button", { name: "Save and write the brief" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Two Rounds Night" })).toBeVisible();
  const brief = page.getByLabel("The brief");
  await expect(brief).toContainText("🔁 SECOND ROUND");
  await expect(brief).toContainText("🏓 MATCH 3 — Courts 16 & 19");
  await expect(brief).toContainText("🏓 MATCH 4 — Courts 17 & 18");
  await expect(brief).toContainText("After both rounds' team scores are totaled:");
  await expect(brief).toContainText("a single round decides each flight");
});

test("a Score Link moves to second round once its first round is done, and the one-Round Flights wait for both rounds", async ({ browser }) => {
  const night = await seedTeamEvent("Two Rounds Night", undefined, {
    secondRound: [
      { red: 0, blue: 2 },
      { red: 1, blue: 3 },
    ],
    flightRounds: 1,
  });
  try {
    await playMatchup(night, { opening: 1 }, RED_WINS, { done: true });

    const ben = await (await browser.newContext()).newPage();
    await ben.goto(`/tools/team-tally/score/${night.scoreTokens[0]}`);
    // Ben's first round is done, so his Score Link is on Match 3 against Kitchen Kings, on Match 1's courts.
    const live = ben.getByRole("region", { name: "Round 1, live" });
    await expect(live).toBeVisible();
    await expect(ben.getByRole("table", { name: "Match 3 · Courts 16 & 19" })).toBeVisible();
    await expect(ben.getByRole("region", { name: "Your opening Matchup" }).getByRole("table", { name: "Match 1 · Courts 16 & 19" })).toBeVisible();

    await playMatchup(night, { opening: 2 }, RED_WINS, { done: true });
    await playMatchup(night, { opening: 3 }, RED_WINS, { done: true });
    // Three of four done: the Flights wait for the last second round Matchup.
    await ben.reload();
    await expect(ben.getByRole("region", { name: "Your Flight" })).toHaveCount(0);

    await playMatchup(night, { opening: 4 }, RED_WINS, { done: true });
    await expect(ben.getByRole("region", { name: "Your Flight" })).toBeVisible({ timeout: 15_000 });
    const flight = ben.getByRole("table", { name: /^Flight A · Courts 16 & 19$/ });
    await expect(flight).toBeVisible();
    await expect(flight.getByRole("columnheader", { name: "R1" })).toBeVisible();
    await expect(flight.getByRole("columnheader", { name: "R2" })).toHaveCount(0);
    await expect(ben.getByRole("region", { name: "Round 1, live" })).toBeVisible();
    await expect(ben.getByRole("heading", { name: /^Round 2/ })).toHaveCount(0);
  } finally {
    await deleteTeamEventOrganizer(night);
  }
});
