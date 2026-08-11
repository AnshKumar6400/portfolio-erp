import 'server-only';

import { appExpense, appProject, users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { type ItcStatus, getCategory, isItcClaimable } from '@/lib/expense-categories';
import { fyDateRange } from '@/lib/fy';
import { and, desc, eq, gte, lte, ne } from 'drizzle-orm';

/**
 * Expense Management reads — reimbursements + petty-cash hand bills.
 *
 * Resilient: the 0027 columns may be unapplied, in which case the extended
 * select throws and we degrade to an empty list / zeroed insights rather than
 * crashing the page (same pattern as the rest of the finance module).
 */

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export interface ExpenseRow {
  id: string;
  userId: string;
  userName: string;
  projectId: string | null;
  projectName: string | null;
  amount: number;
  gstAmount: number;
  category: string | null;
  categoryLabel: string;
  kind: string;
  status: string;
  merchant: string | null;
  description: string | null;
  date: string;
  isTaxInvoice: boolean;
  gstin: string | null;
  itcClaimable: boolean;
  itcStatus: ItcStatus | 'unknown';
  billable: boolean;
  reimbursable: boolean;
  paymentMethod: string | null;
  receiptUrl: string | null;
  decisionNote: string | null;
  paymentRef: string | null;
  paidAt: string | null;
}

interface ListOpts {
  /** Restrict to one submitter (an employee viewing their own). */
  userId?: string;
  status?: string;
  kind?: string;
  limit?: number;
}

export async function listExpenses(opts: ListOpts = {}): Promise<ExpenseRow[]> {
  const session = await auth();
  const orgId = session?.user?.orgId;
  if (!orgId) return [];
  const where = [eq(appExpense.orgId, orgId)];
  if (opts.userId) where.push(eq(appExpense.userId, opts.userId));
  if (opts.status) where.push(eq(appExpense.status, opts.status));
  if (opts.kind) where.push(eq(appExpense.kind, opts.kind));

  const rows = await safe(
    db
      .select({
        id: appExpense.id,
        userId: appExpense.userId,
        userName: users.name,
        projectId: appExpense.projectId,
        projectName: appProject.name,
        amount: appExpense.amount,
        gstAmount: appExpense.gstAmount,
        category: appExpense.category,
        kind: appExpense.kind,
        status: appExpense.status,
        merchant: appExpense.merchant,
        description: appExpense.description,
        expenseDate: appExpense.expenseDate,
        createdAt: appExpense.createdAt,
        isTaxInvoice: appExpense.isTaxInvoice,
        gstin: appExpense.gstin,
        billable: appExpense.billable,
        reimbursable: appExpense.reimbursable,
        paymentMethod: appExpense.paymentMethod,
        receiptUrl: appExpense.receiptUrl,
        decisionNote: appExpense.decisionNote,
        paymentRef: appExpense.paymentRef,
        paidAt: appExpense.paidAt,
      })
      .from(appExpense)
      .leftJoin(users, eq(appExpense.userId, users.id))
      .leftJoin(appProject, eq(appExpense.projectId, appProject.id))
      .where(and(...where))
      .orderBy(desc(appExpense.createdAt))
      .limit(opts.limit ?? 200),
    [],
  );

  return rows.map((r) => {
    const cat = getCategory(r.category);
    const gstAmount = num(r.gstAmount);
    return {
      id: r.id,
      userId: r.userId,
      userName: r.userName ?? 'Unknown',
      projectId: r.projectId,
      projectName: r.projectName,
      amount: num(r.amount),
      gstAmount,
      category: r.category,
      categoryLabel: cat?.label ?? 'Uncategorised',
      kind: r.kind,
      status: r.status,
      merchant: r.merchant,
      description: r.description,
      date: r.expenseDate ?? r.createdAt.toISOString().slice(0, 10),
      isTaxInvoice: r.isTaxInvoice,
      gstin: r.gstin,
      itcClaimable: isItcClaimable({
        category: r.category,
        isTaxInvoice: r.isTaxInvoice,
        gstin: r.gstin,
        gstAmount,
      }),
      itcStatus: cat?.itc ?? 'unknown',
      billable: r.billable,
      reimbursable: r.reimbursable,
      paymentMethod: r.paymentMethod,
      receiptUrl: r.receiptUrl,
      decisionNote: r.decisionNote,
      paymentRef: r.paymentRef,
      paidAt: r.paidAt ? r.paidAt.toISOString() : null,
    };
  });
}

export interface ExpenseInsights {
  fy: string;
  totalSpend: number;
  count: number;
  pendingApproval: { count: number; amount: number };
  pendingReimbursement: { count: number; amount: number };
  reimbursedYtd: number;
  pettyCashSpend: number;
  itcClaimable: number;
  itcBlocked: number;
  byCategory: Array<{ label: string; amount: number }>;
  byEmployee: Array<{ name: string; amount: number }>;
  byProject: Array<{ name: string; amount: number }>;
}

export async function getExpenseInsights(fy: string): Promise<ExpenseInsights> {
  const session = await auth();
  const orgId = session?.user?.orgId;
  const { start, end } = fyDateRange(fy);

  const rows = orgId
    ? await safe(
        db
          .select({
            userName: users.name,
            projectName: appProject.name,
            amount: appExpense.amount,
            gstAmount: appExpense.gstAmount,
            category: appExpense.category,
            kind: appExpense.kind,
            status: appExpense.status,
            reimbursable: appExpense.reimbursable,
            isTaxInvoice: appExpense.isTaxInvoice,
            gstin: appExpense.gstin,
          })
          .from(appExpense)
          .leftJoin(users, eq(appExpense.userId, users.id))
          .leftJoin(appProject, eq(appExpense.projectId, appProject.id))
          .where(
            and(
              eq(appExpense.orgId, orgId),
              ne(appExpense.status, 'rejected'),
              gte(appExpense.createdAt, start),
              lte(appExpense.createdAt, end),
            ),
          ),
        [],
      )
    : [];

  const cat = new Map<string, number>();
  const emp = new Map<string, number>();
  const proj = new Map<string, number>();
  const insights: ExpenseInsights = {
    fy,
    totalSpend: 0,
    count: rows.length,
    pendingApproval: { count: 0, amount: 0 },
    pendingReimbursement: { count: 0, amount: 0 },
    reimbursedYtd: 0,
    pettyCashSpend: 0,
    itcClaimable: 0,
    itcBlocked: 0,
    byCategory: [],
    byEmployee: [],
    byProject: [],
  };

  for (const r of rows) {
    const amount = num(r.amount);
    const gst = num(r.gstAmount);
    insights.totalSpend += amount;
    if (r.status === 'submitted') {
      insights.pendingApproval.count += 1;
      insights.pendingApproval.amount += amount;
    }
    if (r.status === 'approved' && r.reimbursable && r.kind === 'reimbursement') {
      insights.pendingReimbursement.count += 1;
      insights.pendingReimbursement.amount += amount;
    }
    if (r.status === 'reimbursed') insights.reimbursedYtd += amount;
    if (r.kind === 'petty_cash') insights.pettyCashSpend += amount;

    const claimable = isItcClaimable({
      category: r.category,
      isTaxInvoice: r.isTaxInvoice,
      gstin: r.gstin,
      gstAmount: gst,
    });
    if (claimable) insights.itcClaimable += gst;
    else insights.itcBlocked += gst;

    const label = getCategory(r.category)?.label ?? 'Uncategorised';
    cat.set(label, (cat.get(label) ?? 0) + amount);
    const name = r.userName ?? 'Unknown';
    emp.set(name, (emp.get(name) ?? 0) + amount);
    if (r.projectName) proj.set(r.projectName, (proj.get(r.projectName) ?? 0) + amount);
  }

  insights.byCategory = [...cat.entries()]
    .map(([label, amount]) => ({ label, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);
  insights.byEmployee = [...emp.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);
  insights.byProject = [...proj.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);
  return insights;
}
