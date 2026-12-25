import type { RaceRoomData } from "../types/gameData";
import type {
  ParsedRace,
  RaceResult,
  RaceResultDriver,
  RaceSlot,
} from "../types/raceResults";

interface TrackInfo {
  layoutId: number;
  name: string;
}

export const formatTime = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) {
    return `${h}:${m}:${s.toFixed(3)}`;
  }
  return `${m}:${s.toFixed(3)}`;
};

export const millisecondsToTime = (ms: number): string => {
  return formatTime(ms / 1000);
};

const resolveRaceTimeMs = (driver: RaceResultDriver): number | undefined => {
  if (typeof driver.raceTimeMs === "number" && driver.raceTimeMs > 0) {
    return driver.raceTimeMs;
  }

  if (!Array.isArray(driver.laps) || driver.laps.length === 0) {
    return undefined;
  }

  const validLapTimes = driver.laps
    .map((lap) => lap.lapTimeMs)
    .filter((lapTimeMs) => Number.isFinite(lapTimeMs) && lapTimeMs > 0);

  if (validLapTimes.length === 0) {
    return undefined;
  }

  return validLapTimes.reduce((total, lapTimeMs) => total + lapTimeMs, 0);
};

const resolveFinishStatus = (driver: RaceResultDriver): string => {
  const lapsInArray = Array.isArray(driver.laps) ? driver.laps.length : 0;
  const hasCompletedLaps = (driver.totalLaps ?? 0) > 0 || lapsInArray > 0;

  if (!hasCompletedLaps) {
    return "DNS";
  }

  if (typeof driver.place === "number" && driver.place > 0) {
    return "Finished";
  }

  return "DNF";
};

export const resolveClassInfo = (
  vehicleId: number | undefined,
  gameData: RaceRoomData,
): { classId?: number; className?: string } => {
  if (!vehicleId || !gameData.cars) return {};
  const car = gameData.cars[String(vehicleId)];
  if (!car?.Class) return {};
  const classId = car.Class;
  const classData = gameData.classes?.[String(classId)];
  const className = classData?.Name;
  return { classId, className };
};

export const resolveVehicleName = (
  vehicleId: number | undefined,
  gameData: RaceRoomData,
): string | undefined => {
  if (!vehicleId || !gameData.cars) return undefined;
  const car = gameData.cars[String(vehicleId)];
  return car?.Name;
};

export const buildTrackLookup = (
  data: RaceRoomData,
): {
  byName: Map<string, TrackInfo>;
  byId: Map<number, TrackInfo>;
} => {
  const byName = new Map<string, TrackInfo>();
  const byId = new Map<number, TrackInfo>();

  for (const track of Object.values(data.tracks)) {
    for (const layout of track.layouts) {
      const name = `${track.Name}${layout.Name ? " - " + layout.Name : ""}`;
      const info: TrackInfo = { layoutId: layout.Id, name };
      byName.set(name.toLowerCase(), info);
      byId.set(layout.Id, info);
    }
  }

  return { byName, byId };
};

const findTrack = (
  trackName: string | undefined,
  layoutName: string | undefined,
  layoutId: number | undefined,
  trackLookup: Map<string, TrackInfo>,
  trackById: Map<number, TrackInfo>,
): TrackInfo | undefined => {
  if (layoutId) {
    return trackById.get(layoutId);
  }

  if (trackName) {
    const fullName = layoutName ? `${trackName} - ${layoutName}` : trackName;
    return trackLookup.get(fullName.toLowerCase());
  }

  return undefined;
};

