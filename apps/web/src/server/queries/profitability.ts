import 'server-only';

import {
  appBomLine,
  appBomVersion,
  appItem,
  appLaborRate,
  appOrganization,
  appProject,
  appProjectMilestone,
  appTimeEntry,
  users,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, eq, sql } from 'drizzle-orm';

/**
 * FP&A Phase 2 — project & customer profitability.
 *   Revenue (contract)  = Σ milestone billing amount  (recognized = completed)
 *   Labour cost         = Σ time-entry hours × role cost rate (app_labor_rate)
 *   Materials cost      = Σ BOM line qty × item default rate (planned)
 *   Margin              = contract − (labour + materials)
 *
 * Resilient: the labour-rate table (migration 0021) and the BOM item link
 * (0019) may be unapplied — those parts degrade to 0 rather than crashing.
 */

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;
const pct = (part: number, whole: number): number =>
  whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10;

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export interface RoleRate {
  role: string;
  costRate: number;
}

export interface ProjectProfit {
  id: string;
  code: string;
  name: string;
  customer: string | null;
  contract: number;
  recognized: number;
  labourCost: number;
  materialsCost: number;
  cost: number;
  margin: number;
  marginPct: number;
  hours: number;
  billableHours: number;
  utilizationPct: number;
}

export interface CustomerProfit {
  name: string;
  contract: number;
  cost: number;
  margin: number;
  marginPct: number;
  projects: number;
}

export interface Profitability {
  rates: RoleRate[];
  ratesSet: boolean;
  projects: ProjectProfit[];
  customers: CustomerProfit[];
  totals: { contract: number; cost: number; margin: number; marginPct: number };
}

export async function getProfitability(): Promise<Profitability> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';

  const [rateRows, projectRows, milestoneRows, timeRows, materialRows] = await Promise.all([
    safe(
      db
        .select({ role: appLaborRate.role, costRate: appLaborRate.costRate })
        .from(appLaborRate)
        .where(eq(appLaborRate.orgId, orgId)),
      [],
    ),
    db
      .select({
        id: appProject.id,
        code: appProject.code,
        name: appProject.name,
        customer: appOrganization.legalName,
      })
      .from(appProject)
      .leftJoin(appOrganization, eq(appProject.organizationId, appOrganization.id))
      .where(eq(appProject.orgId, orgId)),
    db
      .select({
        projectId: appProjectMilestone.projectId,
        contract: sql<string>`coalesce(sum(${appProjectMilestone.billingAmount}), 0)`,
        recognized: sql<string>`coalesce(sum(case when ${appProjectMilestone.status} = 'completed' then ${appProjectMilestone.billingAmount} else 0 end), 0)`,
      })
      .from(appProjectMilestone)
      .innerJoin(appProject, eq(appProjectMilestone.projectId, appProject.id))
      .where(eq(appProject.orgId, orgId))
      .groupBy(appProjectMilestone.projectId),
    db
      .select({
        projectId: appTimeEntry.projectId,
        role: users.role,
        hours: sql<string>`coalesce(sum(${appTimeEntry.hours}), 0)`,
        billableHours: sql<string>`coalesce(sum(case when ${appTimeEntry.billable} then ${appTimeEntry.hours} else 0 end), 0)`,
      })
      .from(appTimeEntry)
      .innerJoin(users, eq(appTimeEntry.userId, users.id))
      .innerJoin(appProject, eq(appTimeEntry.projectId, appProject.id))
      .where(eq(appProject.orgId, orgId))
      .groupBy(appTimeEntry.projectId, users.role),
    safe(
      db
        .select({
          projectId: appBomVersion.projectId,
          cost: sql<string>`coalesce(sum(${appBomLine.qty} * coalesce(${appItem.defaultRate}, 0)), 0)`,
        })
        .from(appBomLine)
        .innerJoin(appBomVersion, eq(appBomLine.versionId, appBomVersion.id))
        .innerJoin(appItem, eq(appBomLine.itemId, appItem.id))
        .innerJoin(appProject, eq(appBomVersion.projectId, appProject.id))
        .where(and(eq(appProject.orgId, orgId), eq(appBomVersion.kind, 'MBOM')))
        .groupBy(appBomVersion.projectId),
      [],
    ),
  ]);

  const rateByRole = new Map(rateRows.map((r) => [r.role, num(r.costRate)]));
  const milestoneByProject = new Map(milestoneRows.map((m) => [m.projectId, m]));
  const materialByProject = new Map(materialRows.map((m) => [m.projectId, num(m.cost)]));

  // Aggregate labour hours + cost per project from the (project, role) rows.
  const labourByProject = new Map<string, { hours: number; billable: number; cost: number }>();
  for (const t of timeRows) {
    const hours = num(t.hours);
    const billable = num(t.billableHours);
    const cost = hours * (rateByRole.get(t.role) ?? 0);
    const cur = labourByProject.get(t.projectId) ?? { hours: 0, billable: 0, cost: 0 };
    cur.hours += hours;
    cur.billable += billable;
    cur.cost += cost;
    labourByProject.set(t.projectId, cur);
  }

  const projects: ProjectProfit[] = projectRows.map((p) => {
    const ms = milestoneByProject.get(p.id);
    const lab = labourByProject.get(p.id) ?? { hours: 0, billable: 0, cost: 0 };
    const contract = num(ms?.contract);
    const recognized = num(ms?.recognized);
    const materialsCost = materialByProject.get(p.id) ?? 0;
    const cost = lab.cost + materialsCost;
    const margin = contract - cost;
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      customer: p.customer,
      contract,
      recognized,
      labourCost: lab.cost,
      materialsCost,
      cost,
      margin,
      marginPct: pct(margin, contract),
      hours: lab.hours,
      billableHours: lab.billable,
      utilizationPct: pct(lab.billable, lab.hours),
    };
  });

  // Only surface projects that carry money or effort.
  const active = projects
    .filter((p) => p.contract > 0 || p.cost > 0 || p.hours > 0)
    .sort((a, b) => b.contract - a.contract);

  // Customer roll-up.
  const custMap = new Map<string, CustomerProfit>();
  for (const p of active) {
    const name = p.customer ?? 'Unassigned';
    const c = custMap.get(name) ?? {
      name,
      contract: 0,
      cost: 0,
      margin: 0,
      marginPct: 0,
      projects: 0,
    };
    c.contract += p.contract;
    c.cost += p.cost;
    c.margin += p.margin;
    c.projects += 1;
    custMap.set(name, c);
  }
  const customers = [...custMap.values()]
    .map((c) => ({ ...c, marginPct: pct(c.margin, c.contract) }))
    .sort((a, b) => b.contract - a.contract);

  const totContract = active.reduce((s, p) => s + p.contract, 0);
  const totCost = active.reduce((s, p) => s + p.cost, 0);
  const totMargin = totContract - totCost;

  return {
    rates: rateRows.map((r) => ({ role: r.role, costRate: num(r.costRate) })),
    ratesSet: rateRows.some((r) => num(r.costRate) > 0),
    projects: active,
    customers,
    totals: {
      contract: totContract,
      cost: totCost,
      margin: totMargin,
      marginPct: pct(totMargin, totContract),
    },
  };
}
