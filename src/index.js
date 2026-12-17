export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/api/scores") {
      return env.ASSETS.fetch(request);
    }
    if (!env.CRICKET_API_KEY) return new Response("Key not set", { status: 503 });
    const res = await fetch(
      `https://api.cricapi.com/v1/currentMatches?apikey=${env.CRICKET_API_KEY}&offset=0`,
      { cf: { cacheTtl: 900, cacheEverything: true } }
    );
    const json = await res.json().catch(() => ({}));
    if (json.status !== "success") return new Response("Unavailable", { status: 502 });
    return Response.json(json.data || []);
  }
};
