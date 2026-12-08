import { z } from "zod";

const httpsUrlSchema = z
  .string()
  .url()
  .refine((url) => url.startsWith("https://"), {
    message: "URL must start with https://",
  });

export const BookRecordSchema = z.object({
  title: z.string().trim().min(1),
  product_url: httpsUrlSchema,
  price_text: z.string().trim().min(1),
  price_gbp: z.number().finite().nonnegative(),
  availability_text: z.string().trim().min(1),
  rating_text: z.enum(["One", "Two", "Three", "Four", "Five"]),
  description: z.string().min(1).nullable(),
  source_page: httpsUrlSchema,
  fetched_at: z.string().datetime(),
});

export function validateRecords(candidates) {
  const valid = [];
  const invalid = [];

  for (const candidate of candidates) {
    const parsed = BookRecordSchema.safeParse(candidate);
    if (parsed.success) {
      valid.push(parsed.data);
    } else {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join(".") || "(root)",
        message: issue.message,
      }));
      const reason = issues.map((i) => `${i.path}: ${i.message}`).join("; ");
      invalid.push({
        product_url: candidate?.product_url ?? null,
        reason,
        issues,
        raw_record: candidate,
      });
    }
  }

  return { valid, invalid };
}
