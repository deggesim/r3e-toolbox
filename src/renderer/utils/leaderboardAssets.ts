import type { LeaderboardAssets, RaceRoomData } from "../types/gameData";
import { buildTrackLookup } from "./raceResultParser";

// Resolves any game content id (car, track layout, ...) to its image on the RaceRoom CDN
const getIconUrl = (id: string): string =>
  `https://game.raceroom.com/store/image_redirect?id=${id}&size=thumb`;

/**
 * Builds the car and track icon list from the local game data.
 * Track names come from buildTrackLookup so they match ParsedRace.trackname.
 */
export const buildLeaderboardAssets = (
  gameData: RaceRoomData,
): LeaderboardAssets => {
  const cars = Object.entries(gameData.cars ?? {}).map(([id, car]) => ({
    id,
    name: car.Name ?? id,
    iconUrl: getIconUrl(id),
  }));

  const tracks = Array.from(
    buildTrackLookup(gameData).byId.values(),
    ({ layoutId, name }) => ({
      id: String(layoutId),
      name,
      iconUrl: getIconUrl(String(layoutId)),
    }),
  );

  return {
    fetchedAt: new Date().toISOString(),
    cars: cars.sort((a, b) => a.name.localeCompare(b.name)),
    tracks: tracks.sort((a, b) => a.name.localeCompare(b.name)),
  };
};
