const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders
  });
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
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .trim();
}

function getTag(xml, tag) {
  const match = xml.match(
    new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")
  );
  return match ? decodeHTML(match[1]) : "";
}

async function fetchFeed(query, category) {
  try {
    const url =
      "https://news.google.com/rss/search?q=" +
      encodeURIComponent(query) +
      "&hl=en-PK&gl=PK&ceid=PK:en";

    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 CricketHuddle360/1.0" },
      cf: { cacheTtl: 900, cacheEverything: true }
    });

    if (!response.ok) {
      console.error("News feed unavailable:", query, response.status);
      return [];
    }

    const xml = await response.text();

    return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
      .map((match) => {
        const item = match[1];
        return {
          title: getTag(item, "title"),
          link: getTag(item, "link"),
          published: getTag(item, "pubDate"),
          description: getTag(item, "description"),
          source: getTag(item, "source"),
          category
        };
      })
      .filter((item) => item.title && item.link);
  } catch (error) {
    console.error("News fetch error:", query, error);
    return [];
  }
}

async function getNews(category) {
  const searches = {
    pakistan: ["Pakistan cricket"],
    international: ["International cricket news"],
    psl: ["Pakistan Super League cricket"],
    all: [
      "Pakistan cricket",
      "International cricket news",
      "Pakistan Super League cricket"
    ]
  };

  const selected = searches[category] || searches.all;
  const feeds = await Promise.all(
    selected.map((query) => fetchFeed(query, category))
  );

  const unique = new Map();
  feeds.flat().forEach((item) => {
    const key = item.link || item.title;
    if (!unique.has(key)) unique.set(key, item);
  });

  return [...unique.values()]
    .sort(
      (a, b) =>
        new Date(b.published).getTime() - new Date(a.published).getTime()
    )
    .slice(0, 30);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405);
    }

    // DEBUG ROUTE
    if (path === "/api/news-debug") {
      const articles = await fetchFeed("Pakistan cricket", "pakistan");
      return json({
        success: articles.length > 0,
        parsedArticles: articles.length,
        firstTitle: articles[0]?.title || null,
        firstLink: articles[0]?.link || null,
        articles: articles.slice(0, 10)
      }, articles.length > 0 ? 200 : 502);
    }

    // MAIN NEWS ROUTE: /api/news?category=pakistan|psl|international|all
    if (path === "/api/news") {
      const category = (url.searchParams.get("category") || "all").toLowerCase();
      const articles = await getNews(category);
      return json({ success: true, category, count: articles.length, articles });
    }

    // ROOT
    if (path === "/") {
      return json({
        success: true,
        message: "CricketHuddle360 API chal rahi hai",
        routes: ["/api/news", "/api/news?category=pakistan", "/api/news?category=psl", "/api/news-debug"]
      });
    }

    return json({ error: "Route not found", path }, 404);
  }
};
