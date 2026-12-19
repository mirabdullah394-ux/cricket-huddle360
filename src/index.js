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
  try {
    const url = "https://news.google.com/rss/search?q=" +
      encodeURIComponent(query) + "&hl=en-PK&gl=PK&ceid=PK:en";
    const response = await fetch(url);
    if (!response.ok) return [];
    const xml = await response.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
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
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405);
    }

    if (path === "/api/news-debug") {
      const testUrl = "https://news.google.com/rss/search?q=" +
        encodeURIComponent("Pakistan cricket") + "&hl=en-PK&gl=PK&ceid=PK:en";
      const response = await fetch(testUrl);
      const xml = await response.text();
      const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
      const first = items[0]?.[1] || "";
      return json({
        httpStatus: response.status,
        xmlLength: xml.length,
        itemsFound: items.length,
        firstTitle: getTag(first, "title"),
        firstLink: getTag(first, "link"),
        preview: xml.slice(0, 500)
      });
    }

    if (path === "/api/news") {
      const category = (url.searchParams.get("category") || "all").toLowerCase();
      const articles = await getNews(category);
      return json({ success: articles.length > 0, category, count: articles.length, articles });
    }

    if (path === "/") {
      return json({ success: true, message: "CricketHuddle360 API chal rahi hai" });
    }

    return json({ error: "Route not found", path }, 404);
  }
};
