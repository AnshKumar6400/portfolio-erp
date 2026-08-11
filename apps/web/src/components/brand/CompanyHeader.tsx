import { getCompanyConfig } from '@/lib/company-config';
import { cn } from '@/lib/utils';

/**
 * Full company header used on letterhead-aware pages — mirrors the registered
 * details that appear on printed invoice/PO/quote PDFs.
 */
export async function CompanyHeader({ className }: { className?: string }) {
  const cfg = await getCompanyConfig();
  const addr = cfg.registeredAddress;

  return (
    <header className={cn('border-b pb-4 text-sm', className)}>
      <h1
        className="text-xl font-bold uppercase tracking-wide"
        style={{ color: cfg.branding.primaryColor }}
      >
        {cfg.branding.wordmarkText}
      </h1>
      <p className="text-muted-foreground">{cfg.branding.subtitleText}</p>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <div>
          <dt className="inline text-muted-foreground">Address: </dt>
          <dd className="inline">
            {addr.line1}
            {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city} {addr.pincode}, {addr.state}
          </dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">GSTIN: </dt>
          <dd className="inline font-mono">{cfg.gst.gstin}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">CIN: </dt>
          <dd className="inline font-mono">{cfg.legalEntity.cin}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">PAN: </dt>
          <dd className="inline font-mono">{cfg.legalEntity.pan}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">Phone: </dt>
          <dd className="inline">{cfg.contact.phone}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">Email: </dt>
          <dd className="inline">{cfg.contact.primaryEmail}</dd>
        </div>
      </dl>
    </header>
  );
}
