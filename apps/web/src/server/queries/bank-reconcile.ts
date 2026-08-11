import 'server-only';
import { appBankStatement, appBankStatementLine } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

const NIL_ORG = '00000000-0000-0000-0000-000000000000';

export interface StatementSummary {
  id: string;
  accountName: string;
  statementDate: Date;
  openingBalance: number;
  closingBalance: number;
  createdAt: Date;
  lineCount: number;
}

export interface BankReconcileStats {
  reconciled: number;
  unmatched: number;
  balanceDiff: number;
}

export async function listBankStatements(): Promise<StatementSummary[]> {
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;
  const rows = await db
    .select({
      id: appBankStatement.id,
      accountName: appBankStatement.accountName,
      statementDate: appBankStatement.statementDate,
      openingBalance: appBankStatement.openingBalance,
      closingBalance: appBankStatement.closingBalance,
      createdAt: appBankStatement.createdAt,
      lineCount: sql<number>`(
        SELECT count(*)::int FROM ${appBankStatementLine}
        WHERE ${appBankStatementLine.statementId} = ${appBankStatement.id}
      )`,
    })
    .from(appBankStatement)
    .where(eq(appBankStatement.orgId, orgId))
    .orderBy(desc(appBankStatement.createdAt));

  return rows.map((r) => ({
    id: r.id,
    accountName: r.accountName,
    statementDate: r.statementDate,
    openingBalance: Number.parseFloat(r.openingBalance ?? '0'),
    closingBalance: Number.parseFloat(r.closingBalance ?? '0'),
    createdAt: r.createdAt,
    lineCount: Number(r.lineCount ?? 0),
  }));
}

export async function getBankReconcileStats(statementId: string): Promise<BankReconcileStats> {
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;
  const [header] = await db
    .select({
      openingBalance: appBankStatement.openingBalance,
      closingBalance: appBankStatement.closingBalance,
    })
    .from(appBankStatement)
    .where(and(eq(appBankStatement.id, statementId), eq(appBankStatement.orgId, orgId)))
    .limit(1);

  if (!header) {
    return { reconciled: 0, unmatched: 0, balanceDiff: 0 };
  }

  const counts = await db
    .select({
      status: appBankStatementLine.status,
      count: sql<number>`count(*)::int`,
    })
    .from(appBankStatementLine)
    .where(eq(appBankStatementLine.statementId, statementId))
    .groupBy(appBankStatementLine.status);

  const reconciled = counts.find((c) => c.status === 'reconciled')?.count ?? 0;
  const unmatched = counts.find((c) => c.status === 'unmatched')?.count ?? 0;
  const balanceDiff =
    Number.parseFloat(header.closingBalance ?? '0') -
    Number.parseFloat(header.openingBalance ?? '0');

  return {
    reconciled: Number(reconciled),
    unmatched: Number(unmatched),
    balanceDiff,
  };
}

export interface StatementLine {
  id: string;
  txnDate: Date;
  description: string;
  reference: string | null;
  debitAmount: number;
  creditAmount: number;
  balance: number;
  status: string;
  ledgerEntryRef: string | null;
  position: number;
}

export async function getStatementLines(statementId: string): Promise<StatementLine[]> {
  const rows = await db
    .select({
      id: appBankStatementLine.id,
      txnDate: appBankStatementLine.txnDate,
      description: appBankStatementLine.description,
      reference: appBankStatementLine.reference,
      debitAmount: appBankStatementLine.debitAmount,
      creditAmount: appBankStatementLine.creditAmount,
      balance: appBankStatementLine.balance,
      status: appBankStatementLine.status,
      ledgerEntryRef: appBankStatementLine.ledgerEntryRef,
      position: appBankStatementLine.position,
    })
    .from(appBankStatementLine)
    .where(eq(appBankStatementLine.statementId, statementId))
    .orderBy(asc(appBankStatementLine.position));

  return rows.map((r) => ({
    id: r.id,
    txnDate: r.txnDate,
    description: r.description,
    reference: r.reference,
    debitAmount: Number.parseFloat(r.debitAmount ?? '0'),
    creditAmount: Number.parseFloat(r.creditAmount ?? '0'),
    balance: Number.parseFloat(r.balance ?? '0'),
    status: r.status,
    ledgerEntryRef: r.ledgerEntryRef,
    position: r.position,
  }));
}
