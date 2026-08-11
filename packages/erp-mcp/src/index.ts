import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { Pool } from 'pg';

/**
 * Rapid Circuitry ERP — MCP server.
 *
 * Exposes the ERP's Postgres database (the `app_*` tables owned by the Next.js
 * app) to Claude Desktop and any other MCP client over stdio. Full read + write
 * was selected, so this ships generic `query` / `execute` / schema-introspection
 * tools plus curated convenience tools.
 *
 * SAFETY — the database is SHARED with Frappe Cloud (its `tab*` tables). To stop
 * an accidental prompt from corrupting Frappe data, write statements that touch
 * `tab*` identifiers are rejected unless ERP_MCP_ALLOW_FRAPPE=1, and a few
 * catastrophic operations (DROP DATABASE/SCHEMA, role/grant changes) are always
 * blocked. Point DATABASE_URL at a least-privilege role limited to `app_*`.
 */

// ── Config ───────────────────────────────────────────────────────────────────

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  process.stderr.write(
    'rapidcircuitry-erp-mcp: DATABASE_URL is not set. Add it to the MCP server "env" block.\n',
  );
  process.exit(1);
}

/** Single-tenant org the ERP runs as; curated tools scope to it. Overridable. */
const ORG_ID = process.env.ERP_MCP_ORG_ID ?? '4f62ee3f-3726-4392-bb05-f2c40a4871b8';
const ALLOW_FRAPPE = process.env.ERP_MCP_ALLOW_FRAPPE === '1';
const MAX_ROWS = Math.max(1, Math.min(2000, Number(process.env.ERP_MCP_MAX_ROWS) || 200));

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 4,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  // Supabase/managed PG needs TLS; relax cert pinning for the desktop client.
  ssl: /supabase|sslmode=require/i.test(DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
});

// ── Helpers ──────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>;

async function run(
  sql: string,
  params: unknown[] = [],
): Promise<{ rows: Row[]; rowCount: number }> {
  const res = await pool.query(sql, params);
  return { rows: res.rows as Row[], rowCount: res.rowCount ?? 0 };
}

function ok(text: string): { content: { type: 'text'; text: string }[] } {
  return { content: [{ type: 'text', text }] };
}
function fail(text: string): { content: { type: 'text'; text: string }[]; isError: true } {
  return { content: [{ type: 'text', text }], isError: true };
}

/** Pretty-print rows as JSON, capping the row count so huge tables don't flood context. */
function rowsText(rows: Row[], cap = MAX_ROWS): string {
  const shown = rows.slice(0, cap);
  const note =
    rows.length > cap ? `\n… ${rows.length - cap} more row(s) not shown (increase max_rows).` : '';
  return `${shown.length} row(s):\n${JSON.stringify(shown, null, 2)}${note}`;
}

const IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
function safeIdent(name: unknown): string {
  if (typeof name !== 'string' || !IDENT.test(name)) {
    throw new Error(`Invalid identifier: ${String(name)}`);
  }
  return name;
}

function stripComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim();
}

/** Reject anything that isn't a single read statement. */
function assertReadOnly(sql: string): void {
  const s = stripComments(sql).replace(/;\s*$/, '');
  if (s.includes(';')) throw new Error('Only a single statement is allowed.');
  if (!/^(select|with|explain|show|table)\b/i.test(s)) {
    throw new Error('query is read-only — use the `execute` tool for writes.');
  }
}

const CATASTROPHIC =
  /\b(drop\s+database|create\s+database|drop\s+schema|create\s+schema|drop\s+role|create\s+role|alter\s+role|grant\s+|revoke\s+|drop\s+owned)\b/i;
