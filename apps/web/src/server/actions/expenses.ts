'use server';

import { appExpense } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  EXPENSE_KINDS,
  type ExpenseKind,
  PAYMENT_METHODS,
  getCategory,
  isItcClaimable,
} from '@/lib/expense-categories';
import { INTERNAL_ROLES, MANAGER_ROLES } from '@/lib/roles';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const FINANCE_ROLES = MANAGER_ROLES;
// Roles allowed to file an expense — mirrors the /expenses page guard so the
// action enforces role itself (defence in depth) rather than trusting the page.
const FILING_ROLES = INTERNAL_ROLES;

export interface SubmitExpenseInput {
  kind: ExpenseKind;
  category: string;
  amount: number;
  gstAmount?: number;
  gstin?: string;
  isTaxInvoice?: boolean;
  merchant?: string;
  description?: string;
  expenseDate?: string; // YYYY-MM-DD
  paymentMethod?: string;
  projectId?: string;
  billable?: boolean;
  reimbursable?: boolean;
  receiptUrl?: string;
}

/** Submit an expense (reimbursement or petty-cash hand bill). Staff filing roles only. */
export async function submitExpense(input: SubmitExpenseInput): Promise<{ id: string }> {
  const session = await requireRole(FILING_ROLES);
  const userId = session.user?.id;
  const orgId = session.user?.orgId;
  if (!userId) throw new Error('Not signed in');

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be greater than zero');

  const kind: ExpenseKind = EXPENSE_KINDS.includes(input.kind) ? input.kind : 'reimbursement';
  if (!getCategory(input.category)) throw new Error('Pick a valid category');

  const gstAmount = Number(input.gstAmount ?? 0);
  if (!Number.isFinite(gstAmount) || gstAmount < 0) throw new Error('Invalid GST amount');
  if (gstAmount > amount) throw new Error('GST cannot exceed the total amount');

  const paymentMethod =
    input.paymentMethod && (PAYMENT_METHODS as readonly string[]).includes(input.paymentMethod)
      ? input.paymentMethod
      : kind === 'petty_cash'
        ? 'cash'
        : 'personal';

  const gstin = input.gstin?.trim() || null;
  const isTaxInvoice = Boolean(input.isTaxInvoice) && !!gstin;
  const itcEligible = isItcClaimable({ category: input.category, isTaxInvoice, gstin, gstAmount });

  const [row] = await db
    .insert(appExpense)
    .values({
      userId,
      orgId: orgId ?? null,
      kind,
      category: input.category,
      amount: String(amount),
      gstAmount: String(gstAmount),
      gstin,
      isTaxInvoice,
      itcEligible,
      merchant: input.merchant?.trim() || null,
      description: input.description?.trim() || null,
      expenseDate: input.expenseDate || null,
      paymentMethod,
      projectId: input.projectId || null,
      billable: Boolean(input.billable),
      // Petty cash is spent from the float and isn't repaid to the employee.
      reimbursable: input.reimbursable ?? kind === 'reimbursement',
      receiptUrl: input.receiptUrl?.trim() || null,
      status: 'submitted',
    })
    .returning({ id: appExpense.id });

  revalidatePath('/expenses');
  if (!row) throw new Error('Could not save expense');
  return { id: row.id };
}

/** Approve or reject a submitted expense. Finance only. */
export async function decideExpense(
  id: string,
  decision: 'approve' | 'reject',
  note?: string,
): Promise<void> {
  const session = await requireRole(FINANCE_ROLES);
  // Only a still-submitted expense can be decided — never re-flip an already
  // approved / rejected / reimbursed one.
  await db
    .update(appExpense)
    .set({
      status: decision === 'approve' ? 'approved' : 'rejected',
      approverId: session.user.id,
      decidedAt: new Date(),
      decisionNote: note?.trim() || null,
    })
    .where(and(eq(appExpense.id, id), eq(appExpense.status, 'submitted')));
  revalidatePath('/expenses');
  revalidatePath('/finance');
}

/** Mark an approved reimbursement as paid out. Finance only. */
export async function markReimbursed(id: string, paymentRef?: string): Promise<void> {
  await requireRole(FINANCE_ROLES);
  // Only an approved expense can be reimbursed — guards against double-payout
  // and reimbursing something that was never approved.
  await db
    .update(appExpense)
    .set({ status: 'reimbursed', paidAt: new Date(), paymentRef: paymentRef?.trim() || null })
    .where(and(eq(appExpense.id, id), eq(appExpense.status, 'approved')));
  revalidatePath('/expenses');
  revalidatePath('/finance');
}
