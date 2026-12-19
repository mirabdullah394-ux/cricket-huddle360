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

async function fetchFeed(query, category) {
  const urls = [
    "https://www.bing.com/news/search?q=" + encodeURIComponent(query) + "&format=rss",
    "https://news.google.com/rss/search?q=" + encodeURIComponent(query) + "&hl=en-PK&gl=PK&ceid=PK:en"
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
      });
      if (!response.ok) continue;
      const xml = await response.text();
      const articles = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
        .map((match) => {
          const item = match[1];
          return {
            title: getTag(item, "title"),
            link: getTag(item, "link"),
            published: getTag(item, "pubDate"),
            description: getTag(item, "description"),
            source: getTag(item, "News:Source") || getTag(item, "source"),
            category
          };
        })
        .filter((item) => item.title && item.link);
      if (articles.length > 0) return articles;
    } catch (error) {
      console.error("Feed error:", url, error);
    }
  }
  return [];
}

async function getNews(category) {
  const searches = {
    pakistan: ["Pakistan cricket"],
    international: ["International cricket news"],
    psl: ["Pakistan Super League cricket"],
    all: ["Pakistan cricket", "International cricket news", "Pakistan Super League cricket"]
  };
  const selected = searches[category] || searches.all;
  const feeds = await Promise.all(selected.map((q) => fetchFeed(q, category)));
  const unique = new Map();
  feeds.flat().forEach((item) => {
    if (!unique.has(item.link)) unique.set(item.link, item);
  });
  return [...unique.values()]
    .sort((a, b) => new Date(b.published) - new Date(a.published))
    .slice(0, 30);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // NEWS API
    if (path === "/api/news") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      const category = (url.searchParams.get("category") || "all").toLowerCase();
      const articles = await getNews(category);
      return json({ success: articles.length > 0, category, count: articles.length, articles });
    }

    // SCORES API (purana code, bilkul wohi)
    if (path === "/api/scores") {
      if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });
      const res = await fetch(
        `https://api.cricapi.com/v1/currentMatches?apikey=${env.CRICKET_API_KEY}&offset=0`,
        { cf: { cacheTtl: 900, cacheEverything: true } }
      );
      const data = await res.json().catch(() => ({}));
      if (data.status !== "success") return new Response("Unavailable", { status: 502 });
      return Response.json(data.data || []);
    }

    // WEBSITE (baqi sab)
    return env.ASSETS.fetch(request);
  }
};
