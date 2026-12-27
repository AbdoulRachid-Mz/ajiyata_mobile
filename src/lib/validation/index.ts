import { z } from "zod";
import { parseAmountInput } from "@/lib/finance/amount-input";

/**
 * Common validation schemas reused across the app features.
 * This avoids duplicating logic while keeping the database schema pure.
 * Messages are translation keys, passed to t() by the screens.
 */

export const amountSchema = z
  .string()
  .transform((val) => parseAmountInput(val) ?? NaN)
  .refine((val) => !isNaN(val) && val > 0, {
    message: "validation.amount_positive",
  });

export const titleSchema = z.string().min(2, "validation.too_short").max(50, "validation.too_long");

export const transactionFormSchema = z.object({
  title: titleSchema,
  amount: amountSchema,
  type: z.enum(["income", "expense", "transfer"]),
  categoryId: z.string().optional().nullable(),
  note: z.string().max(200, "validation.too_long").optional().nullable(),
  date: z.date().default(() => new Date()),
  metadata: z.record(z.string(), z.any()).optional().nullable(),
});

export type TransactionFormInput = z.input<typeof transactionFormSchema>;
export type TransactionFormData = z.infer<typeof transactionFormSchema>;

export const budgetFormSchema = z.object({
  categoryId: z.string().min(1, "validation.category_required"),
  limit: amountSchema,
  period: z.enum(["daily", "weekly", "monthly"]),
  count: z.number().min(1, "validation.count_required"),
});

export type BudgetFormInput = z.input<typeof budgetFormSchema>;
export type BudgetFormData = z.infer<typeof budgetFormSchema>;

export const savingGoalFormSchema = z.object({
  title: titleSchema,
  targetAmount: amountSchema,
  deadline: z.date().optional().nullable(),
});

export type SavingGoalFormInput = z.input<typeof savingGoalFormSchema>;
export type SavingGoalFormData = z.infer<typeof savingGoalFormSchema>;
