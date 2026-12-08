import { createConfig } from "./config.js";
import { createFetcher } from "./fetcher.js";
import { discoverCatalogue } from "./discover.js";
import { extractBookRecord } from "./extract.js";
import { normalizeRecord } from "./normalize.js";
import { validateRecords } from "./schema.js";
import {
  deduplicateByProductUrl,
  writeOutputFiles,
  writeRunReport,
} from "./storage.js";

export const BROKEN_DEMO_URL =
  "https://books.toscrape.com/catalogue/nonexistent-test-book-404/index.html";

export async function runPipeline({
  config: configOverrides,
  fetcher: customFetcher,
  includeBrokenUrl = false,
  logger = console,
} = {}) {
  const config = createConfig(configOverrides);
  const fetcher = customFetcher || createFetcher(config);

  const startedAt = new Date();
  const discovery = await discoverCatalogue(fetcher, {
    startUrl: config.startUrl,
    allowedHost: config.allowedHost,
    maxPages: config.maxPages,
  });

  const entries = [...discovery.entries];
  if (includeBrokenUrl) {
    entries.push({
      productUrl: BROKEN_DEMO_URL,
      sourcePage: config.startUrl,
    });
  }

  let pagesFetched = discovery.pagesFetched;
  let cacheHits = discovery.cacheHits;
  const candidates = [];
  const failures = [];

  for (const entry of entries) {
    try {
      const page = await fetcher.fetchPage(entry.productUrl);
      if (page.fromCache) {
        cacheHits += 1;
      } else {
        pagesFetched += 1;
      }
      const raw = extractBookRecord(page.html, {
        productUrl: entry.productUrl,
        sourcePage: entry.sourcePage,
        fetchedAt: page.fetchedAt,
      });
      candidates.push(normalizeRecord(raw));
    } catch (err) {
      const status = typeof err?.status === "number" ? err.status : null;
      const reason = err?.message || "Unknown page error";
      failures.push({
        url: entry.productUrl,
        status,
        reason,
      });
      logger.warn(`SKIP ${entry.productUrl}: ${reason}`);
    }
  }

  const { valid, invalid } = validateRecords(candidates);
  const uniqueBooks = deduplicateByProductUrl(valid);

  await writeOutputFiles(config.outputDir, {
    books: uniqueBooks,
    errors: invalid,
  });

  const finishedAt = new Date();
  const report = {
    started_at: startedAt.toISOString(),
    finished_at: finishedAt.toISOString(),
    duration_ms: finishedAt.getTime() - startedAt.getTime(),
    catalogue_pages: discovery.cataloguePages,
    discovered_urls: discovery.discoveredCount,
    unique_urls: discovery.entries.length,
    pages_fetched: pagesFetched,
    cache_hits: cacheHits,
    valid_records: uniqueBooks.length,
    invalid_records: invalid.length,
    failed_pages: failures.length,
    failures,
  };

  await writeRunReport(config.outputDir, report);

  return {
    books: uniqueBooks,
    errors: invalid,
    report,
  };
}
