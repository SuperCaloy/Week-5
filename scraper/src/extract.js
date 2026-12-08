import * as cheerio from "cheerio";

const RATING_WORDS = new Set(["One", "Two", "Three", "Four", "Five"]);

function collapseWhitespace(value) {
  if (!value || typeof value !== "string") {
    return "";
  }
  return value.replace(/\s+/g, " ").trim();
}

function extractRating(productMain) {
  const classAttr = productMain.find("p.star-rating").first().attr("class") || "";
  const tokens = classAttr.split(/\s+/).filter(Boolean);
  const rating = tokens.find((token) => RATING_WORDS.has(token));
  if (rating) {
    return rating;
  }
  const fallback = tokens.find((token) => token !== "star-rating");
  return fallback || "";
}

export function extractBookRecord(html, { productUrl, sourcePage, fetchedAt }) {
  const $ = cheerio.load(html);
  const productArea = $("article.product_page").first();
  const productMain = productArea.find(".product_main").first();

  const title = collapseWhitespace(productMain.find("h1").first().text());
  const price_text = collapseWhitespace(
    productMain.find("p.price_color").first().text()
  );
  const availability_text = collapseWhitespace(
    productMain.find("p.instock.availability").first().text()
  );
  const rating_text = extractRating(productMain);

  const rawDescription = productArea
    .find("#product_description")
    .first()
    .next("p")
    .text();
  const cleanedDescription = collapseWhitespace(rawDescription);
  const description = cleanedDescription.length > 0 ? cleanedDescription : null;

  return {
    title,
    product_url: productUrl,
    price_text,
    availability_text,
    rating_text,
    description,
    source_page: sourcePage,
    fetched_at: fetchedAt,
  };
}
