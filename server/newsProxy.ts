import type { IncomingMessage, ServerResponse } from "http";
import { handleArticleAccess, handleNewsRss, type NewsProxyResult } from "../api/_lib/newsProxyCore";

function sendResult(res: ServerResponse, result: NewsProxyResult) {
  res.statusCode = result.status;
  res.setHeader("Content-Type", result.contentType);
  if (result.cacheControl) {
    res.setHeader("Cache-Control", result.cacheControl);
  }
  res.end(result.body);
}

/**
 * Server-side news helpers:
 * - GET /api/news-rss?q=...  → Google News RSS XML (avoids browser CORS / broken public proxies)
 * - GET /api/article-access?url=... → lightweight reachability check for story links
 */
export function newsProxyMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url || "/", "http://localhost");
  const route = url.pathname;

  if (route !== "/api/news-rss" && route !== "/api/article-access") {
    next();
    return;
  }

  void (async () => {
    if (req.method !== "GET") {
      sendResult(res, {
        status: 405,
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify({ error: "Method not allowed." }),
        cacheControl: "public, max-age=300",
      });
      return;
    }

    if (route === "/api/news-rss") {
      sendResult(res, await handleNewsRss(url.searchParams.get("q")));
      return;
    }

    sendResult(res, await handleArticleAccess(url.searchParams.get("url")));
  })();
}
