/**
 * Championship standings calculator.
 *
 * Logic inspired by r3e-open-championship by pixeljetstream:
 * https://github.com/pixeljetstream/r3e-open-championship
 */

import {
  DEFAULT_POINTS_SYSTEM,
  type ParsedRace,
  type RaceDatabase,
  type RaceSlot,
} from "../types/raceResults";
import { getHumanDriverName, getSortedRaceSlots } from "./humanPlayerUtils";

/** Tells which championship entry a race slot belongs to. */
export type IdentifySlot = (slot: RaceSlot) => string;

/** Default identity: a driver keeps one entry even when changing car or livery. */
const byDriverName: IdentifySlot = (slot) => slot.driver;

/**
 * Identity for fields where every car keeps its livery all season.
 * RaceRoom reuses names such as "Guest Driver" on many liveries.
 */
export const byLivery: IdentifySlot = (slot) =>
  slot.liveryId === undefined ? slot.driver : `livery:${slot.liveryId}`;

/** Race position for an entry (1-based), or null if it did not finish. */
const racePositionOf = (
  race: ParsedRace,
  key: string,
  identify: IdentifySlot = byDriverName,
): number | null => {
  const sorted = getSortedRaceSlots(race.slots);
  const index = sorted.findIndex((s) => identify(s) === key);
  return index >= 0 && (sorted[index].totalTime || sorted[index].finishTime)
    ? index + 1
    : null;
};

/** Position points for a race, or null when the driver scored nothing (DNF/out of points). */
const racePoints = (
  position: number | null,
  pointsSystem: number[],
): number | null => {
  const base =
    position !== null && position <= pointsSystem.length
      ? pointsSystem[position - 1]
      : 0;
  return base === 0 ? null : base;
};

const numericPositions = (raceResults: (number | null)[]): number[] =>
  raceResults.filter((p): p is number => p !== null);

interface DriverPoints {
  points: number;
  positions: number[];
  races: number;
}

interface StandingsEntry {
  driver: string;
  vehicle: string;
  team: string;
  points: number;
  positions: number[];
}

/**
 * Simplified standings entry for championship winner calculation.
 */
export interface ChampionshipStanding {
  driver: string;
  points: number;
  positions: number[];
}

/**
 * Sorts an array of driver standings in-place by total points (descending),
 * with countback tiebreaker (most wins, then most 2nd places, etc.).
 */
const sortByPointsAndCountback = <
  T extends {
    key?: string;
    driver: string;
    points: number;
    positions: number[];
  },
>(
  entries: T[],
  maxPositions: number,
): T[] => {
  const keyOf = (entry: T): string => entry.key ?? entry.driver;
  const posCounts = new Map<string, Map<number, number>>();
  for (const d of entries) {
    const counts = new Map<number, number>();
    for (const p of d.positions) counts.set(p, (counts.get(p) || 0) + 1);
    posCounts.set(keyOf(d), counts);
  }

  return entries.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;

    const aCounts = posCounts.get(keyOf(a))!;
    const bCounts = posCounts.get(keyOf(b))!;
    for (let position = 1; position <= maxPositions; position++) {
      const diff = (bCounts.get(position) || 0) - (aCounts.get(position) || 0);
      if (diff !== 0) return diff;
    }

    return 0;
  });
};

export const calculateRacePoints = (
  race: ParsedRace,
  pointsSystem: number[] = DEFAULT_POINTS_SYSTEM.default,
): Map<string, number> => {
  const pointsMap = new Map<string, number>();

  // Sort by finish time
  const sorted = [...race.slots].sort((a, b) => {
    const timeA = parseTimeToSeconds(a.finishTime);
    const timeB = parseTimeToSeconds(b.finishTime);

    // DNF/DNS should be at the end
    if (!timeA && !timeB) return 0;
    if (!timeA) return 1;
    if (!timeB) return -1;

    return timeA - timeB;
  });

  // Assign points based on position
  sorted.forEach((slot, index) => {
    if (
      slot.finishTime &&
      slot.finishStatus !== "DNF" &&
      slot.finishStatus !== "DNS"
    ) {
      const points = pointsSystem[index] || 0;
      pointsMap.set(slot.driver, points);
    } else {
      pointsMap.set(slot.driver, 0);
    }
  });

  return pointsMap;
};

