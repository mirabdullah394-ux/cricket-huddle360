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
      const res = await fetch(article.link, {
        headers: { "User-Agent": "Mozilla/5.0 CricketHuddle360" },
        cf: { cacheTtl: 3600, cacheEverything: true }
      });
      if (!res.ok) return article;
      const html = await res.text();
      const match =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
        html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
      if (match) article.image = match[1].replace(/&amp;/g, "&");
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

      if (path === "/api/scores") {
      if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });

      const pages = await Promise.all([0, 25, 50, 75, 100, 125].map(async (offset) => {
        const res = await fetch(
          `https://api.cricapi.com/v1/currentMatches?apikey=${env.CRICKET_API_KEY}&offset=${offset}`,
          { cf: { cacheTtl: 900, cacheEverything: true } }
        );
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