const FRAPPE_TABLE = /(\btab[A-Z])|("tab[A-Z ])/;

/** Guard a write statement: block catastrophic ops and (by default) Frappe tables. */
function assertWriteAllowed(sql: string): void {
  const s = stripComments(sql);
  if (CATASTROPHIC.test(s)) {
    throw new Error('Refused: database/schema/role-level operations are blocked.');
  }
  if (!ALLOW_FRAPPE && FRAPPE_TABLE.test(s)) {
    throw new Error(
      'Refused: this statement references Frappe `tab*` tables (shared DB). ' +
        'Set ERP_MCP_ALLOW_FRAPPE=1 only if you really intend to write Frappe data.',
    );
  }
}

// ── Curated-write enums (mirror apps/web/src/db/schema.ts) ───────────────────

/** app_project_status pgEnum values. */
const PROJECT_STATUSES = ['draft', 'active', 'on_hold', 'completed', 'cancelled'] as const;
/** app_project_milestone.status is a varchar; allowed values per projects actions. */
const MILESTONE_STATUSES = ['planned', 'in_progress', 'completed', 'blocked'] as const;
/** app_task.status is a varchar typed as TaskStatus. */
const TASK_STATUSES = [
  'open',
  'in_progress',
  'in_review',
  'pending_approval',
  'done',
  'rejected',
] as const;
/** app_task.priority is a varchar typed as TaskPriority. */
const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

/** Shared refusal when a write tool is called without confirm:true. */
function confirmRefusal(): ReturnType<typeof fail> {
  return fail('Refused: set confirm=true to run a write. Preview the change with the user first.');
}

// ── Fiscal year (India, Apr–Mar) ─────────────────────────────────────────────

function currentFy(date = new Date()): string {
  const y = date.getFullYear();
  const startYear = date.getMonth() + 1 >= 4 ? y : y - 1;
  return `${startYear}-${String(startYear + 1).slice(2)}`;
}
function fyRange(fy: string): { start: string; end: string } {
  const sy = Number.parseInt(fy.slice(0, 4), 10) || new Date().getFullYear();
  // ISO date strings for SQL comparison.
  return { start: `${sy}-04-01`, end: `${sy + 1}-03-31` };
}

// ── Tool definitions ─────────────────────────────────────────────────────────

const TOOLS: Tool[] = [
  {
    name: 'list_tables',
    description:
      "List the ERP's own tables (app_*) with row counts. Start here to discover what data exists.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'describe_table',
    description: 'Show the columns and types of a table (use list_tables first to find names).',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string', description: 'Table name, e.g. app_sales_doc' } },
      required: ['table'],
    },
  },
  {
    name: 'query',
    description:
      'Run a READ-ONLY SQL query (SELECT/WITH/EXPLAIN) and return rows as JSON. Use $1,$2… placeholders with `params`. A LIMIT is appended if you omit one.',
    inputSchema: {
      type: 'object',
      properties: {
        sql: { type: 'string', description: 'A single SELECT/WITH statement.' },
        params: { type: 'array', description: 'Positional parameters for $1,$2,…', items: {} },
        max_rows: { type: 'number', description: `Row cap (default ${MAX_ROWS}).` },
      },
      required: ['sql'],
    },
  },
  {
    name: 'execute',
    description:
      'Run a WRITE statement (INSERT/UPDATE/DELETE/DDL) against the ERP. Requires confirm:true. Frappe `tab*` tables and database/role ops are blocked. Add `RETURNING *` to see affected rows.',
    inputSchema: {
      type: 'object',
      properties: {
        sql: { type: 'string', description: 'A single write statement.' },
        params: { type: 'array', description: 'Positional parameters for $1,$2,…', items: {} },
        confirm: { type: 'boolean', description: 'Must be true to actually run the write.' },
      },
      required: ['sql', 'confirm'],
    },
  },
  {
    name: 'create_task',
    description:
      'Create a task (app_task). Requires confirm:true. Provide a title; optionally link a project/milestone/customer org, set status (open|in_progress|in_review|pending_approval|done|rejected, default open), priority (low|medium|high|urgent, default medium) and an assignee user id.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Task title (required).' },
        description: { type: 'string', description: 'Optional task description.' },
        project_id: { type: 'string', description: 'Optional app_project id to link.' },
        milestone_id: { type: 'string', description: 'Optional app_project_milestone id to link.' },
        organization_id: { type: 'string', description: 'Optional customer app_organization id.' },
        status: {
          type: 'string',
          description: 'open|in_progress|in_review|pending_approval|done|rejected (default open).',
        },
        priority: { type: 'string', description: 'low|medium|high|urgent (default medium).' },
        assignee_id: { type: 'string', description: 'Optional assignee user id.' },
        confirm: { type: 'boolean', description: 'Must be true to actually run the write.' },
      },
      required: ['title', 'confirm'],
    },
  },
  {
    name: 'update_project_status',
    description:
      'Set app_project.status for a project id. Requires confirm:true. Status must be one of: draft, active, on_hold, completed, cancelled.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'app_project id to update.' },
        status: {
          type: 'string',
          description: 'draft|active|on_hold|completed|cancelled.',
        },
        confirm: { type: 'boolean', description: 'Must be true to actually run the write.' },
      },
      required: ['project_id', 'status', 'confirm'],
    },
  },
  {
    name: 'update_milestone_status',
    description:
      'Set app_project_milestone.status for a milestone id. Requires confirm:true. Status must be one of: planned, in_progress, completed, blocked. Sets completed_at when moving to completed.',
    inputSchema: {
      type: 'object',
      properties: {
        milestone_id: { type: 'string', description: 'app_project_milestone id to update.' },
        status: {
          type: 'string',
          description: 'planned|in_progress|completed|blocked.',
        },
        confirm: { type: 'boolean', description: 'Must be true to actually run the write.' },
      },
      required: ['milestone_id', 'status', 'confirm'],
    },
  },
  {
    name: 'record_customer_payment',
    description:
      'Record a customer payment (app_customer_payment). Requires confirm:true. Needs the customer organization id, an amount and a payment date; optionally a payment method, sales-doc link, currency (default INR) and notes.',
    inputSchema: {
      type: 'object',
      properties: {
        organization_id: {
          type: 'string',
          description: 'Customer app_organization id (required).',
        },
        amount: { type: 'number', description: 'Payment amount (required, > 0).' },
        payment_date: {
          type: 'string',
          description: 'Payment date (ISO, e.g. 2026-06-23). Defaults to today.',
        },
        payment_method: {
          type: 'string',
          description: 'Optional method/mode label, e.g. bank_transfer, upi, cheque, cash.',
        },
        sales_doc_id: {
          type: 'string',
          description: 'Optional app_sales_doc id to apply against.',
        },
        currency: { type: 'string', description: '3-letter currency (default INR).' },
        notes: { type: 'string', description: 'Optional notes.' },
        confirm: { type: 'boolean', description: 'Must be true to actually run the write.' },
      },
      required: ['organization_id', 'amount', 'confirm'],
    },
  },
  {
    name: 'list_projects',
    description: 'List projects with status and progress.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'draft|active|on_hold|completed|cancelled' },
        search: { type: 'string', description: 'Match in code or name' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'list_sales_documents',
    description: 'List quotations / proformas / tax invoices with totals and status.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', description: 'quotation|proforma|tax_invoice|credit_note' },
        status: { type: 'string' },
        search: { type: 'string', description: 'Match in document number' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'list_organizations',
    description: 'List customers / suppliers (organizations) with GSTIN.',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', description: 'customer|supplier|all (default all)' },
        search: { type: 'string', description: 'Match in legal or trade name' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'list_items',
    description: 'List inventory / catalogue items with business unit and default rate.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Match in item name' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'financial_summary',
    description:
      'Headline financials for a fiscal year (Apr–Mar): revenue, invoice count, receivables, payables, output/input GST.',
    inputSchema: {
      type: 'object',
      properties: { fy: { type: 'string', description: 'e.g. 2026-27 (default: current FY)' } },
    },
  },
];

// ── Tool handlers ────────────────────────────────────────────────────────────

function intOr(v: unknown, def: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_ROWS) : def;
}

