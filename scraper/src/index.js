import { createConfig } from "./config.js";
import { createFetcher } from "./fetcher.js";

async function main() {
  const config = createConfig();
  const fetcher = createFetcher(config);
  const result = await fetcher.fetchPage(config.startUrl, {
    cacheLabel: "catalogue-page-1",
  });
  const tag = result.fromCache ? "CACHE HIT" : "FETCH";
  console.log(`${tag} ${result.url} (${result.bytes} bytes)`);
}

main().catch((err) => {
  console.error(`Run failed: ${err.message}`);
  process.exit(1);
});
