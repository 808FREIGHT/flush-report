import { handleNewsRss } from "./_lib/newsProxyCore";

export const config = {
  runtime: "edge",
};

/**
 * Vercel Edge: GET /api/news-rss?q=...
 * Keeps the client-side daily scrape working on static Vercel hosting.
 */
export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed." }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  }

  const query = new URL(request.url).searchParams.get("q");
  const result = await handleNewsRss(query);
  const headers: Record<string, string> = {
    "Content-Type": result.contentType,
  };
  if (result.cacheControl) headers["Cache-Control"] = result.cacheControl;

  return new Response(result.body, {
    status: result.status,
    headers,
  });
}
