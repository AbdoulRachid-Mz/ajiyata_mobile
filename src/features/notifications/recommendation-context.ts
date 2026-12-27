import { db } from "@/db";
import { budgets, categories, savingGoals, transactions } from "@/db/schema";
import { resolveCategoryLabel } from "@/features/categories/category-scope";
import { startOfMonth } from "date-fns";
import { and, desc, eq, gte, max, sql, sum } from "drizzle-orm";
import type { RecommendationContext } from "./notification-recommendations";

const DAY_MS = 86_400_000;

/** Current figures of an account, used to pick relevant recommendations. */
export async function loadRecommendationContext(
  accountId: string,
  t: (key: string, options?: any) => string,
  now: Date = new Date()
): Promise<RecommendationContext> {
  const total = sum(transactions.amount).mapWith(Number);
  const [budgetRows, goalRows, categoryRows, [last]] = await Promise.all([
    db
      .select({ spent: budgets.spent, limit: budgets.limit, category: categories })
      .from(budgets)
      .innerJoin(categories, eq(budgets.categoryId, categories.id))
      .where(and(eq(budgets.accountId, accountId), gte(budgets.endDate, now))),
    db
      .select()
      .from(savingGoals)
      .where(and(eq(savingGoals.accountId, accountId), eq(savingGoals.status, "active"))),
    db
      .select({ total, category: categories })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          eq(transactions.accountId, accountId),
          eq(transactions.type, "expense"),
          gte(transactions.date, startOfMonth(now))
        )
      )
      .groupBy(transactions.categoryId)
      .orderBy(desc(sql`1`)),
    db
      .select({ date: max(transactions.date) })
      .from(transactions)
      .where(eq(transactions.accountId, accountId)),
  ]);

  const expenses = categoryRows.reduce((acc, row) => acc + (row.total || 0), 0);
  const top = categoryRows.find((row) => row.category);

  return {
    budgets: budgetRows
      .filter((b) => b.limit > 0)
      .map((b) => ({
        categoryName: resolveCategoryLabel(b.category as any, t),
        percentage: (b.spent / b.limit) * 100,
      })),
    goals: goalRows
      .filter((g) => g.targetAmount > 0)
      .map((g) => ({
        title: g.title,
        percentage: (g.currentAmount / g.targetAmount) * 100,
        daysLeft: g.deadline ? Math.ceil((g.deadline.getTime() - now.getTime()) / DAY_MS) : null,
      })),
    topCategory:
      top?.category && expenses > 0
        ? {
            name: resolveCategoryLabel(top.category as any, t),
            share: ((top.total || 0) / expenses) * 100,
          }
        : null,
    daysSinceLastTransaction: last?.date
      ? Math.floor((now.getTime() - last.date.getTime()) / DAY_MS)
      : null,
  };
}