const buildSinglePlayerRaceSlot = (
  driver: RaceResultDriver,
  gameData: RaceRoomData,
): RaceSlot => {
  const raceTimeMs = resolveRaceTimeMs(driver);
  const totalTime = raceTimeMs ? millisecondsToTime(raceTimeMs) : undefined;
  const bestLap =
    typeof driver.bestLapTimeMs === "number" && driver.bestLapTimeMs > 0
      ? millisecondsToTime(driver.bestLapTimeMs)
      : undefined;
  const qualTime =
    typeof driver.qualTimeMs === "number" && driver.qualTimeMs > 0
      ? millisecondsToTime(driver.qualTimeMs)
      : undefined;
  const finishStatus = resolveFinishStatus(driver);

  // Resolve team name from teamId if available
  let teamName = "";
  if (driver.teamId && gameData.teams) {
    const team = gameData.teams[String(driver.teamId)];
    teamName = team?.Name || "";
  }
  // Fallback to driver name if team is still empty
  if (!teamName) {
    teamName = driver.name;
  }

  const vehicleId = driver.carId || undefined;
  const { classId, className } = resolveClassInfo(vehicleId, gameData);
  const vehicleName =
    resolveVehicleName(vehicleId, gameData) ||
    (vehicleId ? String(vehicleId) : "");

  const rawUserId = driver.userId ?? undefined;
  const isStringUserId = typeof rawUserId === "string";
  const isNumberUserId = typeof rawUserId === "number";
  let userId: number | undefined;
  if (isStringUserId) {
    userId = Number(rawUserId);
  } else if (isNumberUserId) {
    userId = rawUserId;
  } else {
    userId = undefined;
  }

  return {
    driver: driver.name,
    vehicle: vehicleName,
    vehicleId: vehicleId,
    liveryId: driver.liveryId || undefined,
    userId: Number.isFinite(userId) ? userId : undefined,
    className: className,
    classId: classId,
    team: teamName,
    finishTime: totalTime,
    totalTime: totalTime,
    bestLap: bestLap,
    qualTime: qualTime,
    finishStatus,
    position: driver.place,
    totalLaps: driver.totalLaps ?? undefined,
  };
};

const parseSinglePlayerResult = (
  json: RaceResult,
  gameData: RaceRoomData,
  ruleset: string,
): ParsedRace | null => {
  const { byName: trackLookup, byId: trackById } = buildTrackLookup(gameData);

  const trackInfo = findTrack(
    json.event.track,
    json.event.layout,
    json.event.layoutId,
    trackLookup,
    trackById,
  );

  if (!trackInfo) {
    console.warn("Track not found:", json.event);
    return null;
  }

  const timestring = json.header.time;
  const slots: RaceSlot[] = json.drivers.map((driver) =>
    buildSinglePlayerRaceSlot(driver, gameData),
  );

  return {
    trackname: trackInfo.name,
    trackid: trackInfo.layoutId,
    timestring,
    slots,
    ruleset,
  };
};

/**
 * Parses the text of a RaceRoom result file.
 * Returns null when the file is not a result or its track is unknown.
 */
export const parseResultText = (
  fileName: string,
  text: string,
  gameData: RaceRoomData,
  ruleset: string = "default",
): ParsedRace[] | null => {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext !== "json" && ext !== "txt") {
    console.warn(`Skipping file with unsupported extension: ${fileName}`);
    return null;
  }

  // trim() also removes a byte order mark, which JSON.parse rejects
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    console.warn(`File doesn't appear to be JSON: ${fileName}`);
    return null;
  }

  try {
    const json: unknown = JSON.parse(trimmed);

    // The result format is always the single-player JSON shape.
    if (
      typeof json === "object" &&
      json !== null &&
      "header" in json &&
      "drivers" in json
    ) {
      const race = parseSinglePlayerResult(
        json as RaceResult,
        gameData,
        ruleset,
      );
      return race ? [{ ...race, filename: fileName }] : null;
    }

    console.warn(`Unknown or unsupported result format in ${fileName}`);
    return null;
  } catch (error) {
    console.warn(
      `Failed to parse result file: ${fileName}`,
      error instanceof Error ? error.message : "",
    );
    return null;
  }
};

export const parseResultFiles = async (
  files: File[],
  gameData: RaceRoomData,
  ruleset: string = "default",
): Promise<ParsedRace[]> => {
  const allRaces: ParsedRace[] = [];

  for (const file of files) {
    try {
      const races = parseResultText(
        file.name,
        await file.text(),
        gameData,
        ruleset,
      );
      if (races) allRaces.push(...races);
    } catch (error) {
      console.error(
        `Error reading result file: ${file.name}`,
        error instanceof Error ? error.message : "",
      );
    }
  }

  return allRaces;
};
