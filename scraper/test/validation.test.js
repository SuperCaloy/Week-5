import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { extractBookRecord } from "../src/extract.js";
import { parsePriceGbp, normalizeRecord } from "../src/normalize.js";
import { BookRecordSchema, validateRecords } from "../src/schema.js";
import { deduplicateByProductUrl, writeOutputFiles } from "../src/storage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, "fixtures");

test("parsePriceGbp parses GBP prices, handles encoding artifacts, and rejects invalid input", () => {
  assert.equal(parsePriceGbp("£51.77"), 51.77);
  assert.equal(parsePriceGbp("  Â£12.50  "), 12.5);
  assert.equal(parsePriceGbp("£0.00"), 0);
  assert.equal(parsePriceGbp(""), null);
  assert.equal(parsePriceGbp("Free"), null);
  assert.equal(parsePriceGbp("$10.00"), null);
  assert.equal(parsePriceGbp("Not a price"), null);
});

test("BookRecordSchema accepts valid normalized record with null description", () => {
  const normalized = normalizeRecord({
    title: "A Light in the Attic",
    product_url: "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html",
    price_text: "£51.77",
    availability_text: "In stock (22 available)",
    rating_text: "Three",
    description: null,
    source_page: "https://books.toscrape.com/catalogue/page-1.html",
    fetched_at: "2026-12-08T10:00:00.000Z",
  });

  const parsed = BookRecordSchema.safeParse(normalized);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.price_gbp, 51.77);
  assert.equal(parsed.data.price_text, "£51.77");
  assert.equal(parsed.data.description, null);
});

test("malformed fixture fails schema validation and routes to errors rather than books", async () => {
  const html = await fs.readFile(path.join(FIXTURES_DIR, "book-malformed.html"), "utf8");
  const raw = extractBookRecord(html, {
    productUrl: "https://books.toscrape.com/catalogue/broken_1/index.html",
    sourcePage: "https://books.toscrape.com/catalogue/page-1.html",
    fetchedAt: "2026-12-08T10:00:00.000Z",
  });
  const candidate = normalizeRecord(raw);
  const { valid, invalid } = validateRecords([candidate]);

  assert.equal(valid.length, 0);
  assert.equal(invalid.length, 1);
  assert.equal(
    invalid[0].product_url,
    "https://books.toscrape.com/catalogue/broken_1/index.html"
  );
  assert.ok(invalid[0].reason.length > 0);
  assert.ok(Array.isArray(invalid[0].issues) && invalid[0].issues.length > 0);
});

test("deduplicateByProductUrl and writeOutputFiles stay idempotent across reruns", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-stage4-"));
  try {
    const bookA = {
      title: "Book A",
      product_url: "https://books.toscrape.com/catalogue/book-a_1/index.html",
      price_text: "£10.00",
      price_gbp: 10,
      availability_text: "In stock (1 available)",
      rating_text: "Four",
      description: "First version",
      source_page: "https://books.toscrape.com/catalogue/page-1.html",
      fetched_at: "2026-12-08T10:00:00.000Z",
    };
    const bookADuplicate = { ...bookA, description: "Duplicate entry" };
    const bookB = {
      ...bookA,
      title: "Book B",
      product_url: "https://books.toscrape.com/catalogue/book-b_2/index.html",
    };

    const unique = deduplicateByProductUrl([bookA, bookADuplicate, bookB]);
    assert.equal(unique.length, 2);

    await writeOutputFiles(tempDir, { books: [bookA, bookADuplicate, bookB], errors: [] });
    await writeOutputFiles(tempDir, { books: [bookA, bookB], errors: [] });

    const savedBooks = JSON.parse(
      await fs.readFile(path.join(tempDir, "books.json"), "utf8")
    );
    const savedErrors = JSON.parse(
      await fs.readFile(path.join(tempDir, "errors.json"), "utf8")
    );
    assert.equal(savedBooks.length, 2);
    assert.deepEqual(savedErrors, []);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
