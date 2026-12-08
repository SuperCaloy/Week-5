import { runPipeline } from "./pipeline.js";

async function main() {
  const includeBrokenUrl = process.argv.includes("--include-broken-url");
  const { report } = await runPipeline({ includeBrokenUrl });

  console.log(
    `catalogue_pages=${report.catalogue_pages}, discovered=${report.discovered_urls}, unique_urls=${report.unique_urls}, pages_fetched=${report.pages_fetched}, cache_hits=${report.cache_hits}, valid_records=${report.valid_records}, invalid_records=${report.invalid_records}, failed_pages=${report.failed_pages}, duration_ms=${report.duration_ms}`
  );
}

main().catch((err) => {
  console.error(`Run failed: ${err.message}`);
  process.exit(1);
});
