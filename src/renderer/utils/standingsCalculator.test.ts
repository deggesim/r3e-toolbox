import { describe, expect, it } from "vitest";
import type { ParsedRace, RaceSlot } from "../types/raceResults";
import { buildDriverStandings, byLivery } from "./standingsCalculator";

const POINTS = [25, 18, 15];

const slot = (driver: string, liveryId: number | undefined, seconds: number): RaceSlot => ({
  driver,
  liveryId,
  team: "Team",
  vehicle: "Car",
  totalLaps: 10,
  totalTime: `15:${seconds}.000`,
  finishStatus: "Finished",
});

const race = (...slots: RaceSlot[]): ParsedRace => ({
  trackname: "Track",
  trackid: 1,
  timestring: "",
  ruleset: "default",
  slots,
});

const summary = (standings: ReturnType<typeof buildDriverStandings>) =>
  standings.map(({ key, driver, points }) => [key, driver, points]);

describe("buildDriverStandings", () => {
  it("groups by driver name by default, even when the livery changes", () => {
    const races = [
      race(slot("Ann", 1, 10), slot("Bob", 2, 20)),
      race(slot("Ann", 7, 10), slot("Bob", 2, 20)),
    ];
    expect(summary(buildDriverStandings(races, POINTS))).toEqual([
      ["Ann", "Ann", 50],
      ["Bob", "Bob", 36],
    ]);
  });

  it("keeps drivers with the same name apart when grouping by livery", () => {
    const races = [
      race(slot("Guest Driver", 1, 10), slot("Guest Driver", 2, 20), slot("Ann", 3, 30)),
    ];
    expect(summary(buildDriverStandings(races, POINTS, {}, byLivery))).toEqual([
      ["livery:1", "Guest Driver", 25],
      ["livery:2", "Guest Driver", 18],
      ["livery:3", "Ann", 15],
    ]);
  });

  it("uses the same identity to break ties by best results", () => {
    const races = [
      race(slot("Guest Driver", 2, 20), slot("Guest Driver", 1, 10)),
      race(slot("Ann", 3, 10), slot("Bob", 4, 20), slot("Guest Driver", 2, 30)),
    ];
    const order = buildDriverStandings(races, [3, 2, 1], {}, byLivery);
    const position = (key: string) => order.findIndex((s) => s.key === key);

    // Both have 3 points: livery 1 with a win, livery 2 with a second and a third place.
    expect(order.filter((s) => s.driver === "Guest Driver").map((s) => s.points)).toEqual([3, 3]);
    expect(position("livery:1")).toBeLessThan(position("livery:2"));
  });

  it("falls back to the name for races saved before liveries were stored", () => {
    const races = [race(slot("Ann", undefined, 10), slot("Bob", undefined, 20))];
    expect(buildDriverStandings(races, POINTS, {}, byLivery).map((s) => s.key)).toEqual(["Ann", "Bob"]);
  });

  it("applies points penalties by driver name", () => {
    const [first] = buildDriverStandings([race(slot("Ann", 1, 10))], POINTS, { Ann: 5 });
    expect(first).toMatchObject({ points: 20, pointsPenalty: 5 });
  });
});
