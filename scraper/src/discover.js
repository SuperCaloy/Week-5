import * as cheerio from "cheerio";

export function resolveSafeUrl(href, baseUrl, allowedHost) {
  if (!href || typeof href !== "string") {
    return null;
  }
  try {
    const resolved = new URL(href.trim(), baseUrl);
    if (resolved.protocol !== "https:") {
      return null;
    }
    if (allowedHost && resolved.hostname !== allowedHost) {
      return null;
    }
    resolved.hash = "";
    return resolved.href;
  } catch {
    return null;
  }
}

export function parseCataloguePage(html, pageUrl, allowedHost) {
  const $ = cheerio.load(html);
  const bookUrls = [];

  $("ol.row article.product_pod h3 a[href]").each((_idx, el) => {
    const href = $(el).attr("href");
    const absoluteUrl = resolveSafeUrl(href, pageUrl, allowedHost);
    if (absoluteUrl) {
      bookUrls.push(absoluteUrl);
    }
  });

  const nextHref = $("ul.pager li.next a[href]").first().attr("href");
  const nextUrl = resolveSafeUrl(nextHref, pageUrl, allowedHost);

  return { bookUrls, nextUrl };
}

export async function discoverCatalogue(
  fetcher,
  { startUrl, allowedHost, maxPages = 3 }
) {
  const seenUrls = new Set();
  const entries = [];
  let currentUrl = startUrl;
  let cataloguePages = 0;
  let discoveredCount = 0;
  let pagesFetched = 0;
  let cacheHits = 0;

  while (currentUrl && cataloguePages < maxPages) {
    cataloguePages += 1;
    const pageResult = await fetcher.fetchPage(currentUrl, {
      cacheLabel: `catalogue-page-${cataloguePages}`,
    });

    if (pageResult.fromCache) {
      cacheHits += 1;
    } else {
      pagesFetched += 1;
    }

    const { bookUrls, nextUrl } = parseCataloguePage(
      pageResult.html,
      currentUrl,
      allowedHost
    );

    discoveredCount += bookUrls.length;
    for (const productUrl of bookUrls) {
      if (!seenUrls.has(productUrl)) {
        seenUrls.add(productUrl);
        entries.push({ productUrl, sourcePage: currentUrl });
      }
    }

    currentUrl = nextUrl;
  }

  return {
    cataloguePages,
    discoveredCount,
    entries,
    pagesFetched,
    cacheHits,
  };
}
