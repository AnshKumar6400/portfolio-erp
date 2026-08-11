# `@rapidcircuitry/erp-mcp`

An [MCP](https://modelcontextprotocol.io) server that gives **Claude Desktop**
(or any MCP client) direct access to the Rapid Circuitry ERP database. It speaks
stdio and connects straight to Postgres via a `DATABASE_URL` you provide — the
Next.js app does **not** need to be running.

## What Claude can do with it

**Generic (full access):**

| Tool | Purpose |
| --- | --- |
| `list_tables` | Discover the ERP's `app_*` tables + row counts |
| `describe_table` | Columns and types of any table |
| `query` | Run a **read-only** `SELECT`/`WITH` and get JSON rows (params + auto-LIMIT) |
| `execute` | Run a **write** (`INSERT`/`UPDATE`/`DELETE`/DDL) — requires `confirm: true` |

**Curated convenience:**

`list_projects` · `list_sales_documents` · `list_organizations` · `list_items`
· `financial_summary` (revenue, receivables, payables, GST for a fiscal year).

## ⚠️ Safety — shared database

This database is **shared with Frappe Cloud** (its `tab*` tables). To prevent an
accidental prompt from corrupting Frappe data, `execute`:

- **blocks** any statement that references `tab*` tables — unless you set
  `ERP_MCP_ALLOW_FRAPPE=1`;
- **always blocks** `DROP DATABASE/SCHEMA`, role and `GRANT`/`REVOKE` operations;
- requires an explicit `confirm: true`.

For real safety, point `DATABASE_URL` at a **least-privilege Postgres role**
scoped to the `app_*` tables. `query` is read-only by construction.

## Setup

From the repo root:

```bash
pnpm install
pnpm --filter @rapidcircuitry/erp-mcp build
```

This produces `packages/erp-mcp/dist/index.js`.

## Connect Claude Desktop

Edit the Claude Desktop config file:

- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

Add this server (use the **absolute path** to the built file and your real
connection string):

```json
{
  "mcpServers": {
    "rapidcircuitry-erp": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/In-house-erp/packages/erp-mcp/dist/index.js"],
      "env": {
        "DATABASE_URL": "postgresql://USER:PASSWORD@HOST:5432/DBNAME"
      }
    }
  }
}
```

Restart Claude Desktop. The tools appear under the 🔌 (MCP) menu. Try:
*"List the ERP tables"*, *"Show this year's financial summary"*, or
*"Find tax invoices for ACME that are unpaid."*

## Local development

```bash
DATABASE_URL=postgresql://… pnpm --filter @rapidcircuitry/erp-mcp dev
```

`dev` runs the TypeScript directly with `tsx`. The server logs readiness to
stderr; protocol traffic is on stdio.
