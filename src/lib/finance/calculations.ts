import type { Transaction } from "@/types";
import { roundMoney, sumMoney } from "@/lib/finance/money";

export interface FinancialSummary {
  totalBalance: number;
  totalIncome: number;
  totalExpense: number;
  profit: number;
}

/**
 * Calculates financial summary from a list of transactions.
 * Amounts are summed in integer minor units (no float drift, Phase F).
 * Transfer transactions do not affect income/expense totals.
 */
export const calculateFinancialSummary = (
  transactions: Transaction[],
  initialBalance: number = 0
): FinancialSummary => {
  const incomeAmounts: number[] = [];
  const expenseAmounts: number[] = [];

  transactions.forEach((tx) => {
    if (tx.type === "income") {
      incomeAmounts.push(Number(tx.amount) || 0);
    } else if (tx.type === "expense") {
      expenseAmounts.push(Number(tx.amount) || 0);
    }
    // Transfer logic could be added here if it affects account-specific balance
  });

  const totalIncome = sumMoney(incomeAmounts);
  const totalExpense = sumMoney(expenseAmounts);
  const totalBalance = roundMoney(initialBalance + totalIncome - totalExpense);
  const profit = roundMoney(totalIncome - totalExpense);

  return {
    totalBalance,
    totalIncome,
    totalExpense,
    profit,
  };
};

export interface AccountFinances {
  /** Derived balance of money available on the account (initial + income - expense). */
  availableBalance: number;
  /** Money currently locked in saving goals of this account. */
  lockedSavings: number;
  /** Total wealth: available balance + locked savings (contributions are expense transactions). */
  totalWealth: number;
}

/**
 * Distinguishes available balance from total wealth (Phase F):
 * saving contributions/withdrawals are recorded as expense/income
 * transactions, so the derived balance is the AVAILABLE balance, and
 * wealth adds back the amounts currently locked in goals.
 */
export const deriveAccountFinances = (
  initialBalance: number,
  transactions: Transaction[],
  lockedSavings: number
): AccountFinances => {
  const summary = calculateFinancialSummary(transactions, initialBalance);
  const locked = roundMoney(lockedSavings);
  return {
    availableBalance: summary.totalBalance,
    lockedSavings: locked,
    totalWealth: roundMoney(summary.totalBalance + locked),
  };
};

/**
 * Filters transactions by date range.
 */
export const filterTransactionsByDate = (
  transactions: Transaction[],
  startDate: Date,
  endDate: Date
): Transaction[] => {
  return transactions.filter((tx) => {
    const txDate = new Date(tx.date);
    return txDate >= startDate && txDate <= endDate;
  });
};

/**
 * Gets transactions for the current month.
 */
export const getCurrentMonthTransactions = (transactions: Transaction[]): Transaction[] => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  return filterTransactionsByDate(transactions, startOfMonth, endOfMonth);
};
