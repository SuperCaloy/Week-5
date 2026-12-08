# Polite Scraper (FlyRank Week 5, Assignment A9)

A polite 7-stage Node.js scraping pipeline targeting the Books to Scrape practice sandbox.

## Target classification

- **Target site:** `https://books.toscrape.com` (listed on `https://toscrape.com` as a "Web Scraping Sandbox": a fictional bookstore explicitly built as a safe place for learners and developers to practice and validate scraping code).
- **Why:** Practice building a polite, deterministic scraping pipeline (classify, fetch, cache, discover, extract, normalize, validate, store, report) for FlyRank Backend Track Week 5 Assignment A9.
- **Scope:** Strictly limited to the first 3 catalogue pages (`page-1.html`, `page-2.html`, `page-3.html`) and the 60 unique book detail pages linked from those three pages.
- **Data collected:** Public fictional catalogue fields only (`title`, `product_url`, `price_text`, `price_gbp`, `availability_text`, `rating_text`, `description`, `source_page`, `fetched_at`). No personal data, accounts, or private content exist on this site.
- **Robots check (`https://books.toscrape.com/robots.txt`):** Requested once on 2026-12-08; server returned HTTP `404 Not Found` (`no robots file found`). A missing `robots.txt` file is not permission, it is just a missing file; permission comes from the explicit sandbox statement on `https://toscrape.com`.
- **Appropriateness:** Scraping this target is appropriate here because Books to Scrape is a public, fictional sandbox explicitly created for scraping practice, and we keep requests strictly bounded to three catalogue pages with polite caching and delays.

I will not reuse this code on another site without checking its rules and terms first.
