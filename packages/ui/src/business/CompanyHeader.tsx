import { cn } from '../cn';
import { formatGSTIN } from '../utils/formatGSTIN';
import { Logo } from './Logo';

interface CompanyHeaderProps {
  legalName?: string;
  tradeName?: string;
  /** GSTIN (raw 15-char string) */
  gstin?: string;
  cin?: string;
  address?: string | string[];
  phone?: string;
  email?: string;
  website?: string;
  showLogo?: boolean;
  className?: string;
}

/**
 * CompanyHeader — compact company identity bar for document headers.
 * Renders logo (optional) + trade name + legal name + GSTIN + CIN + contact.
 * Server-Component-friendly (Logo uses 'use client' only for error handling).
 *
 * @example
 * <CompanyHeader
 *   legalName="Caropet Technologies Private Limited"
 *   tradeName="RAPID CIRCUITRY"
 *   gstin="36AAJCC4328F1ZR"
 *   cin="U74999TG2021PTC150690"
 *   address="6-3-628/7/1, Anand Nagar Colony, Hyderabad TG 500004"
 * />
 */
export function CompanyHeader({
  legalName,
  tradeName,
  gstin,
  cin,
  address,
  phone,
  email,
  website,
  showLogo = true,
  className,
}: CompanyHeaderProps) {
  const addressLines = Array.isArray(address) ? address : address ? [address] : [];

  return (
    <header className={cn('flex items-start gap-4 border-b border-border pb-4', className)}>
      {showLogo && (
        <div className="shrink-0">
          <Logo width={140} />
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-0.5">
        {tradeName && (
          <p className="text-xl font-bold tracking-widest text-[--color-brand-primary] uppercase leading-none">
            {tradeName}
          </p>
        )}
        {legalName && <p className="text-sm text-muted-foreground">{legalName}</p>}

        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground pt-1">
          {gstin && (
            <span>
              <span className="font-medium text-foreground">GSTIN:</span> {formatGSTIN(gstin)}
            </span>
          )}
          {cin && (
            <span>
              <span className="font-medium text-foreground">CIN:</span> {cin}
            </span>
          )}
        </div>

        {addressLines.length > 0 && (
          <address className="not-italic text-xs text-muted-foreground leading-relaxed pt-0.5">
            {addressLines.join(', ')}
          </address>
        )}

        <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground pt-0.5">
          {phone && <span>{phone}</span>}
          {email && <span>{email}</span>}
          {website && (
            <a
              href={website}
              className="underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring rounded"
              target="_blank"
              rel="noopener noreferrer"
            >
              {website.replace(/^https?:\/\//, '')}
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
