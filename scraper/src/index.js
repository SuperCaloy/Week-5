import { createConfig } from "./config.js";
import { createFetcher } from "./fetcher.js";
import { discoverCatalogue } from "./discover.js";
import { extractBookRecord } from "./extract.js";
import { normalizeRecord } from "./normalize.js";
import { validateRecords } from "./schema.js";
import { writeOutputFiles } from "./storage.js";

async function main() {
  const config = createConfig();
  const fetcher = createFetcher(config);
  const discovery = await discoverCatalogue(fetcher, {
    startUrl: config.startUrl,
    allowedHost: config.allowedHost,
    maxPages: config.maxPages,
  });

  const candidates = [];
  for (const entry of discovery.entries) {
    const page = await fetcher.fetchPage(entry.productUrl);
    const raw = extractBookRecord(page.html, {
      productUrl: entry.productUrl,
      sourcePage: entry.sourcePage,
      fetchedAt: page.fetchedAt,
    });
    candidates.push(normalizeRecord(raw));
  }

  const { valid, invalid } = validateRecords(candidates);
  const stored = await writeOutputFiles(config.outputDir, {
    books: valid,
    errors: invalid,
  });

  console.log(
    `catalogue_pages=${discovery.cataloguePages}, unique_urls=${discovery.entries.length}, valid_records=${stored.uniqueCount}, invalid_records=${invalid.length}`
  );
}

main().catch((err) => {
  console.error(`Run failed: ${err.message}`);
  process.exit(1);
});
