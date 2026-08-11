# Financial & Business Modeling for the CEO Dashboard (Technical Design)

> **Status:** proposed — research-backed plan. Phased + migration-first.
> **Goal:** add forward-looking **FP&A / financial-modeling** on top of the
> existing descriptive Financials module (`/finance`): cash-flow forecasting,
> project & customer profitability, budget-vs-actual variance, and
> scenario / unit-economics / break-even — tuned for a project-based EMS /
> PCB-design / IoT-consulting SME (INR, GST, Apr–Mar FY).

## 0. Where we are
`/finance` today is **descriptive** (what happened): P&L, cash flow, working
capital (DSO/DPO/DIO, CCC), GST, revenue analytics, CSV/PDF export. This adds
the **predictive / analytical** layer (what's coming, what's profitable,
plan-vs-actual, what-if).

## 1. Research synthesis (methods & formulas)

### A. 13-week cash-flow forecast + runway  *(direct method)*
The SME standard for liquidity. Build a rolling weekly grid:
```
Week_balance[w] = Week_balance[w-1] + Inflows[w] − Outflows[w]
Week_balance[0] = opening cash
Inflows[w]   = Σ open AR invoices whose expected collection date ∈ week w
                 (expected date = invoice date + customer payment terms)
Outflows[w]  = Σ open AP bills due ∈ week w  +  recurring opex run-rate
Runway       = first week where Week_balance < 0  (else "13+ weeks positive")
```
Overdue AR/AP collapse into week 0–1 (expected imminently). Rolling = recompute
each week. Sources: CFI / Cube FP&A guides on the 13-week direct cash forecast.

### B. Project & customer profitability  *(professional services)*
```
Project revenue       = invoiced (or milestone billingAmount) for the project
Project direct cost   = Σ(time entries × role cost rate) + Σ BOM/materials issued
Project gross margin   = revenue − direct cost ;  margin% = margin / revenue
Effective bill rate    = billable revenue / billable hours
Customer margin        = Σ project margin per customer ;  + revenue concentration
```
Services benchmark: production roles target **70–90% billable utilization**;
margin is driven more by utilization than by rate. Sources: Productive / Kantata
/ Mosaic PS-KPI guides (corroborated in this session's projects research).

### C. Budget vs Actual (variance)
```
Variance      = Actual − Budget
Variance%     = (Actual − Budget) / Budget
Favorable     = Actual > Budget for revenue; Actual < Budget for cost
```
Budgets are entered **per FY period × category** (and optionally per business
unit). Report actuals (from invoices/bills/expenses) beside budget with the
variance + a favorable/unfavorable cue. Static budget + a rolling forecast
column is best practice.

### D. Scenario / driver-based + unit economics + break-even
Driver-based model (don't model line-by-line — model the **drivers**):
```
Revenue        = Σ_role [ Headcount × Available_hours × Utilization% × Bill_rate ]
Active driver  = CHOOSE(scenario, Base, Best, Worst)         # scenario switch
E[output]      = Base·P_base + Best·P_best + Worst·P_worst    # prob-weighted, ΣP=1
Revenue/employee = total revenue / FTE
Break-even rev = Fixed costs / Contribution-margin ratio
Contribution margin ratio = (revenue − variable cost) / revenue
```
Patterns: a **Base/Best/Worst toggle** that recomputes KPIs; an editable
**assumptions table** (one row/driver, one column/scenario); a **tornado chart**
ranking drivers by impact (`|output_high − output_low|`, sorted); one-/two-way
**sensitivity** tables. Keep it lightweight (<~30 drivers, 3 scenarios).
Sources: Planful / CFI driver-based planning; Workday / Magnimetrics scenario +
probability weighting; Ed Bodmer / SumProduct sensitivity & tornado; Mosaic /
Drivetrain billable-utilization drivers.

## 2. Phased build (migration-first)

### Phase 1 — 13-week cash-flow forecast + runway  **(no migration)** ⭐ ship first
Derivable entirely from existing data — **no new tables**:
- Opening cash ← bank closing balance (the finance module's cash position).
- Inflows ← open submitted invoices, netted by `app_customer_payment`, bucketed
  by `docDate + app_organization.payment_terms_days`.
- Outflows ← open `app_vendor_bill` (`total − paidAmount`) by `dueDate`, plus a
  trailing expense run-rate (`app_expense` last 90d ÷ ~13) as weekly opex.
- Output: a running-balance line chart, a weekly inflow/outflow/balance table,
  and a **runway** callout. New `Forecast` tab on `/finance`.
- Resilient (try/catch → empty) like the rest of the finance module.

### Phase 2 — Project & customer profitability  *(migration 0020)*
- Needs **role cost rates** to value time entries. Migration: add a nullable
  `cost_rate` to a role/user config (or a small `app_labor_rate` table), and use
  BOM materials cost (Phase 1a) for materials. Gated on `0019` (BOM item link)
  for the materials side.
- Query: per-project revenue − (Σ time-entry hours × cost rate + Σ issued BOM
  cost) → margin; roll up by customer. New profitability view + a column on the
  project page.

### Phase 3 — Budget vs Actual  *(migration 0021)*
- Migration: `app_budget` (org, fy, period, category, business_unit?, amount).
- Settings UI to enter budgets; report on `/finance` comparing actuals
  (invoices/bills/expenses) vs budget with variance + favorable/unfavorable.

### Phase 4 — Scenario / unit economics / break-even  *(migration 0022)*
- Migration: `app_forecast_assumption` (org, scenario base|best|worst, driver,
  unit, value, probability). Seed **Base** from ERP actuals (utilization from
  timesheets, bill rate from invoices, DSO from AR aging, growth from trailing
  revenue).
- A driver-based calc layer → Base/Best/Worst toggle, prob-weighted expected
  value, revenue/employee, billable utilization, contribution-margin break-even,
  and a tornado/sensitivity view.

## 3. Constraints
- **Migration-first:** 0020/0021/0022 additive + idempotent, applied on the LAN
  before dependent code merges (DBA issues like #21/#26).
- **Internal only:** all of this is staff-facing — never in the client portal.
- **Honest sourcing:** every figure labels its basis; forecasts are clearly
  marked as projections, not actuals.
- **Phase 1 ships now** (no migration, no new inputs); Phases 2–4 need the new
  tables above and follow in sequence.

## 4. Sources
Driver-based planning — planful.com/blog/what-is-driver-based-planning, CFI
driver-based-planning-guide · Scenario + probability — blog.workday.com
scenario-modeling-101, magnimetrics.com/scenario-analysis-financial-models ·
Sensitivity / tornado — edbodmer.com tornado-diagram, golimelight.com
sensitivity-analysis · Scenario switch — fminstitute.com scenario-switch,
wallstreetprep.com choose-function · Services utilization/bill-rate —
mosaic.tech billable-utilization-rate, drivetrain.ai billable-utilization ·
(13-week cash forecast, DSO/DPO/CCC, PS KPIs, P&L structure corroborated by this
session's CEO-finance research: NetSuite, Salesforce DSO, Fathom CCC, Productive
PS-KPIs, CFI P&L.)
