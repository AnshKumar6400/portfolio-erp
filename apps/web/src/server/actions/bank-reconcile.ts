'use server';

import { appBankStatement, appBankStatementLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { parseKotakCsv } from '@/lib/bank-csv-parser';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { ADMIN_ROLES } from '@/lib/roles';
import { revalidatePath } from 'next/cache';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export type ImportBankStatementResult =
  | { ok: true; statementId: string; lineCount: number }
  | { ok: false; error: string };

export async function importBankStatement(formData: FormData): Promise<ImportBankStatementResult> {
  const session = await requireRole(ADMIN_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const accountNameEntry = formData.get('accountName');
  const accountName =
    typeof accountNameEntry === 'string' && accountNameEntry.trim()
      ? accountNameEntry.trim()
      : 'Kotak Current';

  const fileEntry = formData.get('csvFile');
  if (!(fileEntry instanceof File)) {
    return { ok: false, error: 'No CSV file provided' };
  }

  const isCsv =
    fileEntry.type === 'text/csv' ||
    fileEntry.type === 'application/vnd.ms-excel' ||
    fileEntry.name.toLowerCase().endsWith('.csv');
  if (!isCsv) {
    return { ok: false, error: 'File must be a CSV (.csv)' };
  }
  if (fileEntry.size > MAX_FILE_BYTES) {
    return { ok: false, error: 'File exceeds 5MB limit' };
  }

  const text = await fileEntry.text();
  const parsed = parseKotakCsv(text);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  // Use the most recent transaction date as the statement date — the export may be
  // newest-first or oldest-first, so don't assume the last row is the latest.
  const statementDate =
    parsed.lines.reduce<Date | null>(
      (max, l) => (max === null || l.txnDate > max ? l.txnDate : max),
      null,
    ) ?? new Date();

  try {
    const [statement] = await db
      .insert(appBankStatement)
      .values({
        orgId,
        accountName,
        statementDate,
        openingBalance: parsed.openingBalance.toFixed(2),
        closingBalance: parsed.closingBalance.toFixed(2),
        uploadedBy: session.user.id,
      })
      .returning({ id: appBankStatement.id });

    if (!statement) {
      return { ok: false, error: 'Failed to create statement' };
    }

    await db.insert(appBankStatementLine).values(
      parsed.lines.map((line) => ({
        statementId: statement.id,
        txnDate: line.txnDate,
        description: line.description,
        reference: line.reference,
        debitAmount: line.debitAmount.toFixed(2),
        creditAmount: line.creditAmount.toFixed(2),
        balance: line.balance.toFixed(2),
        position: line.position,
      })),
    );

    revalidatePath('/bank-reconcile');
    logger.info('Bank statement imported', {
      actor: session.user.id,
      statementId: statement.id,
      lineCount: parsed.lines.length,
    });

    return {
      ok: true,
      statementId: statement.id,
      lineCount: parsed.lines.length,
    };
  } catch (error) {
    logger.error('Bank statement import failed', {
      actor: session.user.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, error: 'Database error during import' };
  }
}
