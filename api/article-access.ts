import { handleArticleAccess } from "../server/newsProxyCore";

type VercelRequestLike = {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
};

type VercelResponseLike = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
};

function queryParam(query: VercelRequestLike["query"], key: string): string | undefined {
  const value = query?.[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0];
  return undefined;
}

/**
 * Vercel serverless: GET /api/article-access?url=...
 * Same reachability gate the local Express middleware uses.
 */
export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.end(JSON.stringify({ error: "Method not allowed." }));
    return;
  }

  const result = await handleArticleAccess(queryParam(req.query, "url"));
  res.statusCode = result.status;
  res.setHeader("Content-Type", result.contentType);
  if (result.cacheControl) res.setHeader("Cache-Control", result.cacheControl);
  res.end(result.body);
}
