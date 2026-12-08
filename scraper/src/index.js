import { createConfig } from "./config.js";
import { createFetcher } from "./fetcher.js";
import { discoverCatalogue } from "./discover.js";

async function main() {
  const config = createConfig();
  const fetcher = createFetcher(config);
  const result = await discoverCatalogue(fetcher, {
    startUrl: config.startUrl,
    allowedHost: config.allowedHost,
    maxPages: config.maxPages,
  });

  console.log(
    `catalogue_pages=${result.cataloguePages}, discovered=${result.discoveredCount}, unique_urls=${result.entries.length} (fetched=${result.pagesFetched}, cache_hits=${result.cacheHits})`
  );
}

main().catch((err) => {
  console.error(`Run failed: ${err.message}`);
  process.exit(1);
});
