import { Badge } from '@/components/ui/badge';
import { getPublicCertificate } from '@/server/queries/certificates';
import { Award, BadgeCheck, CircleX, ShieldCheck } from 'lucide-react';
import { notFound } from 'next/navigation';

function date(value: Date) {
  return value.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
}

export const metadata = { title: 'Certificate verification' };

export default async function VerifyCertificatePage({
  params,
}: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) notFound();
  const row = await getPublicCertificate(code);
  if (!row) notFound();
  const c = row.certificate;
  const expired = Boolean(c.validUntil && c.validUntil.getTime() < Date.now());
  const valid = c.status === 'active' && !expired;
  const issuer = row.issuer || row.legalName;
  return (
    <main className="min-h-screen bg-slate-950 px-4 py-12 text-white sm:py-20">
      <div className="mx-auto max-w-xl overflow-hidden rounded-3xl border border-white/15 bg-white text-slate-950 shadow-2xl">
        <div
          className={`p-8 text-white ${valid ? 'bg-gradient-to-br from-emerald-700 to-slate-950' : 'bg-gradient-to-br from-red-800 to-slate-950'}`}
        >
          <div className="flex items-start justify-between">
            <Award className="size-8 text-amber-300" />
            <Badge variant={valid ? 'success' : 'destructive'}>
              {valid ? 'Verified' : c.status === 'revoked' ? 'Revoked' : 'Expired'}
            </Badge>
          </div>
          <h1 className="mt-8 text-3xl font-semibold">
            {valid ? 'Certificate verified' : 'Certificate is not valid'}
          </h1>
          <p className="mt-2 text-white/75">Verification record provided by {issuer}.</p>
        </div>
        <div className="space-y-6 p-8">
          <div className="flex items-center gap-3">
            {valid ? (
              <BadgeCheck className="size-7 text-emerald-600" />
            ) : (
              <CircleX className="size-7 text-red-600" />
            )}
            <div>
              <p className="font-semibold">{c.title}</p>
              <p className="text-sm text-slate-600">Issued to {c.recipientName}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-y-5 text-sm">
            <div>
              <dt className="text-slate-500">Certificate number</dt>
              <dd className="mt-1 font-mono text-xs font-medium">{c.certificateNumber}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Issued on</dt>
              <dd className="mt-1 font-medium">{date(c.issuedAt)}</dd>
            </div>
            {c.validUntil && (
              <div>
                <dt className="text-slate-500">Valid until</dt>
                <dd className="mt-1 font-medium">{date(c.validUntil)}</dd>
              </div>
            )}
            <div>
              <dt className="text-slate-500">Issuer</dt>
              <dd className="mt-1 font-medium">{issuer}</dd>
            </div>
          </dl>
          {c.status === 'revoked' && c.revokedReason && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              Revocation reason: {c.revokedReason}
            </p>
          )}
          <div className="flex items-center gap-2 border-t pt-5 text-xs text-slate-500">
            <ShieldCheck className="size-4 text-emerald-600" />
            This page confirms the current status of the original issuance record.
          </div>
        </div>
      </div>
    </main>
  );
}
