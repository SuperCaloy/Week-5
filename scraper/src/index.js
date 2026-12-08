import { createConfig } from "./config.js";
import { createFetcher } from "./fetcher.js";
import { discoverCatalogue } from "./discover.js";
import { extractBookRecord } from "./extract.js";

async function main() {
  const config = createConfig();
  const fetcher = createFetcher(config);
  const discovery = await discoverCatalogue(fetcher, {
    startUrl: config.startUrl,
    allowedHost: config.allowedHost,
    maxPages: config.maxPages,
  });

  const rawRecords = [];
  for (const entry of discovery.entries) {
    const page = await fetcher.fetchPage(entry.productUrl);
    const record = extractBookRecord(page.html, {
      productUrl: entry.productUrl,
      sourcePage: entry.sourcePage,
      fetchedAt: page.fetchedAt,
    });
    rawRecords.push(record);
  }

  console.log(
    `catalogue_pages=${discovery.cataloguePages}, discovered=${discovery.discoveredCount}, unique_urls=${discovery.entries.length}, detail_pages=${rawRecords.length}`
  );
  if (rawRecords.length > 0) {
    console.log("Sample raw record:");
    console.log(JSON.stringify(rawRecords[0], null, 2));
  }
}

main().catch((err) => {
  console.error(`Run failed: ${err.message}`);
  process.exit(1);
});
