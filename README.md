# Dailymotion + Videasy.ws + BingeAPI + BingeAPI Nuvio Add-on

An independent Nuvio add-on that keeps the Dailymotion search catalogue and adds external player choices for titles whose Nuvio stream request includes TMDB or IMDb IDs.

## Current milestone

**Version 0.3.2 – Dailymotion + Videasy.ws + BingeAPI player links**

- Dailymotion catalogue search, metadata and official-page fallback remain available.
- For TMDB and IMDb movie IDs, the add-on returns Videasy.ws and BingeAPI player choices.
- For TMDB and IMDb series episode IDs, the add-on returns Videasy.ws and BingeAPI episode player choices.
- The add-on does not extract direct media files, bypass DRM, or defeat access controls.

## Player URL formats

| Provider | Movie | TV episode |
| --- | --- | --- |
| Videasy.org | `https://player.videasy.org/movie/{TMDB_ID}` | Not added; no verified TV URL format |
| Videasy.ws | `https://player.videasy.ws/embed/movie/{ID}` | `https://player.videasy.ws/embed/tv/{ID}/{SEASON}/{EPISODE}` |\n| BingeAPI | `https://bingeapi.st/embed/movie/{ID}` | `https://bingeapi.st/embed/tv/{ID}/{SEASON}/{EPISODE}` |

Videasy.ws and BingeAPI document support for TMDB and IMDb IDs. BingeAPI uses the `bingeapi.st` player host linked from `bingeapi.com`. These are external player pages, not direct video streams.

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

Nuvio's add-on protocol sends the media ID in the stream request. This version handles TMDB IDs in the form `tmdb:12345` for movies and `tmdb:12345:1:2` for a series episode. It also passes IMDb IDs such as `tt0068646` directly to Videasy.ws and BingeAPI, which document support for IMDb IDs. 

The add-on does not convert IMDb IDs to TMDB IDs and cannot read Nuvio's private metadata cache or reuse its configured TMDB API key.

## Testing

After deployment, test these example routes in a browser:

- `/stream/movie/tmdb:238.json` – returns the Videasy.ws and BingeAPI options.
- `/stream/series/tmdb:1399:1:1.json` – returns the Videasy.ws and BingeAPI episode options.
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
- Videasy.ws and BingeAPI have documented movie and TV episode URL patterns.
- Videasy.ws and BingeAPI are external player pages. Direct in-app playback is not guaranteed.
- IMDb-to-TMDB ID conversion is not implemented.
- Nuvio compatibility must be tested on the user's installed version.

## Project files

- `worker.js` – Cloudflare Worker and add-on endpoints.
- `wrangler.toml` – Cloudflare Worker configuration.
- `package.json` – local development scripts.

## Licence

MIT – see [LICENSE](LICENSE).
