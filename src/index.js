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

    const response = await fetch(url);

    if (!response.ok) {
      console.error("News feed unavailable:", query, response.status);
      return [];
    }

    const xml = await response.text();
    console.log("Feed:", query, "Status:", response.status, "Length:", xml.length);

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




  }
};
