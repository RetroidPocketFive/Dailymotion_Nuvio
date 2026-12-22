# Dailymotion Nuvio Add-on

An independent prototype for searching public Dailymotion videos from Nuvio using the Stremio-compatible add-on protocol.

## Current milestone

**Version 0.1 – search prototype**

- Provides a searchable Dailymotion catalogue.
- Returns video titles, thumbnails, descriptions, uploader names, duration and view counts where available.
- Provides metadata for individual results.
- Returns an **external Dailymotion page link** for each result.

This first version does not extract direct media streams or bypass Dailymotion restrictions. Playback inside Nuvio is not yet confirmed; the external link is a safe fallback.

## Project files

- `worker.js` – Cloudflare Worker implementing the add-on endpoints.
- `wrangler.toml` – Cloudflare Worker configuration.
- `package.json` – local development scripts.

## Add-on endpoints

After deployment, the manifest is:

```
https://YOUR-WORKER.workers.dev/manifest.json
```

The add-on implements:

- `/manifest.json`
- `/catalog/movie/dailymotion-search.json?search=This%20Country`
- `/meta/movie/dm_VIDEO_ID.json`
- `/stream/movie/dm_VIDEO_ID.json`

## Deploy using an Android phone

1. Sign in to Cloudflare and create a Workers application.
2. Choose the option to create a Worker from an existing GitHub repository, if offered, and select this repository. If Git integration is unavailable, create a Worker and paste the contents of `worker.js` into its editor.
3. Deploy the Worker.
4. Open the deployed `/manifest.json` URL in your browser. It should show the add-on manifest.
5. Once Nuvio's add-on installer is confirmed to accept Stremio manifest URLs, try adding that manifest URL.

Cloudflare's dashboard labels can change. No API key is currently configured in this prototype.

## Important limitations

- Dailymotion's public API availability and response format can change. The search endpoint must be tested after deployment.
- Results depend on what Dailymotion makes publicly searchable and available in your region.
- Some videos may be private, removed, age-restricted or region-restricted.
- The prototype does not download videos, bypass DRM, or defeat access controls.
- Nuvio 1.0.1 (160) compatibility and in-app playback have not yet been verified.

## Test search terms

Start with `This Country`, then try a specific episode title. Check that results appear and open the correct Dailymotion page.

## Licence

MIT – see [LICENSE](LICENSE).
