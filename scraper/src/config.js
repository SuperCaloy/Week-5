import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRAPER_ROOT = path.resolve(__dirname, "..");

const DEFAULT_REPO_URL =
  process.env.SCRAPER_REPO_URL || "https://github.com/SuperCaloy/Week-5";

export const DEFAULT_CONFIG = Object.freeze({
  baseUrl: "https://books.toscrape.com",
  startUrl: "https://books.toscrape.com/catalogue/page-1.html",
  allowedHost: "books.toscrape.com",
  userAgent:
    process.env.SCRAPER_USER_AGENT ||
    `FlyRankInternship-A9/1.0 (+${DEFAULT_REPO_URL})`,
  timeoutMs: 10_000,
  delayMs: 500,
  retryDelayMs: 1_000,
  maxPages: 3,
  cacheDir: path.join(SCRAPER_ROOT, "cache"),
  outputDir: path.join(SCRAPER_ROOT, "output"),
});

export function createConfig(overrides = {}) {
  return Object.freeze({
    ...DEFAULT_CONFIG,
    ...overrides,
  });
}
