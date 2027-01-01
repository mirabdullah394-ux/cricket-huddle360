const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function decodeHTML(text) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .trim();
}

function getTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? decodeHTML(match[1]) : "";
}

const FEEDS = {
  pakistan: [
    { url: "https://www.espncricinfo.com/rss/content/story/feeds/7.xml", source: "ESPNcricinfo" }
  ],
  international: [
    { url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml", source: "ESPNcricinfo" },
    { url: "https://feeds.bbci.co.uk/sport/cricket/rss.xml", source: "BBC Sport" }
  ],
  psl: [
    { url: "https://www.espncricinfo.com/rss/content/story/feeds/7.xml", source: "ESPNcricinfo" }
  ]
};
FEEDS.all = [...FEEDS.pakistan, ...FEEDS.international];

async function fetchFeed(feed, category) {
  try {
    const response = await fetch(feed.url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        "Accept": "application/rss+xml, application/xml, text/xml"
      },
      cf: { cacheTtl: 900, cacheEverything: true }
    });
    if (!response.ok) return [];
    const xml = await response.text();
    return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
      .map((match) => {
  const item = match[1];
  const pick = (re) => (item.match(re) || [])[1] || "";
  const image = (
    pick(/<media:content[^>]+url=["']([^"']+)["']/i) ||
    pick(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) ||
    pick(/<enclosure[^>]+url=["']([^"']+)["']/i) ||
    pick(/<img[^>]+src=["']([^"']+)["']/i)
  ).replace(/&amp;/g, "&");
  return {
    title: getTag(item, "title"),
    link: getTag(item, "link") || getTag(item, "guid"),
    published: getTag(item, "pubDate"),
    description: getTag(item, "description"),
    image,
    source: feed.source,
    category
  };
})
      .filter((item) => item.title && item.link);
  } catch (error) {
    console.error("Feed error:", feed.url, error);
    return [];
  }
}
async function addRelatedImages(articles) {
  return Promise.all(articles.map(async (article, index) => {
    if (article.image || index >= 12 || !article.link) return article;
    try {
      const res = await fetch("https://api.microlink.io?url=" + encodeURIComponent(article.link), {
        cf: { cacheTtl: 3600, cacheEverything: true }
      });
      if (!res.ok) return article;
      const data = await res.json();
      if (data?.data?.image?.url) article.image = data.data.image.url;
          } catch {}
    return article;
  }));
}
async function getNews(category) {
  const feeds = FEEDS[category] || FEEDS.all;
  const results = await Promise.all(feeds.map((f) => fetchFeed(f, category)));
  let articles = results.flat();

  if (category === "psl") {
    const filtered = articles.filter((a) =>
      /psl|pakistan super league|lahore qalandars|karachi kings|islamabad united|peshawar zalmi|quetta gladiators|multan sultans/i
        .test(a.title + " " + a.description)
    );
    if (filtered.length > 0) articles = filtered;
  }

  const unique = new Map();
  articles.forEach((item) => {
    if (!unique.has(item.link)) unique.set(item.link, item);
  });

  const sorted = [...unique.values()]
  .sort((a, b) => new Date(b.published) - new Date(a.published))
  .slice(0, 30);
return addRelatedImages(sorted);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/news") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      const category = (url.searchParams.get("category") || "all").toLowerCase();
      const articles = await getNews(category);
      return json({ success: articles.length > 0, category, count: articles.length, articles });
    }
    if (path === "/api/players") {
  if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });
  const search = url.searchParams.get("search") || "";
  const id = url.searchParams.get("id") || "";
  const target = id
    ? `https://api.cricapi.com/v1/players_info?apikey=${env.CRICKET_API_KEY}&id=${encodeURIComponent(id)}`
    : `https://api.cricapi.com/v1/players?apikey=${env.CRICKET_API_KEY}&offset=0&search=${encodeURIComponent(search)}`;
  const r = await fetch(target);
