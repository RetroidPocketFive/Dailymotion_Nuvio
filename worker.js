const ADDON_ID = "community.dailymotion.nuvio";
const ADDON_VERSION = "0.4.4";
const API_BASE = "https://api.dailymotion.com";
const MANIFEST = {
  id: ADDON_ID, version: ADDON_VERSION, name: "Dailymotion + Videasy.ws + BingeAPI + EmbedWave + Nexa + Watched.cx + PonTv + MovieLair + 1Waves",
  description: "Search Dailymotion videos and offer external movie links for Videasy.ws, BingeAPI, EmbedWave, Nexa, Watched.cx, PonTv, MovieLair and 1Waves.",
  resources: [
    "catalog",
    { name: "meta", types: ["movie"], idPrefixes: ["dm_"] },
    { name: "stream", types: ["movie", "series"], idPrefixes: ["dm_", "tmdb:", "tt"] }
  ],
  types: ["movie", "series"],
  catalogs: [{ type: "movie", id: "dailymotion-search", name: "Dailymotion", extra: [{ name: "search", isRequired: true }] }],
  behaviorHints: { configurable: false, configurationRequired: false }
};
const NON_EPISODE_TERMS = /\b(trailer|teaser|promo|preview|official clip|music video|behind the scenes|interview|recap|review|reaction|making of)\b/i;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "Content-Type"
  }});
}
function cleanText(value, maxLength = 500) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}
function videoIdFromMetaId(id) {
  if (typeof id !== "string" || !id.startsWith("dm_")) return null;
  const value = id.slice(3);
  return /^[a-zA-Z0-9]+$/.test(value) ? value : null;
}
function durationLabel(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "";
  return Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0");
}
function normalizeTitle(value) {
  return cleanText(value, 300).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function parseEpisode(value) {
  const match = cleanText(value, 300).match(/\bS(\d{1,2})\s*E(\d{1,3})\b/i)
    || cleanText(value, 300).match(/\b(\d{1,2})x(\d{1,3})\b/i);
  return match ? { season: Number(match[1]), episode: Number(match[2]) } : null;
}
function searchRelevance(title, query) {
  const t = normalizeTitle(title), q = normalizeTitle(query);
  if (!t || !q) return 0;
  const at = t.indexOf(q);
  if (at === 0) return 100;
  if (at > 0) return parseEpisode(title) ? 80 : 0;
  const words = q.split(" ").filter(Boolean);
  if (words.length === 1) return t.split(" ").includes(words[0]) ? 50 : 0;
  const titleWords = new Set(t.split(" "));
  const ratio = words.filter((word) => titleWords.has(word)).length / words.length;
  return ratio >= 0.75 ? Math.round(ratio * 40) : 0;
}
async function getVideo(id) {
  const url = new URL(API_BASE + "/video/" + encodeURIComponent(id));
  url.searchParams.set("fields", "id,title,thumbnail_url,duration,owner.screenname,views_total,description");
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Dailymotion video lookup returned HTTP " + response.status);
  return response.json();
}
async function searchVideos(query) {
  const url = new URL(API_BASE + "/videos");
  url.searchParams.set("search", query);
  url.searchParams.set("limit", "30");
  url.searchParams.set("page", "1");
  url.searchParams.set("fields", "id,title,thumbnail_url,duration,owner.screenname,views_total,description");
  const response = await fetch(url, { headers: { accept: "application/json" } });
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
    id: "dm_" + video.id, type: "movie", name: title, description,
    poster: typeof video.thumbnail_url === "string" ? video.thumbnail_url : undefined,
    posterShape: "landscape",
    website: "https://www.dailymotion.com/video/" + encodeURIComponent(video.id)
  };
  const details = [];
  if (uploader) details.push("Uploader: " + uploader);
  if (duration) details.push("Duration: " + duration);
  if (Number.isFinite(views) && views >= 0) details.push("Views: " + views.toLocaleString("en"));
  if (details.length) meta.description = [description, details.join(" • ")].filter(Boolean).join("\n\n");
  return meta;
}
function rankSearchResults(videos, query) {
  const requestedEpisode = parseEpisode(query);
  const items = videos.map((video) => {
    const title = cleanText(video && video.title, 180);
    const episode = parseEpisode(title);
    const views = Number(video && video.views_total);
    return {
      video, title, episode, relevance: searchRelevance(title, query),
      uploader: cleanText(video && video["owner.screenname"], 100) || "Unknown uploader",
      views: Number.isFinite(views) ? views : 0,
      filtered: NON_EPISODE_TERMS.test(title)
    };
  }).filter((item) => item.relevance > 0 && !item.filtered)
    .filter((item) => !requestedEpisode || (item.episode &&
      item.episode.season === requestedEpisode.season &&
      item.episode.episode === requestedEpisode.episode));

  // Keep each uploader's episode run together; rank uploaders by how many
  // matching episodes they contributed, then order episodes numerically.
  const uploaderCounts = new Map();
  for (const item of items) if (item.episode) {
    uploaderCounts.set(item.uploader, (uploaderCounts.get(item.uploader) || 0) + 1);
  }
  items.sort((a, b) => {
    if (!!a.episode !== !!b.episode) return a.episode ? -1 : 1;
    if (a.episode && b.episode) {
      const group = (uploaderCounts.get(b.uploader) || 0) - (uploaderCounts.get(a.uploader) || 0);
      if (group) return group;
      const uploader = a.uploader.localeCompare(b.uploader);
      if (uploader) return uploader;
      return a.episode.season - b.episode.season ||
        a.episode.episode - b.episode.episode || b.views - a.views;
    }
    return b.relevance - a.relevance || b.views - a.views || a.title.localeCompare(b.title);
  });
  return items.map((item) => item.video);
}
async function handleCatalog(url, path) {
  let pathSearch = "";
  const match = path.match(/^\/catalog\/movie\/dailymotion-search\/(.+)\.json$/);
  if (match) {
    const extra = decodeURIComponent(match[1]);
    const part = extra.split("&").find((value) => value.startsWith("search="));
    if (part) pathSearch = part.slice(7);
  }
  const query = cleanText(url.searchParams.get("search") || pathSearch, 120);
  if (!query) return json({ metas: [] });
  const metas = rankSearchResults(await searchVideos(query), query).map(toMeta).filter(Boolean);
  return json({ metas });
}
async function handleMeta(id) {
  const videoId = videoIdFromMetaId(id);
  if (!videoId) return json({ meta: null }, 400);
  return json({ meta: toMeta(await getVideo(videoId)) });
}
function decodePathId(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}
function parsePlayerStreamId(type, rawId) {
  const id = decodePathId(rawId);
  // Nuvio can pass TMDB IDs as "tmdb:12345" and episode IDs as
  // "tmdb:12345:1:2". Videasy.ws also documents IMDb IDs (tt...).
  const parts = id.split(":");
  if (parts[0] === "tmdb") {
    if (type === "movie" && parts.length === 2 && /^\d+$/.test(parts[1])) {
      return { playerId: parts[1], tmdbId: parts[1] };
    }
    if (type === "series" && parts.length === 4 &&
        /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[2]) && /^\d+$/.test(parts[3])) {
      return { playerId: parts[1], tmdbId: parts[1], season: Number(parts[2]), episode: Number(parts[3]) };
    }
    return null;
  }
  if (/^tt\d{7,10}$/.test(id) && type === "movie") {
    return { playerId: id, tmdbId: null };
  }
  const episode = id.match(/^(tt\d{7,10}):(\d+):(\d+)$/);
  if (episode && type === "series") {
    return { playerId: episode[1], tmdbId: null, season: Number(episode[2]), episode: Number(episode[3]) };
  }
  return null;
}
const tmdbLookupCache = new Map();

