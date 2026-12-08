import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  resolveSafeUrl,
  parseCataloguePage,
  discoverCatalogue,
} from "../src/discover.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, "fixtures");

test("resolveSafeUrl converts relative links to absolute URLs and blocks unsafe or off-host URLs", () => {
  const pageUrl = "https://books.toscrape.com/catalogue/page-1.html";

  assert.equal(
    resolveSafeUrl("a-light-in-the-attic_1000/index.html", pageUrl, "books.toscrape.com"),
    "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html"
  );
  assert.equal(
    resolveSafeUrl("../catalogue/tipping-the-velvet_999/index.html", pageUrl, "books.toscrape.com"),
    "https://books.toscrape.com/catalogue/tipping-the-velvet_999/index.html"
  );
  assert.equal(resolveSafeUrl("javascript:alert(1)", pageUrl, "books.toscrape.com"), null);
  assert.equal(resolveSafeUrl("mailto:test@example.com", pageUrl, "books.toscrape.com"), null);
  assert.equal(
    resolveSafeUrl("https://evil.example/catalogue/book/index.html", pageUrl, "books.toscrape.com"),
    null
  );
});

test("parseCataloguePage extracts safe book URLs and absolute next link from fixture", async () => {
  const html = await fs.readFile(
    path.join(FIXTURES_DIR, "catalogue-page-1.html"),
    "utf8"
  );
  const pageUrl = "https://books.toscrape.com/catalogue/page-1.html";
  const result = parseCataloguePage(html, pageUrl, "books.toscrape.com");

  assert.deepEqual(result.bookUrls, [
    "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html",
    "https://books.toscrape.com/catalogue/tipping-the-velvet_999/index.html",
  ]);
  assert.equal(result.nextUrl, "https://books.toscrape.com/catalogue/page-2.html");
});

test("discoverCatalogue follows next link up to maxPages and deduplicates URLs", async () => {
  const pages = new Map([
    [
      "https://books.toscrape.com/catalogue/page-1.html",
      `<ol class="row">
        <li><article class="product_pod"><h3><a href="book-a_1/index.html">A</a></h3></article></li>
        <li><article class="product_pod"><h3><a href="book-b_2/index.html">B</a></h3></article></li>
      </ol><ul class="pager"><li class="next"><a href="page-2.html">next</a></li></ul>`,
    ],
    [
      "https://books.toscrape.com/catalogue/page-2.html",
      `<ol class="row">
        <li><article class="product_pod"><h3><a href="book-b_2/index.html">B dup</a></h3></article></li>
        <li><article class="product_pod"><h3><a href="book-c_3/index.html">C</a></h3></article></li>
      </ol><ul class="pager"><li class="next"><a href="page-3.html">next</a></li></ul>`,
    ],
    [
      "https://books.toscrape.com/catalogue/page-3.html",
      `<ol class="row">
        <li><article class="product_pod"><h3><a href="book-d_4/index.html">D</a></h3></article></li>
      </ol><ul class="pager"><li class="next"><a href="page-4.html">next</a></li></ul>`,
    ],
    [
      "https://books.toscrape.com/catalogue/page-4.html",
      `<ol class="row">
        <li><article class="product_pod"><h3><a href="book-e_5/index.html">E</a></h3></article></li>
      </ol>`,
    ],
  ]);

  const visited = [];
  const fakeFetcher = {
    async fetchPage(url, opts) {
      visited.push({ url, label: opts?.cacheLabel });
      return {
        url,
        html: pages.get(url),
        status: 200,
        fromCache: false,
        bytes: 100,
        fetchedAt: "2026-12-08T10:00:00.000Z",
      };
    },
  };

  const discovered = await discoverCatalogue(fakeFetcher, {
    startUrl: "https://books.toscrape.com/catalogue/page-1.html",
    allowedHost: "books.toscrape.com",
    maxPages: 3,
  });

  assert.equal(discovered.cataloguePages, 3);
  assert.equal(discovered.discoveredCount, 5);
  assert.equal(discovered.entries.length, 4);
  assert.deepEqual(
    visited.map((v) => v.label),
    ["catalogue-page-1", "catalogue-page-2", "catalogue-page-3"]
  );
  assert.equal(
    discovered.entries[1].sourcePage,
    "https://books.toscrape.com/catalogue/page-1.html"
  );
});
