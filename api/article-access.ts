import { handleArticleAccess } from "./_lib/newsProxyCore";

export const config = {
  runtime: "edge",
};

/**
 * Vercel Edge: GET /api/article-access?url=...
 * Same reachability gate the local Express middleware uses.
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

  const articleUrl = new URL(request.url).searchParams.get("url");
  const result = await handleArticleAccess(articleUrl);
  const headers: Record<string, string> = {
    "Content-Type": result.contentType,
  };
  if (result.cacheControl) headers["Cache-Control"] = result.cacheControl;

  return new Response(result.body, {
    status: result.status,
    headers,
  });
}