async function resolveTmdbIdFromImdb(imdbId, type) {
  if (!/^tt\d{7,10}$/.test(imdbId)) return null;
  const cacheKey = type + ":" + imdbId;
  if (tmdbLookupCache.has(cacheKey)) return tmdbLookupCache.get(cacheKey);
  const property = type === "movie" ? "P4947" : "P4983";
  const query = 'SELECT ?tmdbId WHERE { ?item wdt:P345 "' + imdbId + '" . ?item wdt:' + property + ' ?tmdbId . } LIMIT 1';
  const endpoint = new URL("https://query.wikidata.org/sparql");
  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("format", "json");
  try {
    const response = await fetch(endpoint, {
      headers: { accept: "application/sparql-results+json", "user-agent": "DailymotionNuvioAddon/0.3.5" },
      signal: AbortSignal.timeout(4500)
    });
    if (!response.ok) return null;
    const data = await response.json();
    const value = data && data.results && data.results.bindings &&
      data.results.bindings[0] && data.results.bindings[0].tmdbId &&
      data.results.bindings[0].tmdbId.value;
    const tmdbId = typeof value === "string" && /^\d+$/.test(value) ? value : null;
    tmdbLookupCache.set(cacheKey, tmdbId);
    return tmdbId;
  } catch {
    return null;
  }
}


