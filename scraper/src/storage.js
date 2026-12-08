import fs from "node:fs/promises";
import path from "node:path";

export function deduplicateByProductUrl(records) {
  const byUrl = new Map();
  for (const record of records) {
    if (!byUrl.has(record.product_url)) {
      byUrl.set(record.product_url, record);
    }
  }
  return Array.from(byUrl.values());
}

export async function writeOutputFiles(outputDir, { books, errors }) {
  const uniqueBooks = deduplicateByProductUrl(books);
  await fs.mkdir(outputDir, { recursive: true });

  const booksPath = path.join(outputDir, "books.json");
  const errorsPath = path.join(outputDir, "errors.json");

  await fs.writeFile(booksPath, `${JSON.stringify(uniqueBooks, null, 2)}\n`, "utf8");
  await fs.writeFile(errorsPath, `${JSON.stringify(errors, null, 2)}\n`, "utf8");

  return { booksPath, errorsPath, uniqueCount: uniqueBooks.length };
}

export async function writeRunReport(outputDir, report) {
  await fs.mkdir(outputDir, { recursive: true });
  const reportPath = path.join(outputDir, "run-report.json");
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return reportPath;
}
