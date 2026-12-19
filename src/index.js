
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
    new RegExp(
      `<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`,
      "i"
    )
  );

  return match ? decodeHTML(match[1]) : "";
}

// FETCH CRICKET NEWS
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

  // Fetch news feeds independently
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
          console.error(
            "News feed unavailable:",
            query,
            response.status
          );
          return [];
        }

        const xml = await response.text();

        return [...xml.matchAll(
          /<item\b[^>]*>([\s\S]*?)<\/item>/gi
        )]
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

  // REMOVE DUPLICATE ARTICLES
  const unique = new Map();

  feeds.flat().forEach(item => {
    const key = item.link || item.title;

    if (!unique.has(key)) {
      unique.set(key, item);
    }
  });

  // SORT NEWS BY DATE
  return [...unique.values()]
    .sort((a, b) =>
      new Date(b.published).getTime() -
      new Date(a.published).getTime()
    )
    .slice(0, 30);
}

// CLOUDFLARE WORKER
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405);
    }
    
if (path === "/api/news-debug") {

if (path === "/api/news-debug") {
  try {
    const testUrl =
      "https://news.google.com/rss/search?q=" +
      encodeURIComponent("Pakistan cricket") +
      "&hl=en-PK&gl=PK&ceid=PK:en";

    const response = await fetch(testUrl);

    const xml = await response.text();

    const items = [
      ...xml.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)
    ];

    const firstItem = items[0]?.[0] || "";

    const parsed = items.map(match => {
      const item = match[0];

      return {
        title: getTag(item, "title"),
        link: getTag(item, "link"),
        published: getTag(item, "pubDate")
      };
    });

    return json({
      success: response.ok,
      httpStatus: response.status,
      rssItemsFound: items.length,
      firstTitle: getTag(firstItem, "title"),
      firstLink: getTag(firstItem, "link"),
      parsedArticles: parsed.filter(
        item => item.title && item.link
      ).length,
      sampleArticle: parsed[0] || null
    });

  } catch (error) {
    return json({
      success: false,
      error: String(error)
    }, 502);
  }
}
