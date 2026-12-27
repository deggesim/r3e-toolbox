## Leaderboard Assets Caching System

### Data Flow

1. **User clicks "Load icons"** in Build Results Database → `buildLeaderboardAssets(gameData)` lists every car and track layout. No page is downloaded or parsed.
2. **Icon URL** → `https://game.raceroom.com/store/image_redirect?id=<car or layout id>&size=thumb`, which redirects to the RaceRoom CDN. A few ids have no image and return 404.
3. **Storage** → `setAssets()` persists the list (electron-store in Electron, localStorage on the web).
4. **Consumers** read `useLeaderboardAssetsStore((state) => state.assets)`. Cars are matched by id, tracks by name (`Track - Layout`, same as `ParsedRace.trackname`).

"Load icons" always rebuilds the list; "Clear cache" (`clearAssets()`) empties it.

### Storage Format

```json
{
  "r3e-toolbox-leaderboard-assets": {
    "state": {
      "assets": {
        "fetchedAt": "2026-01-23T14:30:45.123Z",
        "cars": [{ "id": "252", "name": "Aquila CR1 Sports GT", "iconUrl": "https://..." }],
        "tracks": [{ "id": "263", "name": "RaceRoom Raceway - Grand Prix", "iconUrl": "https://..." }]
      }
    },
    "version": 1
  }
}
```

---

**Ultimo aggiornamento**: 6 Marzo 2026 | **Versione**: 1.5.0
