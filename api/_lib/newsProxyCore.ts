/**
 * Shared news-proxy logic used by:
 * - Vercel serverless routes under /api (must live in api/_lib so Vercel bundles it)
 * - Express / Vite middleware (local + Node host)
 */

const GOOGLE_NEWS_HOST = "news.google.com";
const BOT_UA = "FlushReportNewsBot/1.0 (+https://theflushreport.com)";

export type NewsProxyResult = {
  status: number;
  contentType: string;
  body: string;
  cacheControl?: string;
};

function jsonResult(status: number, body: unknown): NewsProxyResult {
  return {
    status,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify(body),
    cacheControl: "public, max-age=300",
  };
}

function textResult(status: number, body: string, contentType: string): NewsProxyResult {
  return {
    status,
    contentType,
    body,
    cacheControl: "public, max-age=300",
  };
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "0.0.0.0" || host === "::1" || host === "[::1]") return true;
  if (/^127\.\d+\.\d+\.\d+$/.test(host)) return true;
  if (/^10\.\d+\.\d+\.\d+$/.test(host)) return true;
  if (/^192\.168\.\d+\.\d+$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(host)) return true;
  if (/^169\.254\.\d+\.\d+$/.test(host)) return true;
  return false;
}

function parseSafeHttpUrl(raw: string | null): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (isPrivateHostname(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** GET /api/news-rss?q=... → Google News RSS XML */
export async function handleNewsRss(queryRaw: string | null | undefined): Promise<NewsProxyResult> {
  try {
    const query = queryRaw?.trim() || "";
    if (!query || query.length > 240) {
      return jsonResult(400, { error: "Provide a search query under 240 characters." });
    }

    const rssUrl = new URL("https://news.google.com/rss/search");
    rssUrl.searchParams.set("q", query);
    rssUrl.searchParams.set("hl", "en-US");
    rssUrl.searchParams.set("gl", "US");
    rssUrl.searchParams.set("ceid", "US:en");

    if (rssUrl.hostname !== GOOGLE_NEWS_HOST) {
      return jsonResult(400, { error: "Unexpected RSS host." });
    }

    const response = await fetchWithTimeout(
      rssUrl.toString(),
      {
        headers: {
          "User-Agent": BOT_UA,
          Accept: "application/rss+xml, application/xml, text/xml, */*",
        },
      },
      12_000,
    );

    if (!response.ok) {
      return jsonResult(502, { error: `Upstream news search failed (${response.status}).` });
    }

    const xml = await response.text();
    if (!/<rss[\s>]/i.test(xml) && !/<item[\s>]/i.test(xml)) {
      return jsonResult(502, { error: "Upstream news search returned a non-RSS body." });
    }

    return textResult(200, xml, "application/rss+xml; charset=utf-8");
  } catch {
    return jsonResult(502, { error: "News search proxy failed." });
  }
}

/** GET /api/article-access?url=... → lightweight reachability check */
export async function handleArticleAccess(urlRaw: string | null | undefined): Promise<NewsProxyResult> {
  try {
    const articleUrl = parseSafeHttpUrl(urlRaw ?? null);
    if (!articleUrl) {
      return jsonResult(400, { error: "Provide a public http(s) article URL." });
    }

    const response = await fetchWithTimeout(
      articleUrl.toString(),
      {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": BOT_UA,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      },
      8_000,
    );

    const sample = (await response.text()).slice(0, 2500);
    const denied =
      /access denied/i.test(sample) ||
      /\b403\b/.test(sample) ||
      /forbidden/i.test(sample) ||
      /request blocked/i.test(sample) ||
      /captcha/i.test(sample) ||
      /permission denied/i.test(sample) ||
      /not authorized/i.test(sample);

    return jsonResult(200, {
      accessible: response.ok && !denied,
      status: response.status,
      reason: !response.ok ? `http_${response.status}` : denied ? "access_denied_marker" : "ok",
    });
  } catch {
    // Reachability checks should not wipe the whole live drop when a host is flaky.
    return jsonResult(200, { accessible: true, reason: "unverified" });
  }
}