const parseTimeToSeconds = (timeStr: string | undefined): number | null => {
  if (!timeStr) return null;

  const parts = timeStr.split(":");
  let seconds = 0;

  if (parts.length === 3) {
    // H:M:S.ms
    seconds =
      Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  } else if (parts.length === 2) {
    // M:S.ms
    seconds = Number(parts[0]) * 60 + Number(parts[1]);
  } else {
    seconds = Number(timeStr);
  }

  return Number.isNaN(seconds) ? null : seconds;
};

export const buildStandings = (
  races: ParsedRace[],
  pointsSystem: number[] = DEFAULT_POINTS_SYSTEM.default,
): {
  drivers: StandingsEntry[];
  teams: Map<string, number>;
  vehicles: Map<string, number>;
} => {
  const driverStats = new Map<string, DriverPoints>();
  const driverInfo = new Map<string, { vehicle: string; team: string }>();
  const teamPoints = new Map<string, number>();
  const vehiclePoints = new Map<string, number>();

  // Process each race
  for (const race of races) {
    const racePoints = calculateRacePoints(race, pointsSystem);

    // Sort to get positions
    const sorted = [...race.slots].sort((a, b) => {
      const timeA = parseTimeToSeconds(a.finishTime);
      const timeB = parseTimeToSeconds(b.finishTime);
      if (!timeA && !timeB) return 0;
      if (!timeA) return 1;
      if (!timeB) return -1;
      return timeA - timeB;
    });

    sorted.forEach((slot, index) => {
      const driver = slot.driver;
      const points = racePoints.get(driver) || 0;
      const position = index + 1;

      // Update driver stats
      if (!driverStats.has(driver)) {
        driverStats.set(driver, { points: 0, positions: [], races: 0 });
        driverInfo.set(driver, { vehicle: slot.vehicle, team: slot.team });
      }

      const stats = driverStats.get(driver)!;
      stats.points += points;
      stats.positions.push(position);
      stats.races += 1;

      // Update team points
      if (slot.team) {
        teamPoints.set(slot.team, (teamPoints.get(slot.team) || 0) + points);
      }

      // Update vehicle points
      if (slot.vehicle) {
        vehiclePoints.set(
          slot.vehicle,
          (vehiclePoints.get(slot.vehicle) || 0) + points,
        );
      }
    });
  }

  // Build final standings
  const drivers: StandingsEntry[] = [];
  for (const [driver, stats] of driverStats) {
    const info = driverInfo.get(driver)!;
    drivers.push({
      driver,
      vehicle: info.vehicle,
      team: info.team,
      points: stats.points,
      positions: stats.positions,
    });
  }

  return {
    drivers: sortByPointsAndCountback(drivers, DEFAULT_POINTS_SYSTEM.default.length),
    teams: teamPoints,
    vehicles: vehiclePoints,
  };
};

export const getBestLapTimes = (
  races: ParsedRace[],
): Array<{ driver: string; time: string; track: string; vehicle: string }> => {
  const bestLaps: Array<{
    driver: string;
    time: string;
    track: string;
    vehicle: string;
    seconds: number;
  }> = [];

  for (const race of races) {
    for (const slot of race.slots) {
      if (slot.bestLap) {
        const seconds = parseTimeToSeconds(slot.bestLap);
        if (seconds && seconds > 0) {
          bestLaps.push({
            driver: slot.driver,
            time: slot.bestLap,
            track: race.trackname,
            vehicle: slot.vehicle,
            seconds,
          });
        }
      }
    }
  }

  // Sort by time
  bestLaps.sort((a, b) => a.seconds - b.seconds);

  return bestLaps.slice(0, 20).map((entry) => ({
    driver: entry.driver,
    time: entry.time,
    track: entry.track,
    vehicle: entry.vehicle,
  }));
};