async function handle(name: string, args: Row): Promise<ReturnType<typeof ok>> {
  switch (name) {
    case 'list_tables': {
      const { rows } = await run(
        `select c.relname as table,
                coalesce(s.n_live_tup, 0)::bigint as approx_rows
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
           left join pg_stat_user_tables s on s.relid = c.oid
          where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'app\\_%'
          order by c.relname`,
      );
      return ok(rowsText(rows, 500));
    }

    case 'describe_table': {
      const table = safeIdent(args.table);
      const { rows } = await run(
        `select column_name, data_type, is_nullable, column_default
           from information_schema.columns
          where table_schema = 'public' and table_name = $1
          order by ordinal_position`,
        [table],
      );
      if (rows.length === 0) return fail(`No such table in public schema: ${table}`);
      return ok(`Columns of ${table}:\n${JSON.stringify(rows, null, 2)}`);
    }

    case 'query': {
      const sql = String(args.sql ?? '');
      assertReadOnly(sql);
      const cap = intOr(args.max_rows, MAX_ROWS);
      const params = Array.isArray(args.params) ? args.params : [];
      const bounded = /\blimit\b/i.test(sql)
        ? sql.replace(/;\s*$/, '')
        : `${sql.replace(/;\s*$/, '')} limit ${cap}`;
      const { rows } = await run(bounded, params);
      return ok(rowsText(rows, cap));
    }

    case 'execute': {
      const sql = String(args.sql ?? '');
      if (args.confirm !== true) {
        return fail(
          'Refused: set confirm=true to run a write. Preview the SQL with the user first.',
        );
      }
      assertWriteAllowed(sql);
      const params = Array.isArray(args.params) ? args.params : [];
      const { rows, rowCount } = await run(sql, params);
      const ret = rows.length > 0 ? `\nReturned rows:\n${rowsText(rows)}` : '';
      return ok(`OK — ${rowCount} row(s) affected.${ret}`);
    }

    case 'create_task': {
      if (args.confirm !== true) return confirmRefusal();
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title) return fail('create_task: `title` is required.');
      const status =
        args.status === undefined || args.status === null ? 'open' : String(args.status);
      if (!(TASK_STATUSES as readonly string[]).includes(status)) {
        return fail(
          `create_task: invalid status "${status}". Allowed: ${TASK_STATUSES.join(', ')}.`,
        );
      }
      const priority =
        args.priority === undefined || args.priority === null ? 'medium' : String(args.priority);
      if (!(TASK_PRIORITIES as readonly string[]).includes(priority)) {
        return fail(
          `create_task: invalid priority "${priority}". Allowed: ${TASK_PRIORITIES.join(', ')}.`,
        );
      }
      const sql = `insert into app_task
          (org_id, organization_id, project_id, milestone_id, title, description,
           status, priority, assignee_id)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        returning id, title, status, priority, project_id, milestone_id, assignee_id`;
      const params = [
        ORG_ID,
        typeof args.organization_id === 'string' ? args.organization_id : null,
        typeof args.project_id === 'string' ? args.project_id : null,
        typeof args.milestone_id === 'string' ? args.milestone_id : null,
        title,
        typeof args.description === 'string' ? args.description : null,
        status,
        priority,
        typeof args.assignee_id === 'string' ? args.assignee_id : null,
      ];
      assertWriteAllowed(sql);
      const { rows, rowCount } = await run(sql, params);
      return ok(`OK — created ${rowCount} task.\n${rowsText(rows)}`);
    }

    case 'update_project_status': {
      if (args.confirm !== true) return confirmRefusal();
      const projectId = typeof args.project_id === 'string' ? args.project_id : '';
      if (!projectId) return fail('update_project_status: `project_id` is required.');
      const status = String(args.status ?? '');
      if (!(PROJECT_STATUSES as readonly string[]).includes(status)) {
        return fail(
          `update_project_status: invalid status "${status}". Allowed: ${PROJECT_STATUSES.join(', ')}.`,
        );
      }
      const sql = `update app_project set status = $1, updated_at = now()
         where id = $2 and org_id = $3
        returning id, code, name, status`;
      assertWriteAllowed(sql);
      const { rows, rowCount } = await run(sql, [status, projectId, ORG_ID]);
      if (rowCount === 0)
        return fail(`update_project_status: no project ${projectId} in this org.`);
      return ok(`OK — updated ${rowCount} project.\n${rowsText(rows)}`);
    }

    case 'update_milestone_status': {
      if (args.confirm !== true) return confirmRefusal();
      const milestoneId = typeof args.milestone_id === 'string' ? args.milestone_id : '';
      if (!milestoneId) return fail('update_milestone_status: `milestone_id` is required.');
      const status = String(args.status ?? '');
      if (!(MILESTONE_STATUSES as readonly string[]).includes(status)) {
        return fail(
          `update_milestone_status: invalid status "${status}". Allowed: ${MILESTONE_STATUSES.join(', ')}.`,
        );
      }
      // Set/clear completed_at to keep it consistent with the lifecycle.
      const sql = `update app_project_milestone
            set status = $1,
                completed_at = case when $1 = 'completed' then now() else null end
          where id = $2
        returning id, name, status, completed_at`;
      assertWriteAllowed(sql);
      const { rows, rowCount } = await run(sql, [status, milestoneId]);
      if (rowCount === 0) return fail(`update_milestone_status: no milestone ${milestoneId}.`);
      return ok(`OK — updated ${rowCount} milestone.\n${rowsText(rows)}`);
    }

    case 'record_customer_payment': {
      if (args.confirm !== true) return confirmRefusal();
      const organizationId = typeof args.organization_id === 'string' ? args.organization_id : '';
      if (!organizationId) {
        return fail('record_customer_payment: `organization_id` (customer) is required.');
      }
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return fail('record_customer_payment: `amount` must be a number greater than 0.');
      }
      const paymentDate =
        typeof args.payment_date === 'string' && args.payment_date.trim()
          ? args.payment_date.trim()
          : new Date().toISOString().slice(0, 10);
      const currency =
        typeof args.currency === 'string' && args.currency.trim()
          ? args.currency.trim().toUpperCase()
          : 'INR';
      const sql = `insert into app_customer_payment
          (org_id, organization_id, sales_doc_id, payment_date, amount,
           currency, payment_method, notes)
        values ($1, $2, $3, $4, $5, $6, $7, $8)
        returning id, organization_id, sales_doc_id, payment_date, amount, currency, payment_method`;
      const params = [
        ORG_ID,
        organizationId,
        typeof args.sales_doc_id === 'string' ? args.sales_doc_id : null,
        paymentDate,
        amount,
        currency,
        typeof args.payment_method === 'string' ? args.payment_method : null,
        typeof args.notes === 'string' ? args.notes : null,
      ];
      assertWriteAllowed(sql);
      const { rows, rowCount } = await run(sql, params);
      return ok(`OK — recorded ${rowCount} customer payment.\n${rowsText(rows)}`);
    }

    case 'list_projects': {
      const where: string[] = ['org_id = $1'];
      const params: unknown[] = [ORG_ID];
      if (typeof args.status === 'string') {
        params.push(args.status);
        where.push(`status = $${params.length}`);
      }
      if (typeof args.search === 'string' && args.search.trim()) {
        params.push(`%${args.search.trim()}%`);
        where.push(`(code ilike $${params.length} or name ilike $${params.length})`);
      }
      params.push(intOr(args.limit, 50));
      const { rows } = await run(
        `select id, code, name, type, status, percent_complete, organization_id
           from app_project where ${where.join(' and ')}
          order by code limit $${params.length}`,
        params,
      );
      return ok(rowsText(rows));
    }

    case 'list_sales_documents': {
      const where: string[] = ['d.org_id = $1'];
      const params: unknown[] = [ORG_ID];
      if (typeof args.type === 'string') {
        params.push(args.type);
        where.push(`d.type = $${params.length}`);
      }
      if (typeof args.status === 'string') {
        params.push(args.status);
        where.push(`d.status = $${params.length}`);
      }
      if (typeof args.search === 'string' && args.search.trim()) {
        params.push(`%${args.search.trim()}%`);
        where.push(`d.doc_number ilike $${params.length}`);
      }
      params.push(intOr(args.limit, 50));
      const { rows } = await run(
        `select d.id, d.doc_number, d.type, d.status, d.doc_date,
                d.subtotal, d.total, o.legal_name as customer
           from app_sales_doc d
           left join app_organization o on o.id = d.organization_id
          where ${where.join(' and ')}
          order by d.doc_date desc nulls last limit $${params.length}`,
        params,
      );
      return ok(rowsText(rows));
    }

    case 'list_organizations': {
      const where: string[] = ['org_id = $1'];
      const params: unknown[] = [ORG_ID];
      if (args.role === 'customer') where.push('is_customer = true');
      else if (args.role === 'supplier') where.push('is_supplier = true');
      if (typeof args.search === 'string' && args.search.trim()) {
        params.push(`%${args.search.trim()}%`);
        where.push(`(legal_name ilike $${params.length} or trade_name ilike $${params.length})`);
      }
      params.push(intOr(args.limit, 50));
      const { rows } = await run(
        `select id, legal_name, trade_name, gstin, is_customer, is_supplier
           from app_organization where ${where.join(' and ')}
          order by legal_name limit $${params.length}`,
        params,
      );
      return ok(rowsText(rows));
    }

    case 'list_items': {
      const where: string[] = ['org_id = $1'];
      const params: unknown[] = [ORG_ID];
      if (typeof args.search === 'string' && args.search.trim()) {
        params.push(`%${args.search.trim()}%`);
        where.push(`name ilike $${params.length}`);
      }
      params.push(intOr(args.limit, 50));
      const { rows } = await run(
        `select id, name, business_unit, default_rate
           from app_item where ${where.join(' and ')}
          order by name limit $${params.length}`,
        params,
      );
      return ok(rowsText(rows));
    }

    case 'financial_summary': {
      const fy =
        typeof args.fy === 'string' && /^\d{4}-\d{2}$/.test(args.fy) ? args.fy : currentFy();
      const { start, end } = fyRange(fy);
      const [rev, ar, ap] = await Promise.all([
        run(
          `select coalesce(sum(subtotal),0) as revenue_ex_gst,
                  coalesce(sum(cgst+sgst+igst),0) as output_gst,
                  count(*) as invoice_count
             from app_sales_doc
            where org_id = $1 and type = 'tax_invoice' and status = 'submitted'
              and doc_date between $2 and $3`,
          [ORG_ID, start, end],
        ),
        run(
          `select coalesce((select sum(total) from app_sales_doc
                              where org_id = $1 and type='tax_invoice' and status='submitted'),0)
                  - coalesce((select sum(amount) from app_customer_payment where org_id = $1),0)
                  as receivables_outstanding`,
          [ORG_ID],
        ),
        run(
          `select coalesce(sum(total - coalesce(paid_amount,0)),0) as payables_outstanding,
                  coalesce(sum(cgst+sgst+igst),0) as input_gst_open
             from app_vendor_bill
            where org_id = $1 and status not in ('paid','cancelled')`,
          [ORG_ID],
        ),
      ]);
      const summary = {
        fiscal_year: fy,
        period: { start, end },
        ...(rev.rows[0] ?? {}),
        ...(ar.rows[0] ?? {}),
        ...(ap.rows[0] ?? {}),
      };
      return ok(JSON.stringify(summary, null, 2));
    }

    default:
      return fail(`Unknown tool: ${name}`);
  }
}

// ── Server wiring ────────────────────────────────────────────────────────────

const server = new Server(
  { name: 'rapidcircuitry-erp', version: '0.1.0' },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  try {
    return await handle(name, (args ?? {}) as Row);
  } catch (err) {
    return fail(`Error in ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write('rapidcircuitry-erp-mcp: ready (stdio).\n');
}

main().catch((err) => {
  process.stderr.write(`rapidcircuitry-erp-mcp: fatal: ${String(err)}\n`);
  process.exit(1);
});
