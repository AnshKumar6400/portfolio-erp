import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getCompanyBrand } from '@/lib/company-config';
import { ArrowRight, BarChart3, Receipt, ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';

export default async function LandingPage() {
  const brand = await getCompanyBrand();

  return (
    <main className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Logo size="md" />
        <Button asChild variant="default">
          <Link href="/login">Sign in</Link>
        </Button>
      </header>

      <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 px-6 py-20 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground shadow-card">
          <Sparkles className="size-3.5 text-primary" />
          {brand.legalName}
        </span>
        <h1 className="text-balance text-4xl font-bold tracking-tight text-foreground sm:text-6xl">
          Accounting & Projects
        </h1>
        <p className="max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
          One source of truth for every quote, invoice, vendor bill, project P&L and GST return —
          built around how Caropet actually runs.
        </p>
        <Button size="lg" asChild className="mt-2">
          <Link href="/login">
            Sign in to dashboard <ArrowRight className="ml-1 size-4" />
          </Link>
        </Button>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-4 px-6 py-12 sm:grid-cols-3">
        <Tile
          icon={<Receipt className="size-5 text-primary" />}
          title="Quote → Invoice"
          body="Quotation, proforma, tax invoice with IRN/QR — all on letterhead."
        />
        <Tile
          icon={<BarChart3 className="size-5 text-primary" />}
          title="CEO cockpit"
          body="Cash, MTD revenue, receivables, GST liability — at a glance."
        />
        <Tile
          icon={<ShieldCheck className="size-5 text-primary" />}
          title="GST + e-invoice"
          body="GSTR-1/3B/2B drafts, IRP integration, e-way bill, TDS, exports."
        />
      </section>

      <footer className="mx-auto w-full max-w-6xl border-t border-border px-6 py-6 text-xs text-muted-foreground">
        © {new Date().getFullYear()} {brand.legalName}. All rights reserved.
      </footer>
    </main>
  );
}

function Tile({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <Card className="transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop">
      <CardContent className="flex flex-col gap-3 p-6">
        <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          {icon}
        </span>
        <h3 className="font-semibold text-foreground">{title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  );
}
