import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createFetcher, FetchError } from "../src/fetcher.js";
import { runPipeline } from "../src/pipeline.js";

test("fetcher retries once on 5xx and timeout, but never retries 404 or 403", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-stage5-retry-"));
  try {
    // Case 1: 500 -> 200 succeeds after 1 retry
    let calls500 = 0;
    const sleepCalls = [];
    const fetcher500 = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 500,
      retryDelayMs: 250,
      cacheDir: path.join(tempDir, "c1"),
      fetchImpl: async () => {
        calls500 += 1;
        if (calls500 === 1) {
          return new Response("Server Error", { status: 500 });
        }
        return new Response("<html>recovered</html>", { status: 200 });
      },
      sleepImpl: async (ms) => sleepCalls.push(ms),
    });

    const recovered = await fetcher500.fetchPage(
      "https://books.toscrape.com/catalogue/retry-500/index.html"
    );
    assert.equal(recovered.status, 200);
    assert.equal(calls500, 2);
    assert.deepEqual(sleepCalls, [250]);

    // Case 2: timeout -> 200 succeeds after 1 retry
    let callsTimeout = 0;
    const fetcherTimeout = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 500,
      retryDelayMs: 250,
      cacheDir: path.join(tempDir, "c2"),
      fetchImpl: async () => {
        callsTimeout += 1;
        if (callsTimeout === 1) {
          const err = new Error("Request timed out");
          err.name = "TimeoutError";
          throw err;
        }
        return new Response("<html>after-timeout</html>", { status: 200 });
      },
      sleepImpl: async () => {},
    });

    const afterTimeout = await fetcherTimeout.fetchPage(
      "https://books.toscrape.com/catalogue/retry-timeout/index.html"
    );
    assert.equal(afterTimeout.status, 200);
    assert.equal(callsTimeout, 2);

    // Case 3: persistent 503 fails after exactly 2 attempts (1 initial + 1 retry)
    let calls503 = 0;
    const fetcher503 = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 500,
      retryDelayMs: 250,
      cacheDir: path.join(tempDir, "c3"),
      fetchImpl: async () => {
        calls503 += 1;
        return new Response("Unavailable", { status: 503 });
      },
      sleepImpl: async () => {},
    });

    await assert.rejects(
      () => fetcher503.fetchPage("https://books.toscrape.com/catalogue/down/index.html"),
      (err) => err instanceof FetchError && err.status === 503
    );
    assert.equal(calls503, 2);

    // Case 4: 404 and 403 must NEVER be retried (1 attempt only)
    for (const status of [404, 403]) {
      let calls = 0;
      const fetcherNoRetry = createFetcher({
        userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
        timeoutMs: 5_000,
        delayMs: 500,
        retryDelayMs: 250,
        cacheDir: path.join(tempDir, `c-${status}`),
        fetchImpl: async () => {
          calls += 1;
          return new Response("Nope", { status });
        },
        sleepImpl: async () => {},
      });

      await assert.rejects(
        () =>
          fetcherNoRetry.fetchPage(
            `https://books.toscrape.com/catalogue/status-${status}/index.html`
          ),
        (err) => err instanceof FetchError && err.status === status
      );
      assert.equal(calls, 1, `HTTP ${status} must not be retried`);
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("runPipeline survives one broken book page, keeps valid records, and writes run-report.json", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-stage5-pipe-"));
  try {
    const catalogueHtml = `
      <ol class="row">
        <li><article class="product_pod"><h3><a href="book-1/index.html">Book 1</a></h3></article></li>
        <li><article class="product_pod"><h3><a href="book-2/index.html">Book 2</a></h3></article></li>
      </ol>
    `;
    const makeBookHtml = (title, price) => `
      <article class="product_page">
        <div class="product_main">
          <h1>${title}</h1>
          <p class="price_color">${price}</p>
          <p class="instock availability">In stock (10 available)</p>
          <p class="star-rating Four"></p>
        </div>
        <div id="product_description"></div>
        <p>Description for ${title}.</p>
      </article>
    `;

    const responses = new Map([
      ["https://books.toscrape.com/catalogue/page-1.html", { status: 200, body: catalogueHtml }],
      ["https://books.toscrape.com/catalogue/book-1/index.html", { status: 200, body: makeBookHtml("Book One", "£11.50") }],
      ["https://books.toscrape.com/catalogue/book-2/index.html", { status: 200, body: makeBookHtml("Book Two", "£22.00") }],
    ]);

    const fetcher = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 0,
      retryDelayMs: 0,
      cacheDir: path.join(tempDir, "cache"),
      fetchImpl: async (url) => {
        const entry = responses.get(url);
        if (!entry) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(entry.body, { status: entry.status });
      },
      sleepImpl: async () => {},
    });

    const outputDir = path.join(tempDir, "output");
    const result = await runPipeline({
      config: {
        startUrl: "https://books.toscrape.com/catalogue/page-1.html",
        allowedHost: "books.toscrape.com",
        maxPages: 3,
        outputDir,
      },
      fetcher,
      includeBrokenUrl: true,
    });

    assert.equal(result.books.length, 2);
    assert.equal(result.report.valid_records, 2);
    assert.equal(result.report.invalid_records, 0);
    assert.equal(result.report.failed_pages, 1);
    assert.equal(result.report.failures.length, 1);
    assert.equal(result.report.failures[0].status, 404);
    assert.equal(typeof result.report.duration_ms, "number");

    const savedBooks = JSON.parse(
      await fs.readFile(path.join(outputDir, "books.json"), "utf8")
    );
    const savedReport = JSON.parse(
      await fs.readFile(path.join(outputDir, "run-report.json"), "utf8")
    );
    assert.equal(savedBooks.length, 2);
    assert.equal(savedReport.failed_pages, 1);
    assert.equal(savedReport.valid_records, 2);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