const data = await r.json();
delete data.apikey;
return json(data);
}
if (path === "/api/psl-table") {
  if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });
  const teams = ["Hyderabad Kingsmen","Islamabad United","Karachi Kings","Lahore Qalandars","Multan Sultans","Peshawar Zalmi","Quetta Gladiators","Rawalpindiz"];
  const table = teams.map(name => ({ name, p:0, w:0, l:0, nr:0, pts:0 }));
  const find = n => table.find(t => n && n.toLowerCase().includes(t.name.toLowerCase().split(" ")[0]));
  try {
    const sRes = await fetch(`https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&offset=0&search=Pakistan%20Super%20League`, { cf:{ cacheTtl:3600, cacheEverything:true } });
    const sData = await sRes.json();
    const series = (sData.data || []).find(s => (s.name || "").includes("2027"));
    if (series) {
      const iRes = await fetch(`https://api.cricapi.com/v1/series_info?apikey=${env.CRICKET_API_KEY}&id=${series.id}`, { cf:{ cacheTtl:3600, cacheEverything:true } });
      const iData = await iRes.json();
      const matches = (iData.data && iData.data.matchList) || [];
      for (const m of matches) {
        if (/qualifier|eliminator|final/i.test(m.name || "")) continue;
        const a = find(m.teams && m.teams[0]), b = find(m.teams && m.teams[1]);
        if (!a || !b || a === b) continue;
        const status = (m.status || "").toLowerCase();
        if (!m.matchEnded) continue;
        a.p++; b.p++;
        if (status.includes("no result") || status.includes("abandoned") || status.includes("tied") || status.includes("draw")) {
          a.nr++; b.nr++; a.pts++; b.pts++;
        } else {
          const winner = find(m.status);
          if (winner === a) { a.w++; b.l++; a.pts += 2; }
          else if (winner === b) { b.w++; a.l++; b.pts += 2; }
          else { a.p--; b.p--; }
        }
      }
    }
  } catch (e) {}
  table.sort((x,y) => y.pts - x.pts || y.w - x.w || x.name.localeCompare(y.name));
  return new Response(JSON.stringify({ success:true, table }), { headers:{ ...corsHeaders, "content-type":"application/json", "cache-control":"public, max-age=3600" } });
}
      if (path === "/api/presidents-cup-table") {
  if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 500 });
  const teams = ["Hyderabad Kingsmen Academy","Markhor IT Solutions","State Bank of Pakistan","Ghani","Khan Research Labs","Sui Northern Gas Pipelines Limited","Pakistan Television","Oil & Gas Development Company Limited"];
  const table = teams.map(name => ({ name, p:0, w:0, l:0, nr:0, pts:0 }));
  const find = n => table.find(t => n && n.toLowerCase().includes(t.name.toLowerCase().split(" ")[0]));
        let debug = "";
  try {
    const sRes = await fetch(`https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&offset=0&search=President`);
    const sData = await sRes.json();
    debug = (sData.data || []).map(s => s.name).join(" | ");
    const series = (sData.data || []).find(s => (s.name || "").includes("2026") && (s.name || "").includes("Grade"));
    if (series) {
      const iRes = await fetch(`https://api.cricapi.com/v1/series_info?apikey=${env.CRICKET_API_KEY}&id=${series.id}`, { cf:{ cacheTtl:300 }});
      const iData = await iRes.json();
      const matches = (iData.data && iData.data.matchList) || [];
      for (const m of matches) {
        if (/semi|final/i.test(m.name || "")) continue;
        const a = find(m.teams && m.teams[0]), b = find(m.teams && m.teams[1]);
        if (!a || !b || a === b) continue;
        const status = (m.status || "").toLowerCase();
        if (!m.matchEnded) continue;
        a.p++; b.p++;
        if (status.includes("no result") || status.includes("abandoned") || status.includes("tied") || status.includes("draw")) {
          a.nr++; b.nr++; a.pts++; b.pts++;
        } else {
          const winner = findWinner(m.status);
          if (winner === a) { a.w++; b.l++; a.pts += 2; }
          else if (winner === b) { b.w++; a.l++; b.pts += 2; }
        }
      }
    }
  } catch(e) {}
  table.sort((x,y) => y.pts - x.pts || y.w - x.w);
  return Response.json({ success:true, debug, table });
}
      if (path === "/api/psl-table") {
      const teams = ["Peshawar Zalmi","Islamabad United","Lahore Qalandars","Multan Sultans","Karachi Kings","Quetta Gladiators","Hyderabad Kingsmen","Rawalpindi"];
      const table = teams.map(name => ({ name, p:0, w:0, l:0, nr:0, pts:0, nrr:"0.000" }));
      const find = n => table.find(t => n && n.toLowerCase().includes(t.name.split(" ")[0].toLowerCase()));
      const findWinner = status => table.find(t => status && status.toLowerCase().includes(t.name.split(" ")[0].toLowerCase()));
      let debug = [];
      try {
        const sRes = await fetch(`https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&offset=0&search=Pakistan Super League`, { cf:{ cacheTtl:3600 } });
        const sData = await sRes.json();
        debug = (sData.data || []).map(s => s.name);
        const series = (sData.data || []).find(s => (s.name || "").includes("2027"));
        if (series) {
          const iRes = await fetch(`https://api.cricapi.com/v1/series_info?apikey=${env.CRICKET_API_KEY}&id=${series.id}`, { cf:{ cacheTtl:600 } });
          const iData = await iRes.json();
          const matches = (iData.data && iData.data.matchList) || [];
          for (const m of matches) {
            if (/semi|final|qualifier|eliminator/i.test(m.name || "")) continue;
            const a = find(m.teams && m.teams[0]), b = find(m.teams && m.teams[1]);
            if (!a || !b || a === b) continue;
            const status = (m.status || "").toLowerCase();
            if (!m.matchEnded) continue;
            a.p++; b.p++;
            if (status.includes("no result") || status.includes("abandoned") || status.includes("tied")) {
              a.nr++; b.nr++; a.pts++; b.pts++;
            } else {
              const winner = findWinner(m.status);
              if (winner === a) { a.w++; b.l++; a.pts += 2; }
              else if (winner === b) { b.w++; a.l++; b.pts += 2; }
            }
          }
        }
      } catch(e) {}
      table.sort((x,y) => y.pts - x.pts || y.w - x.w);
      return Response.json({ success:true, debug, table });
    }  
        if (path === "/api/seriesSearch") {
      const names = ["Pakistan", "India", "Australia", "England", "New Zealand", "South Africa", "Sri Lanka", "Bangladesh", "West Indies", "Afghanistan", "Zimbabwe", "Ireland"];
      const pages = await Promise.all(names.map(n =>
        fetch(`https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&search=${encodeURIComponent(n)}`, { cf:{ cacheTtl:86400 } })
          .then(r => r.json()).catch(() => ({ data: [] }))
      ));
      const all = pages.flatMap(p => p.data || []);
      const uniq = [...new Map(all.map(s => [s.id, s])).values()];
      const list = uniq
        .filter(s => (s.startDate || "").startsWith("2027"))
        .map(s => ({ name: s.name, startDate: s.startDate, matches: s.matches }));
      return Response.json({ total: uniq.length, count2027: list.length, list });
    }
       if (path === "/api/intl2027") {
      const offsets = [0, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475];
      const names = ["Pakistan","Ireland", "Zimbabwe", "Afghanistan",  "India", "Australia", "England", "New Zealand", "South Africa", "Sri Lanka", "Bangladesh", "West Indies", "Afghanistan", "Zimbabwe", "Ireland"];
      const urls = [
        ...offsets.map(o => `https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&offset=${o}`),
        ...names.map(n => `https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&search=${encodeURIComponent(n)}`)
      ];
      const pages = await Promise.all(urls.map(u =>
        fetch(u, { cf:{ cacheTtl:86400 } }).then(r => r.json()).catch(() => ({ data: [] }))
      ));
      const allSeries = pages.flatMap(p => p.data || []);
      const uniqSeries = [...new Map(allSeries.map(s => [s.id, s])).values()]
        .filter(s => (s.startDate || "").startsWith("2027") || (s.endDate || "").startsWith("2027"))
        .filter(s => !/women|u19|under-19/i.test(s.name || ""));
      const infos = await Promise.all(uniqSeries.map(s =>
        fetch(`https://api.cricapi.com/v1/series_info?apikey=${env.CRICKET_API_KEY}&id=${s.id}`, { cf:{ cacheTtl:86400 } })
          .then(r => r.json()).catch(() => ({ data: {} }))
      ));
      const matches = infos.flatMap(i => (i.data && i.data.matchList) || []);
      const uniqMatches = [...new Map(matches.map(m => [m.id, m])).values()]
        .sort((a, b) => (a.dateTimeGMT || a.date || "").localeCompare(b.dateTimeGMT || b.date || ""));
      return Response.json({ series: uniqSeries.length, total: uniqMatches.length, data: uniqMatches });
    }
  if (path === "/api/testlive") {
  const r = await fetch("https://api.bigballsdata.com/v1/cricket/matches?series=Ireland&status=scheduled&limit=100", {
    headers: { Authorization: "Bearer " + env.BIGBALLS_KEY }
  });
  const t = await r.text();
  return new Response(t, { headers: { "content-type": "application/json" } });
}
  const t = await r.text();
  return new Response(t, { headers: { "content-type": "application/json" } });
}
    if (path === "/api/series2027") {
      const offsets = [0, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475500, 525, 550, 575, 600, 625, 650, 675, 700, 725, 750, 775, 800, 825, 850, 875, 900, 925, 950, 975];
      const pages = await Promise.all(offsets.map(offset =>
        fetch(`https://api.cricapi.com/v1/series?apikey=${env.CRICKET_API_KEY}&offset=${offset}`, { cf:{ cacheTtl:86400 } })
          .then(r => r.json()).catch(() => ({ data: [] }))
      ));
      const all = pages.flatMap(p => p.data || []);
      const list = all
        .filter(s => (s.startDate || "").startsWith("2027") || (s.endDate || "").startsWith("2027"))
        .map(s => ({ name: s.name, startDate: s.startDate, endDate: s.endDate, matches: s.matches, id: s.id }));
      return Response.json({ total: all.length, count2027: list.length, list });
    }
    if (path === "/api/scores") {
      if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });

  const pages = await Promise.all([
  ...[0].map((offset) =>
    `https://api.cricapi.com/v1/currentMatches?apikey=${env.CRICKET_API_KEY}&offset=${offset}`),
  ...[0, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475].map((offset) =>
    `https://api.cricapi.com/v1/matches?apikey=${env.CRICKET_API_KEY}&offset=${offset}`),
].map(async (url) => {
  const res = await fetch(url, { cf: { cacheTtl: 900, cacheEverything: true } });
        const data = await res.json().catch(() => ({}));
        return data.status === "success" ? (data.data || []) : [];
      }));

      const unique = new Map();
      pages.flat().forEach((m) => {
        if (m.id && !unique.has(m.id)) unique.set(m.id, m);
      });

      if (!unique.size) return new Response("Unavailable", { status: 502 });
      return Response.json([...unique.values()]);
    }

            if (path === "/api/squad") {
      if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });
      const id = url.searchParams.get("id");
      if (!id) return new Response("Missing id", { status: 400 });

      const res = await fetch(
        `https://api.cricapi.com/v1/match_squad?apikey=${env.CRICKET_API_KEY}&id=${id}`,
        { cf: { cacheTtl: 3600, cacheEverything: true } }
      );
      const data = await res.json().catch(() => ({}));
      if (data.status !== "success") return Response.json([]);
      return Response.json(data.data || []);
              if (path === "/api/scorecard") {
  if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });
  const id = url.searchParams.get("id");
  if (!id) return new Response("Missing id", { status: 400 });
  const res = await fetch(
    `https://api.cricapi.com/v1/match_scorecard?apikey=${env.CRICKET_API_KEY}&id=${id}`,
    { cf: { cacheTtl: 60, cacheEverything: true } }
  );
  const data = await res.json().catch(() => ({}));
  if (data.status !== "success") return new Response("Unavailable", { status: 502 });
  return Response.json(data.data || {});
}
    }
          return env.ASSETS.fetch(request);
  }
};
