# Polite Scraper (FlyRank Week 5, Assignment A9)

A polite 7-stage Node.js scraping pipeline that downloads the first 3 catalogue pages of Books to Scrape, extracts all 60 unique books, normalizes and validates every record against a Zod schema, survives broken pages without crashing, and writes an honest run report.

## Target classification

- **Target site:** `https://books.toscrape.com` (listed on `https://toscrape.com` as a "Web Scraping Sandbox": a fictional bookstore explicitly built as a safe place for learners and developers to practice and validate scraping code).
- **Why:** Practice building a polite, deterministic scraping pipeline (classify, fetch, cache, discover, extract, normalize, validate, store, report) for FlyRank Backend Track Week 5 Assignment A9.
- **Scope:** Strictly limited to the first 3 catalogue pages (`page-1.html`, `page-2.html`, `page-3.html`) discovered via the catalogue's own `next` link, and the 60 unique book detail pages linked from those three pages.
- **Data collected:** Public fictional catalogue fields only (`title`, `product_url`, `price_text`, `price_gbp`, `availability_text`, `rating_text`, `description`, `source_page`, `fetched_at`). No personal data, accounts, or private content exist on this site.
- **Robots check (`https://books.toscrape.com/robots.txt`):** Requested once on 2026-12-08; server returned HTTP `404 Not Found` (`no robots file found`). A missing `robots.txt` file is not permission, it is just a missing file; permission comes from the explicit sandbox statement on `https://toscrape.com`.
- **Appropriateness:** Scraping this target is appropriate here because Books to Scrape is a public, fictional sandbox explicitly created for scraping practice, and we keep requests strictly bounded to three catalogue pages with polite caching and delays.

I will not reuse this code on another site without checking its rules and terms first.

## Lane & Quick Start

- **Language lane:** JavaScript (Node.js 20+, tested on Node.js `v22.20.0`)
- **Libraries:** Built-in `fetch`, `cheerio` (HTML parsing), `zod` (schema validation), built-in `node:test` (unit and fixture tests)

Run the full pipeline in one copy-pasteable command (under 5 minutes on a cold cache, under 1 second on subsequent cached runs):

```bash
cd scraper && npm install && npm start
```

Optional commands:

```bash
# Run offline unit and HTML fixture tests
npm test

# Demonstrate Stage 5 failure survival with one synthetic broken URL (non-retried 404)
npm run start:broken-demo

# Customize the User-Agent repository URL if desired
SCRAPER_REPO_URL="https://github.com/<your-user>/<your-repo>" npm start
```

Outputs are written to `scraper/output/`:
- `output/books.json`: 60 unique, schema-validated book records (idempotent across reruns)
- `output/errors.json`: records that fail schema validation, together with the exact validation reason
- `output/run-report.json`: start time, finish time, duration, page counts, cache hits, valid/invalid counts, and failed pages

## Record Schema

Every record in `output/books.json` is validated by `BookRecordSchema` (`scraper/src/schema.js`) before storage:

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `title` | `string` (non-empty, trimmed) | Yes | Book title extracted from `.product_main h1` |
| `product_url` | `string` (`https://` URL) | Yes | Canonical absolute book URL (unique record identity) |
| `price_text` | `string` (non-empty) | Yes | Raw price string as scraped (for example `"£51.77"`) |
| `price_gbp` | `number` (finite, `>= 0`) | Yes | Normalized numeric price in GBP (for example `51.77`) |
| `availability_text` | `string` (non-empty) | Yes | Raw availability text from `.product_main` |
| `rating_text` | `"One" \| "Two" \| "Three" \| "Four" \| "Five"` | Yes | Star rating word from `.product_main p.star-rating` |
| `description` | `string \| null` | Key always present (nullable) | Product description paragraph, or `null` when absent |
| `source_page` | `string` (`https://` URL) | Yes | Provenance: catalogue page URL where the book was discovered |
| `fetched_at` | `string` (ISO 8601 UTC) | Yes | Provenance: timestamp when the detail page was fetched |

## Politeness Rules Followed

- **Identifying `User-Agent`:** Every live HTTP request sends `FlyRankInternship-A9/1.0 (+<repo-url>)`.
- **Rate limiting (`delayMs`):** Waits at least `500 ms` between real network requests. Local cache hits have zero delay.
- **Timeout:** Every request enforces a `10000 ms` `AbortSignal.timeout` so a stalled server never hangs the job.
- **Strict status checking:** Only HTTP `200` responses are cached or parsed as HTML.
- **Local cache (`cache/`):** Successful responses and their `fetched_at` metadata are saved under `scraper/cache/` (git-ignored) so development and reruns avoid hitting the site repeatedly.
- **Polite retries:** Retries once (after `1000 ms`) only on timeout or `5xx` server errors. Never retries HTTP `404` or `403`.
- **Host & scheme guard:** Only `https://` links staying on `books.toscrape.com` are accepted during discovery.

## Why This Assignment Needed No Browser

The data is already in the HTML the server sends, so a browser would only add cost.

## Honest Limitation

Extraction relies on Books to Scrape's static HTML structure (`article.product_page .product_main`, `#product_description + p`, and `ul.pager li.next a`), so a markup redesign would cause records to fail validation and route into `output/errors.json` rather than silently succeeding; additionally, requests run sequentially across a fixed 3-page scope with a single retry rather than a full production backoff/queue system.

## Proof: Sample `run-report.json`

Clean run (all 63 pages served from local cache, 60 validated unique records):

```json
{
  "started_at": "2026-12-08T10:04:20.671Z",
  "finished_at": "2026-12-08T10:04:20.907Z",
  "duration_ms": 236,
  "catalogue_pages": 3,
  "discovered_urls": 60,
  "unique_urls": 60,
  "pages_fetched": 0,
  "cache_hits": 63,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": 0,
  "failures": []
}
```

Broken-page survival run (`npm run start:broken-demo`, appending 1 synthetic nonexistent URL):

```json
{
  "started_at": "2026-12-08T10:04:09.368Z",
  "finished_at": "2026-12-08T10:04:10.580Z",
  "duration_ms": 1212,
  "catalogue_pages": 3,
  "discovered_urls": 60,
  "unique_urls": 60,
  "pages_fetched": 0,
  "cache_hits": 63,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": 1,
  "failures": [
    {
      "url": "https://books.toscrape.com/catalogue/nonexistent-test-book-404/index.html",
      "status": 404,
      "reason": "Unexpected HTTP status 404 for https://books.toscrape.com/catalogue/nonexistent-test-book-404/index.html"
    }
  ]
}
```

## Ethics Note

When an official API or documented data export exists, use it instead of scraping HTML. Never bypass authentication, paywalls, rate limits, or access blocks, always check a site's terms and `robots.txt` before collecting anything, and collect only the minimal public fields required for the task.