export const getBestQualifyingTimes = (
  races: ParsedRace[],
): Array<{ driver: string; time: string; track: string; vehicle: string }> => {
  const bestQuals: Array<{
    driver: string;
    time: string;
    track: string;
    vehicle: string;
    seconds: number;
  }> = [];

  for (const race of races) {
    for (const slot of race.slots) {
      if (slot.qualTime) {
        const seconds = parseTimeToSeconds(slot.qualTime);
        if (seconds) {
          bestQuals.push({
            driver: slot.driver,
            time: slot.qualTime,
            track: race.trackname,
            vehicle: slot.vehicle,
            seconds,
          });
        }
      }
    }
  }

  // Sort by time
  bestQuals.sort((a, b) => a.seconds - b.seconds);

  return bestQuals.slice(0, 20).map((entry) => ({
    driver: entry.driver,
    time: entry.time,
    track: entry.track,
    vehicle: entry.vehicle,
  }));
};

export interface DriverStanding {
  /** Entry identity: the driver name, unless another one was requested. */
  key: string;
  position: number;
  driver: string;
  vehicle: string;
  vehicleId?: number;
  isHuman: boolean;
  team: string;
  points: number;
  /** Championship points penalty applied to this driver's total (0 when none). */
  pointsPenalty: number;
  raceResults: (number | null)[];
  racePoints: (number | null)[];
}

export const buildDriverStandings = (
  races: ParsedRace[],
  pointsSystem: number[],
  pointsPenalties: Record<string, number> = {},
  identify: IdentifySlot = byDriverName,
): DriverStanding[] => {
  const humanNames = new Set<string>();
  for (const race of races) {
    const human = getHumanDriverName(race);
    if (human) humanNames.add(human);
  }

  const info = new Map<
    string,
    {
      driver: string;
      vehicle: string;
      vehicleId?: number;
      team: string;
      raceResults: (number | null)[];
      racePoints: (number | null)[];
    }
  >();

  for (const race of races) {
    for (const slot of race.slots) {
      const key = identify(slot);
      if (!info.has(key)) {
        info.set(key, {
          driver: slot.driver,
          vehicle: slot.vehicle,
          vehicleId: slot.vehicleId,
          team: slot.team,
          raceResults: [],
          racePoints: [],
        });
      }
    }
  }

  races.forEach((race, raceIdx) => {
    info.forEach((data, key) => {
      const position = racePositionOf(race, key, identify);
      data.raceResults[raceIdx] = position;
      data.racePoints[raceIdx] = racePoints(position, pointsSystem);
    });
  });

  const standings: DriverStanding[] = [];
  info.forEach((data, key) => {
    const { driver } = data;
    const penalty = pointsPenalties[driver] ?? 0;
    const earned = data.racePoints.reduce<number>((sum, p) => sum + (p || 0), 0);
    standings.push({
      key,
      position: 0,
      driver,
      vehicle: data.vehicle,
      vehicleId: data.vehicleId,
      team: data.team,
      isHuman: humanNames.has(driver),
      // Championship points penalty is deducted from the season total, not a single race.
      points: earned - penalty,
      pointsPenalty: penalty,
      raceResults: data.raceResults,
      racePoints: data.racePoints,
    });
  });

  const sorted = sortByPointsAndCountback(
    standings.map((s) => ({ ...s, positions: numericPositions(s.raceResults) })),
    pointsSystem.length,
  );
  sorted.forEach((s, i) => (s.position = i + 1));
  return sorted.map(({ positions: _omit, ...rest }) => rest);
};

/**
 * Calculate championship standings from race results.
 * Returns sorted standings with points and positions for each driver.
 * Delegates to buildDriverStandings for consistent position/points calculation.
 *
 * @param races - Array of ParsedRace objects
 * @param pointsSystem - Points awarded per position (defaults to F1 system)
 * @returns Array of standings sorted by championship position
 *
 * @example
 * const standings = calculateChampionshipStandings(races);
 * const winner = standings[0]; // Championship winner
 */
