import { describe, expect, it } from "vitest";
import type { RaceRoomData } from "../types/gameData";
import { parseResultFiles, parseResultText } from "./raceResultParser";

const gameData: RaceRoomData = {
  classes: { "14240": { Id: 14240, Name: "Renault Clio Cup" } },
  cars: { "14164": { Name: "Renault Clio Cup", Class: 14240 } },
  tracks: {
    "262": {
      Id: 262,
      Name: "RaceRoom Raceway",
      layouts: [{ Id: 263, Name: "Grand Prix" }],
    },
  },
};

const driver = (name: string, liveryId: number, place: number) => ({
  name,
  userId: 0,
  countryId: 0,
  carId: 14164,
  liveryId,
  teamId: 0,
  penaltyKg: 0,
  totalLaps: 10,
  lapDistanceTravelledCm: 0,
  laps: [],
  qualTimeMs: 90_000,
  bestLapTimeMs: 91_000,
  raceTimeMs: 900_000 + place * 1000,
  place,
});

const resultText = JSON.stringify({
  header: { game: "RaceRoom", version: "1", time: "2026/12/25 21:00:00" },
  event: { trackId: 262, layoutId: 263 },
  drivers: [driver("Guest Driver", 101, 1), driver("Guest Driver", 102, 2)],
});

describe("parseResultText", () => {
  it("keeps the livery of every car", () => {
    const races = parseResultText("Race1.txt", resultText, gameData);
    expect(races?.[0].slots.map((slot) => slot.liveryId)).toEqual([101, 102]);
  });

  it("records the file name and resolves track and class", () => {
    const race = parseResultText("Race1.txt", resultText, gameData)?.[0];
    expect(race).toMatchObject({
      filename: "Race1.txt",
      trackid: 263,
      trackname: "RaceRoom Raceway - Grand Prix",
    });
    expect(race?.slots[0].classId).toBe(14240);
  });

  it("accepts a file that starts with a byte order mark", () => {
    expect(parseResultText("Race1.txt", `\uFEFF${resultText}`, gameData)).toHaveLength(1);
  });

  it.each([
    ["unsupported extension", "Race1.xml", resultText],
    ["text that is not JSON", "Race1.txt", "hello"],
    ["half-written JSON", "Race1.txt", resultText.slice(0, 80)],
    ["JSON of another kind", "Race1.txt", "{}"],
  ])("returns null for %s", (_case, fileName, text) => {
    expect(parseResultText(fileName, text, gameData)).toBeNull();
  });
});

describe("parseResultFiles", () => {
  it("still parses files picked in the page", async () => {
    const files = [new File([resultText], "Race1.txt"), new File(["nope"], "Race2.txt")];
    const races = await parseResultFiles(files, gameData);
    expect(races.map((race) => race.filename)).toEqual(["Race1.txt"]);
  });
});
