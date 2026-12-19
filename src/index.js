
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
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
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

async function getNews(category) {
  const searches = {
    pakistan: ["Pakistan cricket"],
    international: ["International cricket news"],
    psl: ["Pakistan Super League 2027 PSL"],
    all: [
      "Pakistan cricket",
      "International cricket news",
      "Pakistan Super League 2027 PSL"
    ]
  };

  const selected = searches[category] || searches.all;


const feeds = await Promise.all(
  selected.map(async (query) => {
    try {
      const url =
        "https://news.google.com/rss/search?q=" +
        encodeURIComponent(query) +
        "&hl=en-PK&gl=PK&ceid=PK:en";

      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 CricketHuddle360/1.0"
        },
        cf: {
          cacheTtl: 900,
          cacheEverything: true
        }
      });

      if (!response.ok) {
        console.error("News feed unavailable:", query, response.status);
        return [];
      }

      const xml = await response.text();

      return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
        .map(match => {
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
        .filter(item => item.title && item.link);

    } catch (error) {
      console.error("News fetch error:", query, error);
      return [];
    }
  })
);

     

  return [...unique.values()]
    .sort((a, b) =>
      new Date(b.published).getTime() -
      new Date(a.published).getTime()
    )
    .slice(0, 30);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (path === "/api/news") {
      try {
        const category = url.searchParams.get("category") || "all";
        const news = await getNews(category);

        return json({
          success: true,
          category,
          count: news.length,
          updated: new Date().toISOString(),
          articles: news
        });
      } catch (error) {
        return json({
          success: false,
          error: "Unable to fetch cricket news",
          articles: []
        }, 502);
      }
    }

    if (path === "/api/scores") {
      if (!env.CRICКET_API_KEY && !env.CRICKET_API_KEY) {
        return json({ error: "Cricket API key not set" }, 503);
      }

      const apiKey = env.CRICKET_API_KEY || env.CRICКET_API_KEY;

      try {
        const response = await fetch(
          `https://api.cricapi.com/v1/currentMatches?apikey=${apiKey}&offset=0`,
          { cf: { cacheTtl: 900, cacheEverything: true } }
        );

        const data = await response.json();

        if (data.status !== "success") {
          return json({ error: "Score service unavailable" }, 502);
        }

        return json(data.data || []);
      } catch (error) {
        return json({ error: "Unable to fetch scores" }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
