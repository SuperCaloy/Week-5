const GBP_PRICE_PATTERN = /^\s*Â?£\s*(\d+(?:\.\d{1,2})?)\s*$/;

export function parsePriceGbp(priceText) {
  if (typeof priceText !== "string") {
    return null;
  }
  const match = priceText.match(GBP_PRICE_PATTERN);
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

export function normalizeRecord(raw) {
  return {
    title: raw.title,
    product_url: raw.product_url,
    price_text: raw.price_text,
    price_gbp: parsePriceGbp(raw.price_text),
    availability_text: raw.availability_text,
    rating_text: raw.rating_text,
    description: raw.description,
    source_page: raw.source_page,
    fetched_at: raw.fetched_at,
  };
}
