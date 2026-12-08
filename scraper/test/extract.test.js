import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { extractBookRecord } from "../src/extract.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, "fixtures");

test("extractBookRecord scopes to product_page and ignores decoy related prices", async () => {
  const html = await fs.readFile(path.join(FIXTURES_DIR, "book-valid.html"), "utf8");
  const record = extractBookRecord(html, {
    productUrl: "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html",
    sourcePage: "https://books.toscrape.com/catalogue/page-1.html",
    fetchedAt: "2026-12-08T10:00:00.000Z",
  });

  assert.deepEqual(record, {
    title: "A Light in the Attic",
    product_url: "https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html",
    price_text: "£51.77",
    availability_text: "In stock (22 available)",
    rating_text: "Three",
    description: "It's hard to imagine a world without A Light in the Attic.",
    source_page: "https://books.toscrape.com/catalogue/page-1.html",
    fetched_at: "2026-12-08T10:00:00.000Z",
  });
  assert.equal(Object.keys(record).length, 8);
});

test("extractBookRecord returns null for missing description and collapses extra whitespace", async () => {
  const html = await fs.readFile(
    path.join(FIXTURES_DIR, "book-missing-description.html"),
    "utf8"
  );
  const record = extractBookRecord(html, {
    productUrl: "https://books.toscrape.com/catalogue/no-desc_1/index.html",
    sourcePage: "https://books.toscrape.com/catalogue/page-2.html",
    fetchedAt: "2026-12-08T10:05:00.000Z",
  });

  assert.equal(Object.hasOwn(record, "description"), true);
  assert.equal(record.description, null);
  assert.equal(record.title, "The Book Without Description");
  assert.equal(record.price_text, "£14.20");
  assert.equal(record.availability_text, "In stock (5 available)");
  assert.equal(record.rating_text, "Five");
  assert.equal(Object.keys(record).length, 8);
});
