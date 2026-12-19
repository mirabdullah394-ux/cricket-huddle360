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
    { url: "https://www.espncricinfo.com/rss/content/story/feeds/7.xml", source: "ESPNcricinfo" },
    { url: "https://www.dawn.com/feeds/sport", source: "Dawn" }
  ],
  international: [
    { url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml", source: "ESPNcricinfo" },
    { url: "https://feeds.bbci.co.uk/sport/cricket/rss.xml", source: "BBC Sport" }
  ],
  psl: [
    { url: "https://www.espncricinfo.com/rss/content/story/feeds/7.xml", source: "ESPNcricinfo" },
    { url: "https://www.dawn.com/feeds/sport", source: "Dawn" }
  ]
};
FEEDS.all = [...FEEDS.pakistan, ...FEEDS.international];

async function fetchFeed(feed, category) {
  try {
    const response = await fetch(feed.url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Accept": "application/rss+xml, application/xml, text/xml" }
    });
    if (!response.ok) return { articles: [], debug: { source: feed.source, status: response.status, items: 0 } };

    const xml = await response.text();
    const articles = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
      .map((match) => {
        const item = match[1];
        return {
          title: getTag(item, "title"),
          link: getTag(item, "link") || getTag(item, "guid"),
          published: getTag(item, "pubDate"),
          description: getTag(item, "description"),
          source: feed.source,
          category
        };
      })
      .filter((item) => item.title && item.link);

    return { articles, debug: { source: feed.source, status: response.status, length: xml.length, items: articles.length } };
  } catch (error) {
    return { articles: [], debug: { source: feed.source, status: 0, error: error.message, items: 0 } };
  }
}

async function getNews(category) {
  const feeds = FEEDS[category] || FEEDS.all;
  const results = await Promise.all(feeds.map((f) => fetchFeed(f, category)));
  let articles = results.flatMap((r) => r.articles);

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

  return {
    articles: [...unique.values()]
      .sort((a, b) => new Date(b.published) - new Date(a.published))
      .slice(0, 30),
    debug: results.map((r) => r.debug)
  };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405);
    }

    if (path === "/api/news") {
      const category = (url.searchParams.get("category") || "all").toLowerCase();
      const { articles, debug } = await getNews(category);
      return json({ success: articles.length > 0, category, count: articles.length, debug, articles });
    }

    if (path === "/") {
      return json({ success: true, message: "CricketHuddle360 API chal rahi hai" });
    }

    return json({ error: "Route not found", path }, 404);
  }
};
