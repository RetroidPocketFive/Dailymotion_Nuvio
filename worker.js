const ADDON_ID = "community.dailymotion.nuvio";
const ADDON_VERSION = "0.1.0";
const API_BASE = "https://api.dailymotion.com";

const MANIFEST = {
  id: ADDON_ID,
  version: ADDON_VERSION,
  name: "Dailymotion Search",
  description: "Search public Dailymotion videos. Playback currently opens the official Dailymotion page.",
  resources: ["catalog", "meta", "stream"],
  types: ["movie"],
  idPrefixes: ["dm_"],
  catalogs: [
    {
      type: "movie",
      id: "dailymotion-search",
      name: "Dailymotion",
      extra: [{ name: "search", isRequired: true }]
    }
  ],
  behaviorHints: {
    configurable: false,
    configurationRequired: false
  }
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "Content-Type"
    }
  });
}

function cleanText(value, maxLength = 500) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function videoIdFromMetaId(id) {
  if (typeof id !== "string" || !id.startsWith("dm_")) return null;
  const videoId = id.slice(3);
  return /^[a-zA-Z0-9]+$/.test(videoId) ? videoId : null;
}

function durationLabel(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "";
  const mins = Math.floor(value / 60);
  const secs = Math.floor(value % 60);
  return mins + ":" + String(secs).padStart(2, "0");
}

async function getVideo(videoId) {
  const fields = "id,title,thumbnail_url,duration,owner.screenname,views_total,description";
  const url = new URL(API_BASE + "/video/" + encodeURIComponent(videoId));
  url.searchParams.set("fields", fields);

  const response = await fetch(url.toString(), {
    headers: { "accept": "application/json" }
  });
  if (!response.ok) throw new Error("Dailymotion video lookup returned HTTP " + response.status);
  return response.json();
}

async function searchVideos(query) {
  const url = new URL(API_BASE + "/videos");
  url.searchParams.set("search", query);
  url.searchParams.set("limit", "30");
  url.searchParams.set("page", "1");
  url.searchParams.set(
    "fields",
    "id,title,thumbnail_url,duration,owner.screenname,views_total,description"
  );

  const response = await fetch(url.toString(), {
    headers: { "accept": "application/json" }
  });
  if (!response.ok) throw new Error("Dailymotion search returned HTTP " + response.status);
  const data = await response.json();
  return Array.isArray(data.list) ? data.list : [];
}

function toMeta(video) {
  if (!video || !video.id) return null;
  const title = cleanText(video.title, 180) || "Dailymotion video";
  const uploader = cleanText(video["owner.screenname"], 100);
  const description = cleanText(video.description, 1000);
  const duration = durationLabel(video.duration);
  const views = Number(video.views_total);

  const meta = {
    id: "dm_" + video.id,
    type: "movie",
    name: title,
    description,
    poster: typeof video.thumbnail_url === "string" ? video.thumbnail_url : undefined,
    posterShape: "landscape",
    website: "https://www.dailymotion.com/video/" + encodeURIComponent(video.id)
  };

  const details = [];
  if (uploader) details.push("Uploader: " + uploader);
  if (duration) details.push("Duration: " + duration);
  if (Number.isFinite(views) && views >= 0) {
    details.push("Views: " + views.toLocaleString("en"));
  }
  if (details.length) meta.description = [description, details.join(" • ")].filter(Boolean).join("\n\n");
  return meta;
}

async function handleCatalog(url, path) {
  // Nuvio sends catalog extras in the path:
  // /catalog/movie/dailymotion-search/search=Some%20Title.json
  // Keep query-string support too, for manual testing and older clients.
  let pathSearch = "";
  const extraMatch = path.match(/^\/catalog\/movie\/dailymotion-search\/(.+)\.json$/);
  if (extraMatch) {
    const extra = decodeURIComponent(extraMatch[1]);
    const searchPart = extra.split("&").find((part) => part.startsWith("search="));
    if (searchPart) pathSearch = searchPart.slice("search=".length);
  }

  const query = cleanText(url.searchParams.get("search") || pathSearch, 120);
  if (!query) return json({ metas: [] });

  const videos = await searchVideos(query);
  const metas = videos.map(toMeta).filter(Boolean);
  return json({ metas });
}

async function handleMeta(id) {
  const videoId = videoIdFromMetaId(id);
  if (!videoId) return json({ meta: null }, 400);

  const video = await getVideo(videoId);
  const meta = toMeta(video);
  return json({ meta });
}

function handleStream(id) {
  const videoId = videoIdFromMetaId(id);
  if (!videoId) return json({ streams: [] }, 400);

  const pageUrl = "https://www.dailymotion.com/video/" + encodeURIComponent(videoId);
  return json({
    streams: [{
      name: "Dailymotion",
      title: "Open official Dailymotion page",
      externalUrl: pageUrl
    }]
  });
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, OPTIONS",
          "access-control-allow-headers": "Content-Type"
        }
      });
    }

    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");

    try {
      if (path === "/manifest.json") return json(MANIFEST);
      if (
        path === "/catalog/movie/dailymotion-search.json" ||
        /^\/catalog\/movie\/dailymotion-search\/.+\.json$/.test(path)
      ) {
        return await handleCatalog(url, path);
      }

      const metaMatch = path.match(/^\/meta\/movie\/(dm_[a-zA-Z0-9]+)\.json$/);
      if (metaMatch) return await handleMeta(metaMatch[1]);

      const streamMatch = path.match(/^\/stream\/movie\/(dm_[a-zA-Z0-9]+)\.json$/);
      if (streamMatch) return handleStream(streamMatch[1]);

      if (path === "/" || path === "") {
        return json({
          name: "Dailymotion Search",
          version: ADDON_VERSION,
          status: "running",
          manifest: new URL("/manifest.json", url.origin).toString()
        });
      }

      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({
        error: "Dailymotion request failed",
        detail: cleanText(error && error.message ? error.message : "Unknown error", 300)
      }, 502);
    }
  }
};
