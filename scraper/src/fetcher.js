import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export class FetchError extends Error {
  constructor({ url, status = null, code = "FETCH_FAILED", message }) {
    super(message || `Failed to fetch ${url} (status: ${status ?? code})`);
    this.name = "FetchError";
    this.url = url;
    this.status = status;
    this.code = code;
  }
}

function sanitizeSlug(raw) {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildCachePath(cacheDir, url, label) {
  const root = path.resolve(cacheDir);
  let filename;

  if (label) {
    const safeLabel = sanitizeSlug(label);
    if (!safeLabel) {
      throw new Error(`Invalid cache label: ${label}`);
    }
    filename = `${safeLabel}.html`;
  } else {
    let pathPart = "page";
    try {
      const parsed = new URL(url);
      const segments = parsed.pathname.split("/").filter(Boolean);
      const meaningful = segments.filter(
        (s) => s !== "index.html" && s !== "catalogue"
      );
      pathPart = sanitizeSlug(meaningful.join("-") || "page").slice(0, 48) || "page";
    } catch {
      pathPart = "page";
    }
    const hash = crypto.createHash("sha256").update(url).digest("hex").slice(0, 12);
    filename = `${pathPart}-${hash}.html`;
  }

  const resolved = path.resolve(root, filename);
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Cache path escaped cacheDir: ${resolved}`);
  }
  return resolved;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err) {
  if (!(err instanceof FetchError)) {
    return false;
  }
  if (err.code === "TIMEOUT") {
    return true;
  }
  return typeof err.status === "number" && err.status >= 500 && err.status < 600;
}

async function readCachedPage(cachePath, url) {
  try {
    const html = await fs.readFile(cachePath, "utf8");
    const metaPath = `${cachePath}.meta.json`;
    let fetchedAt;
    try {
      const metaRaw = await fs.readFile(metaPath, "utf8");
      const meta = JSON.parse(metaRaw);
      fetchedAt = typeof meta.fetchedAt === "string" ? meta.fetchedAt : null;
    } catch {
      fetchedAt = null;
    }
    if (!fetchedAt) {
      const stat = await fs.stat(cachePath);
      fetchedAt = stat.mtime.toISOString();
    }
    return {
      url,
      html,
      status: 200,
      fromCache: true,
      bytes: Buffer.byteLength(html, "utf8"),
      fetchedAt,
    };
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

function assertSafeTargetUrl(url, allowedHost) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new FetchError({
      url,
      status: null,
      code: "UNSAFE_URL",
      message: `Invalid target URL: ${url}`,
    });
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new FetchError({
      url,
      status: null,
      code: "UNSAFE_URL",
      message: `Blocked unsafe target URL: ${url}`,
    });
  }
  if (allowedHost && parsed.hostname !== allowedHost) {
    throw new FetchError({
      url,
      status: null,
      code: "UNSAFE_URL",
      message: `Blocked off-host target URL: ${url}`,
    });
  }
}

export function createFetcher(options) {
  const {
    userAgent,
    allowedHost = null,
    timeoutMs = 10_000,
    delayMs = 500,
    retryDelayMs = 1_000,
    cacheDir,
    fetchImpl = globalThis.fetch,
    sleepImpl = defaultSleep,
    nowImpl = () => new Date(),
  } = options;

  let hasMadeLiveRequest = false;

  async function attemptLiveFetch(url) {
    let response;
    try {
      response = await fetchImpl(url, {
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const isTimeout =
        err && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new FetchError({
        url,
        status: null,
        code: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        message: err?.message || "Network error during fetch",
      });
    }

    if (response.status !== 200) {
      throw new FetchError({
        url,
        status: response.status,
        code: `HTTP_${response.status}`,
        message: `Unexpected HTTP status ${response.status} for ${url}`,
      });
    }

    try {
      return await response.text();
    } catch (err) {
      const isTimeout =
        err && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new FetchError({
        url,
        status: null,
        code: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        message: err?.message || "Failed reading response body",
      });
    }
  }

  async function fetchPage(url, { cacheLabel } = {}) {
    assertSafeTargetUrl(url, allowedHost);
    const cachePath = buildCachePath(cacheDir, url, cacheLabel);
    const cached = await readCachedPage(cachePath, url);
    if (cached) {
      return cached;
    }

    if (hasMadeLiveRequest && delayMs > 0) {
      await sleepImpl(delayMs);
    }
    hasMadeLiveRequest = true;

    let html;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        html = await attemptLiveFetch(url);
        break;
      } catch (err) {
        if (attempt === 1 && isRetryableError(err)) {
          if (retryDelayMs > 0) {
            await sleepImpl(retryDelayMs);
          }
          continue;
        }
        throw err;
      }
    }

    const fetchedAt = nowImpl().toISOString();
    const bytes = Buffer.byteLength(html, "utf8");

    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    await fs.writeFile(cachePath, html, "utf8");
    await fs.writeFile(
      `${cachePath}.meta.json`,
      JSON.stringify({ url, status: 200, fetchedAt }, null, 2),
      "utf8"
    );

    return {
      url,
      html,
      status: 200,
      fromCache: false,
      bytes,
      fetchedAt,
    };
  }

  return { fetchPage };
}
