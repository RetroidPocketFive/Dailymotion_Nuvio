# Dailymotion + Videasy Nuvio Add-on

An independent Nuvio add-on that keeps the Dailymotion search catalogue and adds Videasy player choices for titles whose Nuvio stream request includes a TMDB ID.

## Current milestone

**Version 0.3.0 – Dailymotion + Videasy player links**

- Dailymotion catalogue search, metadata and official-page fallback remain available.
- For TMDB movie IDs, the add-on returns separate Videasy.org and Videasy.ws player choices.
- For TMDB series episode IDs, the add-on returns the documented Videasy.ws episode player choice.
- The add-on does not extract direct media files, bypass DRM, or defeat access controls.

## Player URL formats

| Provider | Movie | TV episode |
| --- | --- | --- |
| Videasy.org | `https://player.videasy.org/movie/{TMDB_ID}` | Not added; no verified TV URL format |
| Videasy.ws | `https://player.videasy.ws/embed/movie/{TMDB_ID}` | `https://player.videasy.ws/embed/tv/{TMDB_ID}/{SEASON}/{EPISODE}` |

The Videasy.org movie path follows the embed example supplied for this project. The Videasy.ws paths follow its published documentation. These are external player pages, not direct video streams.

## Add-on endpoints

After deployment, the manifest is:

```
https://YOUR-WORKER.workers.dev/manifest.json
```

Implemented endpoints:

- `/manifest.json`
- `/catalog/movie/dailymotion-search.json?search=This%20Country`
- `/meta/movie/dm_VIDEO_ID.json`
- `/stream/movie/dm_VIDEO_ID.json`
- `/stream/movie/tmdb:TMDB_ID.json`
- `/stream/series/tmdb:TMDB_ID:SEASON:EPISODE.json`

Nuvio URL-encodes colons in IDs; the Worker decodes them before parsing.

## Nuvio ID requirements

Nuvio's add-on protocol sends the media ID in the stream request. This version handles TMDB IDs in the form `tmdb:12345` for movies and `tmdb:12345:1:2` for a series episode.

If the title is requested using only an IMDb ID such as `tt0068646`, this version does not yet convert that IMDb ID to a TMDB ID. The add-on cannot read Nuvio's private metadata cache or reuse its configured TMDB API key.

## Testing

After deployment, test these example routes in a browser:

- `/stream/movie/tmdb:238.json` – returns Videasy.org and Videasy.ws options.
- `/stream/series/tmdb:1399:1:1.json` – returns the Videasy.ws episode option.
- `/stream/movie/dm_x73humo.json` – retains the Dailymotion page option.

For a real Nuvio test, open a title whose Nuvio ID is TMDB-prefixed and check whether both player options appear. Nuvio's handling of external player pages depends on the installed app version; this must be verified in the app.

## Deploy using an Android phone

1. Deploy the Worker from this repository or paste `worker.js` into the Cloudflare Worker editor.
2. Open the deployed `/manifest.json` URL and confirm the version.
3. In Nuvio, refresh or remove and re-add the add-on if it has cached the old manifest.
4. Open a TMDB-ID title and check the available source list.

## Limitations

- Dailymotion search depends on its public API and searchable catalogue.
- Videasy.org currently has a movie URL only, based on the supplied embed snippet.
- Videasy.ws has documented movie and TV episode URL patterns.
- Both Videasy entries are external player pages. Direct in-app playback is not guaranteed.
- IMDb-to-TMDB ID conversion is not implemented.
- Nuvio compatibility must be tested on the user's installed version.

## Project files

- `worker.js` – Cloudflare Worker and add-on endpoints.
- `wrangler.toml` – Cloudflare Worker configuration.
- `package.json` – local development scripts.

## Licence

MIT – see [LICENSE](LICENSE).