export const calculateChampionshipStandings = (
  races: ParsedRace[],
  pointsSystem: number[] = DEFAULT_POINTS_SYSTEM.default,
  pointsPenalties: Record<string, number> = {},
): ChampionshipStanding[] =>
  buildDriverStandings(races, pointsSystem, pointsPenalties).map((s) => ({
    driver: s.driver,
    points: s.points,
    positions: s.raceResults.filter((p): p is number => p !== null),
  }));

export interface TeamStanding {
  position: number;
  team: string;
  entries: number;
  points: number;
  racePoints: (number | null)[];
}

export const buildTeamStandings = (
  races: ParsedRace[],
  pointsSystem: number[],
): TeamStanding[] => {
  const map = new Map<
    string,
    { entries: Set<string>; racePoints: (number | null)[] }
  >();

  races.forEach((race, raceIdx) => {
    const perTeam = new Map<string, number>();
    for (const slot of race.slots) {
      const team = slot.team || "No Team";
      if (!map.has(team)) map.set(team, { entries: new Set(), racePoints: [] });
      map.get(team)!.entries.add(slot.driver);

      const position = racePositionOf(race, slot.driver);
      const net = racePoints(position, pointsSystem);
      if (net !== null) perTeam.set(team, (perTeam.get(team) || 0) + net);
    }
    map.forEach((data, team) => {
      data.racePoints[raceIdx] = perTeam.has(team) ? perTeam.get(team)! : null;
    });
  });

  const standings: TeamStanding[] = [];
  map.forEach((data, team) => {
    standings.push({
      position: 0,
      team,
      entries: data.entries.size,
      points: data.racePoints.reduce<number>((sum, p) => sum + (p || 0), 0),
      racePoints: data.racePoints,
    });
  });

  standings.sort((a, b) => b.points - a.points);
  standings.forEach((s, i) => (s.position = i + 1));
  return standings;
};

export interface VehicleStanding {
  position: number;
  vehicle: string;
  vehicleId?: number;
  entries: number;
  points: number;
  racePoints: (number | null)[];
}

export const buildVehicleStandings = (
  races: ParsedRace[],
  pointsSystem: number[],
): VehicleStanding[] => {
  const map = new Map<
    string,
    { vehicleId?: number; entries: Set<string>; racePoints: (number | null)[] }
  >();

  races.forEach((race, raceIdx) => {
    const perVehicle = new Map<string, number>();
    for (const slot of race.slots) {
      const vehicle = slot.vehicle;
      if (!map.has(vehicle)) {
        map.set(vehicle, {
          vehicleId: slot.vehicleId,
          entries: new Set(),
          racePoints: [],
        });
      }
      map.get(vehicle)!.entries.add(slot.driver);

      const position = racePositionOf(race, slot.driver);
      const net = racePoints(position, pointsSystem);
      if (net !== null) perVehicle.set(vehicle, (perVehicle.get(vehicle) || 0) + net);
    }
    map.forEach((data, vehicle) => {
      data.racePoints[raceIdx] = perVehicle.has(vehicle)
        ? perVehicle.get(vehicle)!
        : null;
    });
  });

  const standings: VehicleStanding[] = [];
  map.forEach((data, vehicle) => {
    standings.push({
      position: 0,
      vehicle,
      vehicleId: data.vehicleId,
      entries: data.entries.size,
      points: data.racePoints.reduce<number>((sum, p) => sum + (p || 0), 0),
      racePoints: data.racePoints,
    });
  });

  standings.sort((a, b) => b.points - a.points);
  standings.forEach((s, i) => (s.position = i + 1));
  return standings;
};

export const buildRaceDatabase = (
  races: ParsedRace[],
  description: string = "",
): RaceDatabase => {
  return {
    description,
    races,
  };
};
