'use server';

import { appJournalEntry, appJournalLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { getAccount } from '@/lib/chart-of-accounts';
import { db } from '@/lib/db';
import { round2 } from '@/lib/posting-rules';
import { ADMIN_ROLES } from '@/lib/roles';
import { revalidatePath } from 'next/cache';

const JOURNAL_ROLES = ADMIN_ROLES;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface JournalLineInput {
  account: string;
  debit?: number;
  credit?: number;
}

export interface CreateJournalInput {
  entryDate: string;
  narration?: string;
  reference?: string;
  lines: JournalLineInput[];
}

export async function createJournalEntry(input: CreateJournalInput): Promise<{ id: string }> {
  const session = await requireRole(JOURNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  if (!DATE_RE.test(input.entryDate)) throw new Error('A valid entry date is required');

  const lines = (input.lines ?? [])
    .map((l) => ({
      account: l.account,
      debit: round2(Number(l.debit) || 0),
      credit: round2(Number(l.credit) || 0),
    }))
    .filter((l) => l.debit > 0 || l.credit > 0);

  if (lines.length < 2) throw new Error('A journal needs at least two lines');

  for (const l of lines) {
    if (!getAccount(l.account)) throw new Error(`Unknown account code: ${l.account}`);
    if (l.debit > 0 && l.credit > 0) throw new Error('A line cannot be both debit and credit');
    if (l.debit < 0 || l.credit < 0) throw new Error('Amounts must be positive');
  }

  const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (totalDebit === 0) throw new Error('A journal needs a non-zero amount');
  if (Math.abs(totalDebit - totalCredit) >= 0.01)
    throw new Error(
      `Debits (${totalDebit}) must equal credits (${totalCredit}) — the entry is out of balance`,
    );

  const id = await db.transaction(async (tx) => {
    const [entry] = await tx
      .insert(appJournalEntry)
      .values({
        orgId,
        entryDate: input.entryDate,
        narration: input.narration?.trim() || null,
        source: 'manual',
        reference: input.reference?.trim() || null,
        createdBy: session.user.id,
      })
      .returning({ id: appJournalEntry.id });
    if (!entry) throw new Error('Could not create the journal entry');

    await tx.insert(appJournalLine).values(
      lines.map((l) => ({
        entryId: entry.id,
        accountCode: l.account,
        debit: String(l.debit),
        credit: String(l.credit),
      })),
    );
    return entry.id;
  });

  revalidatePath('/finance/gl');
  return { id };
}