async function resolveTmdbTitleFromWikidata(tmdbId) {
  if (!/^\d+$/.test(tmdbId)) return null;
  const query = 'SELECT ?title WHERE { ?item wdt:P4947 "' + tmdbId + '" . ?item rdfs:label ?title . FILTER(LANG(?title) = "en") } LIMIT 1';
  const endpoint = new URL("https://query.wikidata.org/sparql");
  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("format", "json");
  try {
    const response = await fetch(endpoint, {
      headers: { accept: "application/sparql-results+json", "user-agent": "DailymotionNuvioAddon/0.4.4" },
      signal: AbortSignal.timeout(4500)
    });
    if (!response.ok) return null;
    const data = await response.json();
    const title = data && data.results && data.results.bindings &&
      data.results.bindings[0] && data.results.bindings[0].title &&
      data.results.bindings[0].title.value;
    return typeof title === "string" ? title : null;
  } catch {
    return null;
  }
}
function oneWavesSlug(title) {
  return normalizeTitle(title).replace(/\s+/g, "-");
}

async function handleEmbedWaveRedirect(type, rawId, season, episode) {
  const imdbId = decodePathId(rawId);
  if (!/^tt\d{7,10}$/.test(imdbId)) return new Response("Invalid IMDb ID", { status: 400 });
  const tmdbId = await resolveTmdbIdFromImdb(imdbId, type);
  if (!tmdbId) return new Response("Could not resolve this IMDb ID to a TMDB ID. Try the TMDB version of this title.", {
    status: 404, headers: { "content-type": "text/plain; charset=utf-8" }
  });
  const path = type === "movie"
    ? "/embed/movie/" + tmdbId
    : "/embed/tv/" + tmdbId + "/" + season + "/" + episode;
  return new Response(null, { status: 302, headers: { location: "https://embedwave.cc" + path } });
}

