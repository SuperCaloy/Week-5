import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { buildCachePath, createFetcher, FetchError } from "../src/fetcher.js";

test("buildCachePath maps labeled pages cleanly and prevents path traversal", () => {
  const cacheDir = path.resolve("tmp-cache-root");

  const labelled = buildCachePath(
    cacheDir,
    "https://books.toscrape.com/catalogue/page-1.html",
    "catalogue-page-1"
  );
  assert.equal(path.basename(labelled), "catalogue-page-1.html");
  assert.equal(path.dirname(labelled), cacheDir);

  const traversal = buildCachePath(
    cacheDir,
    "https://books.toscrape.com/catalogue/../../etc/passwd?x=1:2*3"
  );
  const relative = path.relative(cacheDir, traversal);
  assert.ok(!relative.startsWith(".."), "cache path must stay inside cacheDir");
  assert.ok(!path.isAbsolute(relative), "cache path must be relative to cacheDir");
  assert.match(path.basename(traversal), /^[a-z0-9_-]+\.html$/i);
});

test("fetchPage fetches once with User-Agent and timeout, then serves from cache with zero delay", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-stage1-"));
  try {
    let fetchCalls = 0;
    const sleepCalls = [];
    let capturedHeaders = null;
    let capturedSignal = null;

    const fakeFetch = async (_url, init) => {
      fetchCalls += 1;
      capturedHeaders = init.headers;
      capturedSignal = init.signal;
      return new Response("<html><body><h1>Book</h1></body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    };

    const fetcher = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 500,
      retryDelayMs: 100,
      cacheDir: tempDir,
      fetchImpl: fakeFetch,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      nowImpl: () => new Date("2026-12-08T10:00:00.000Z"),
    });

    const url = "https://books.toscrape.com/catalogue/page-1.html";
    const first = await fetcher.fetchPage(url, { cacheLabel: "catalogue-page-1" });
    assert.equal(first.fromCache, false);
    assert.equal(first.status, 200);
    assert.equal(first.bytes, Buffer.byteLength(first.html, "utf8"));
    assert.equal(first.fetchedAt, "2026-12-08T10:00:00.000Z");
    assert.equal(fetchCalls, 1);
    assert.equal(
      capturedHeaders["User-Agent"],
      "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)"
    );
    assert.ok(capturedSignal instanceof AbortSignal);

    const savedFile = path.join(tempDir, "catalogue-page-1.html");
    const savedHtml = await fs.readFile(savedFile, "utf8");
    assert.equal(savedHtml, first.html);

    const second = await fetcher.fetchPage(url, { cacheLabel: "catalogue-page-1" });
    assert.equal(second.fromCache, true);
    assert.equal(second.html, first.html);
    assert.equal(second.bytes, first.bytes);
    assert.equal(second.fetchedAt, "2026-12-08T10:00:00.000Z");
    assert.equal(fetchCalls, 1);
    assert.deepEqual(sleepCalls, []);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("fetchPage rejects non-200 status and does not write cache", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-stage1-404-"));
  try {
    const fetcher = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 500,
      retryDelayMs: 100,
      cacheDir: tempDir,
      fetchImpl: async () => new Response("Not Found", { status: 404 }),
      sleepImpl: async () => {},
    });

    const url = "https://books.toscrape.com/catalogue/missing/index.html";
    await assert.rejects(
      () => fetcher.fetchPage(url),
      (err) => err instanceof FetchError && err.status === 404 && err.url === url
    );

    const files = await fs.readdir(tempDir);
    assert.equal(files.length, 0);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("fetchPage waits at least delayMs between consecutive live requests", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-stage1-delay-"));
  try {
    const sleepCalls = [];
    const fetcher = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      timeoutMs: 5_000,
      delayMs: 500,
      retryDelayMs: 100,
      cacheDir: tempDir,
      fetchImpl: async () => new Response("<html>ok</html>", { status: 200 }),
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    await fetcher.fetchPage("https://books.toscrape.com/catalogue/page-1.html");
    await fetcher.fetchPage("https://books.toscrape.com/catalogue/page-2.html");

    assert.equal(sleepCalls.length, 1);
    assert.ok(sleepCalls[0] >= 500);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("fetchPage enforces https and allowedHost and passes redirect manual", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-review-ssrf-"));
  try {
    let capturedInit = null;
    let fetchCalls = 0;
    const fetcher = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      allowedHost: "books.toscrape.com",
      timeoutMs: 5_000,
      delayMs: 0,
      retryDelayMs: 0,
      cacheDir: tempDir,
      fetchImpl: async (_url, init) => {
        fetchCalls += 1;
        capturedInit = init;
        return new Response("", {
          status: 302,
          headers: { location: "https://evil.example/steal" },
        });
      },
      sleepImpl: async () => {},
    });

    await assert.rejects(
      () => fetcher.fetchPage("http://books.toscrape.com/catalogue/page-1.html"),
      (err) => err instanceof FetchError && err.code === "UNSAFE_URL"
    );
    await assert.rejects(
      () => fetcher.fetchPage("https://evil.example/catalogue/page-1.html"),
      (err) => err instanceof FetchError && err.code === "UNSAFE_URL"
    );
    assert.equal(fetchCalls, 0);

    await assert.rejects(
      () => fetcher.fetchPage("https://books.toscrape.com/catalogue/redir/index.html"),
      (err) => err instanceof FetchError && err.status === 302
    );
    assert.equal(fetchCalls, 1);
    assert.equal(capturedInit.redirect, "manual");
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("fetchPage retries once when response.text() times out mid-body", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "scraper-review-body-"));
  try {
    let attempts = 0;
    const fetcher = createFetcher({
      userAgent: "FlyRankInternship-A9/1.0 (+https://github.com/test/repo)",
      allowedHost: "books.toscrape.com",
      timeoutMs: 5_000,
      delayMs: 0,
      retryDelayMs: 10,
      cacheDir: tempDir,
      fetchImpl: async () => {
        attempts += 1;
        if (attempts === 1) {
          return {
            status: 200,
            async text() {
              const err = new Error("Body read timed out");
              err.name = "TimeoutError";
              throw err;
            },
          };
        }
        return new Response("<html>recovered body</html>", { status: 200 });
      },
      sleepImpl: async () => {},
    });

    const result = await fetcher.fetchPage(
      "https://books.toscrape.com/catalogue/body-timeout/index.html"
    );
    assert.equal(result.html, "<html>recovered body</html>");
    assert.equal(attempts, 2);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
