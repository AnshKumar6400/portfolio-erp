import { cn } from '../cn';
import { Separator } from '../primitives/separator';
import { AmountDisplay } from './AmountDisplay';

interface TaxLine {
  label: string;
  paise: bigint;
}

interface MoneyTotalsBlockProps {
  subtotalPaise: bigint;
  /** CGST — present for intra-state transactions */
  cgstPaise?: bigint;
  /** SGST — present for intra-state transactions */
  sgstPaise?: bigint;
  /** IGST — present for inter-state transactions */
  igstPaise?: bigint;
  /** Additional charges (freight, packaging, etc.) */
  extraLines?: TaxLine[];
  /** TDS deduction if applicable */
  tdsPaise?: bigint;
  /** Round off — negative means deducted */
  roundOffPaise?: bigint;
  /** Total after all taxes */
  totalPaise: bigint;
  className?: string;
}

/**
 * MoneyTotalsBlock — subtotal / tax / total row stack for invoice footers.
 * Server-Component-friendly. Renders CGST+SGST or IGST lines based on props.
 *
 * @example
 * <MoneyTotalsBlock
 *   subtotalPaise={10000n}
 *   cgstPaise={900n}
 *   sgstPaise={900n}
 *   totalPaise={11800n}
 * />
 */
export function MoneyTotalsBlock({
  subtotalPaise,
  cgstPaise,
  sgstPaise,
  igstPaise,
  extraLines = [],
  tdsPaise,
  roundOffPaise,
  totalPaise,
  className,
}: MoneyTotalsBlockProps) {
  const rows: Array<{ label: string; paise: bigint; negative?: boolean }> = [
    { label: 'Subtotal', paise: subtotalPaise },
  ];

  if (cgstPaise !== undefined) rows.push({ label: 'CGST', paise: cgstPaise });
  if (sgstPaise !== undefined) rows.push({ label: 'SGST', paise: sgstPaise });
  if (igstPaise !== undefined) rows.push({ label: 'IGST', paise: igstPaise });

  for (const line of extraLines) {
    rows.push({ label: line.label, paise: line.paise });
  }

  if (tdsPaise !== undefined && tdsPaise !== 0n) {
    rows.push({ label: 'TDS Deduction', paise: tdsPaise, negative: true });
  }

  if (roundOffPaise !== undefined && roundOffPaise !== 0n) {
    rows.push({
      label: 'Round Off',
      paise: roundOffPaise < 0n ? -roundOffPaise : roundOffPaise,
      negative: roundOffPaise < 0n,
    });
  }

  return (
    <dl className={cn('w-full space-y-1 text-sm', className)}>
      {rows.map(({ label, paise, negative }) => (
        <div key={label} className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>
            <AmountDisplay paise={paise} variant={negative ? 'negative' : 'default'} />
          </dd>
        </div>
      ))}

      <Separator className="my-2" />

      <div className="flex items-center justify-between gap-4 font-semibold text-base">
        <dt>Total</dt>
        <dd>
          <AmountDisplay paise={totalPaise} />
        </dd>
      </div>
    </dl>
  );
}