function handleStream(type, rawId, origin) {
  const id = decodePathId(rawId);
  if (type === "movie" && id.startsWith("dm_")) {
    const videoId = videoIdFromMetaId(id);
    if (!videoId) return json({ streams: [] });
    return json({ streams: [{
      name: "Dailymotion",
      title: "Open official Dailymotion page",
      externalUrl: "https://www.dailymotion.com/video/" + encodeURIComponent(videoId)
    }] });
  }

  const player = parsePlayerStreamId(type, id);
  if (!player) return json({ streams: [] });

  const streams = [];
  // BingeAPI documents TMDB and IMDb IDs for movies and TV episodes.
  const bingePath = type === "movie"
    ? "/embed/movie/" + player.playerId
    : "/embed/tv/" + player.playerId + "/" + player.season + "/" + player.episode;
  streams.push({
    name: "BingeAPI",
    title: type === "movie" ? "Open BingeAPI player" : "Open BingeAPI episode player",
    externalUrl: "https://bingeapi.st" + bingePath
  });

  // Nexa requires TMDB IDs. Resolve IMDb-only IDs through the isolated
  // Worker redirect so the Nexa source is still listed in Nuvio.
  const nexaPath = player.tmdbId
    ? (type === "movie"
      ? "/watch/tmdb-movie/" + player.tmdbId
      : "/watch/tmdb-tv/" + player.tmdbId + "/s" + player.season + "-e" + player.episode)
    : (type === "movie"
      ? "/nexa/movie/" + player.playerId
      : "/nexa/series/" + player.playerId + "/" + player.season + "/" + player.episode);
  streams.push({
    name: "Nexa",
    title: type === "movie" ? "Open Nexa player" : "Open Nexa episode player",
    externalUrl: player.tmdbId ? "https://nexa.mov" + nexaPath : origin + nexaPath
  });

  // EmbedWave accepts TMDB IDs. For IMDb IDs, use an isolated Worker redirect
  // that resolves the ID only when the user opens the EmbedWave source.
  const embedWavePath = player.tmdbId
    ? (type === "movie"
      ? "/embed/movie/" + player.tmdbId
      : "/embed/tv/" + player.tmdbId + "/" + player.season + "/" + player.episode)
    : (type === "movie"
      ? "/embedwave/movie/" + player.playerId
      : "/embedwave/series/" + player.playerId + "/" + player.season + "/" + player.episode);
  streams.push({
    name: "EmbedWave",
    title: type === "movie" ? "Open EmbedWave player" : "Open EmbedWave episode player",
    externalUrl: player.tmdbId ? "https://embedwave.cc" + embedWavePath : origin + embedWavePath
  });

  // Watched.cx movie page pattern verified from its public movie URL.
  // For IMDb-only IDs, resolve to TMDB when the user opens the source.
  if (type === "movie") {
    streams.push({
      name: "Watched.cx",
      title: "Open Watched.cx movie page",
      externalUrl: player.tmdbId
        ? "https://watched.cx/movie/" + player.tmdbId
        : origin + "/watched/movie/" + player.playerId
    });
  }

  // 1Waves movie pages use /movies/{TMDB_ID}-{title-slug}; resolve the
  // title slug through Wikidata when the source is opened.
  if (type === "movie") {
    streams.push({
      name: "1Waves",
      title: "Open 1Waves movie page",
      externalUrl: origin + "/1waves/movie/" + player.playerId
    });
  }

  // MovieLair public movie-page pattern verified at /movie/{TMDB_ID}/.
  // For IMDb-only IDs, resolve to TMDB when the user opens the source.
  if (type === "movie") {
    streams.push({
      name: "MovieLair",
      title: "Open MovieLair movie page",
      externalUrl: player.tmdbId
        ? "https://movielair.xin/movie/" + player.tmdbId + "/"
        : origin + "/movielair/movie/" + player.playerId
    });
  }

  // PonTv public movie-page pattern confirmed with /movies/{TMDB_ID}.
  // Always list it for movies; resolve IMDb-only IDs when the user opens the source.
  if (type === "movie") {
    streams.push({
      name: "PonTv",
      title: "Open PonTv movie page",
      externalUrl: player.tmdbId
        ? "https://pontv.to/movies/" + player.tmdbId
        : origin + "/pontv/movie/" + player.playerId
    });
  }

  // Videasy.ws documents this embed URL pattern for movies and TV episodes.
  const wsPath = type === "movie"
    ? "/embed/movie/" + player.playerId
    : "/embed/tv/" + player.playerId + "/" + player.season + "/" + player.episode;
  streams.push({
    name: "Videasy.ws",
    title: type === "movie" ? "Open Videasy.ws player" : "Open Videasy.ws episode player",
    externalUrl: "https://player.videasy.ws" + wsPath
  });
  return json({ streams });
}
export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { headers: {
      "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "Content-Type"
    }});
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, "");
    try {
      if (path === "/manifest.json") return json(MANIFEST);
      if (path === "/catalog/movie/dailymotion-search.json" ||
          /^\/catalog\/movie\/dailymotion-search\/.+\.json$/.test(path)) return await handleCatalog(url, path);
      const meta = path.match(/^\/meta\/movie\/(dm_[a-zA-Z0-9]+)\.json$/);
      if (meta) return await handleMeta(meta[1]);
      const stream = path.match(/^\/stream\/(movie|series)\/(.+)\.json$/);
      const oneWavesMovie = path.match(/^\/1waves\/movie\/(tt\d{7,10}|\d+)$/);
      if (oneWavesMovie) {
        const requestedId = oneWavesMovie[1];
        const tmdbId = /^tt/.test(requestedId)
          ? await resolveTmdbIdFromImdb(requestedId, "movie")
          : requestedId;
        if (!tmdbId) return new Response("Could not resolve IMDb ID to TMDB ID for 1Waves.", { status: 404 });
        const title = await resolveTmdbTitleFromWikidata(tmdbId);
        const slug = title ? oneWavesSlug(title) : "";
        if (!slug) return new Response("Could not resolve the 1Waves title slug. Try searching on the 1Waves website.", { status: 404 });
        return Response.redirect("https://www.1waves.gd/movies/" + tmdbId + "-" + slug + "/", 302);
      }
      const watchedMovie = path.match(/^\/watched\/movie\/(tt\d{7,10})$/);
      if (watchedMovie) {
        const tmdbId = await resolveTmdbIdFromImdb(watchedMovie[1], "movie");
        if (!tmdbId) return new Response("Could not resolve IMDb ID to TMDB ID for Watched.cx.", { status: 404 });
        return Response.redirect("https://watched.cx/movie/" + tmdbId, 302);
      }
      const movielairMovie = path.match(/^\/movielair\/movie\/(tt\d{7,10})$/);
      if (movielairMovie) {
        const tmdbId = await resolveTmdbIdFromImdb(movielairMovie[1], "movie");
        if (!tmdbId) return new Response("Could not resolve IMDb ID to TMDB ID for MovieLair.", { status: 404 });
        return Response.redirect("https://movielair.xin/movie/" + tmdbId + "/", 302);
      }
      const pontvMovie = path.match(/^\/pontv\/movie\/(tt\d{7,10})$/);
      if (pontvMovie) {
        const tmdbId = await resolveTmdbIdFromImdb(pontvMovie[1], "movie");
        if (!tmdbId) return new Response("Could not resolve IMDb ID to TMDB ID for PonTv.", { status: 404 });
        return Response.redirect("https://pontv.to/movies/" + tmdbId, 302);
      }
      const embedWaveMovie = path.match(/^\/embedwave\/movie\/(tt\d{7,10})$/);
      if (embedWaveMovie) return await handleEmbedWaveRedirect("movie", embedWaveMovie[1]);
      const embedWaveSeries = path.match(/^\/embedwave\/series\/(tt\d{7,10})\/(\d+)\/(\d+)$/);
      if (embedWaveSeries) return await handleEmbedWaveRedirect("series", embedWaveSeries[1], embedWaveSeries[2], embedWaveSeries[3]);
      const nexaMovie = path.match(/^\/nexa\/movie\/(tt\d{7,10})$/);
      if (nexaMovie) {
        const tmdbId = await resolveTmdbIdFromImdb(nexaMovie[1], "movie");
        if (!tmdbId) return new Response("Could not resolve IMDb ID to TMDB ID for Nexa.", { status: 404 });
        return Response.redirect("https://nexa.mov/watch/tmdb-movie/" + tmdbId, 302);
      }
      const nexaSeries = path.match(/^\/nexa\/series\/(tt\d{7,10})\/(\d+)\/(\d+)$/);
      if (nexaSeries) {
        const tmdbId = await resolveTmdbIdFromImdb(nexaSeries[1], "series");
        if (!tmdbId) return new Response("Could not resolve IMDb ID to TMDB TV ID for Nexa.", { status: 404 });
        return Response.redirect("https://nexa.mov/watch/tmdb-tv/" + tmdbId + "/s" + nexaSeries[2] + "-e" + nexaSeries[3], 302);
      }
      if (stream) return handleStream(stream[1], stream[2], url.origin);
      if (path === "/" || path === "") return json({ name: "Dailymotion + Videasy.ws + BingeAPI + EmbedWave + Nexa", version: ADDON_VERSION,
        status: "running", manifest: new URL("/manifest.json", url.origin).toString() });
      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({ error: "Dailymotion request failed",
        detail: cleanText(error && error.message ? error.message : "Unknown error", 300) }, 502);
    }
  }
};
