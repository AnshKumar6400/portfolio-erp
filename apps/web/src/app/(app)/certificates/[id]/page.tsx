import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES, isManagerOrAbove } from '@/lib/roles';
import { formatDate } from '@/lib/utils';
import { revokeCertificate } from '@/server/actions/certificates';
import { getCertificate } from '@/server/queries/certificates';
import { ArrowLeft, Download, ExternalLink, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Certificate' };

export default async function CertificateDetailPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');
  const { id } = await params;
  const row = await getCertificate(id, orgId);
  if (!row) notFound();
  const { certificate, projectName } = row;
  const verifyUrl = `/verify/certificate/${certificate.verificationCode}`;
  const canRevoke = isManagerOrAbove(session.user.role);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Certificate record"
        title={certificate.title}
        description={`Issued to ${certificate.recipientName}`}
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/certificates">
                <ArrowLeft className="size-4" />
                All certificates
              </Link>
            </Button>
            <Button asChild>
              <a href={`/api/certificates/${certificate.id}/pdf`}>
                <Download className="size-4" />
                Download PDF
              </a>
            </Button>
          </div>
        }
      />
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 px-7 py-8 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-emerald-300">
                {certificate.certificateNumber}
              </p>
              <h2 className="mt-3 font-serif text-3xl">{certificate.recipientName}</h2>
              <p className="mt-2 max-w-xl text-slate-300">
                {certificate.description || 'A verified Rapid Circuitry certificate.'}
              </p>
            </div>
            <Badge variant={certificate.status === 'active' ? 'success' : 'destructive'}>
              {certificate.status === 'active' ? 'Active & verifiable' : 'Revoked'}
            </Badge>
          </div>
        </div>
        <div className="grid gap-5 p-7 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Issued
            </p>
            <p className="mt-1 font-medium">{formatDate(certificate.issuedAt)}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Validity
            </p>
            <p className="mt-1 font-medium">
              {certificate.validUntil ? `Until ${formatDate(certificate.validUntil)}` : 'No expiry'}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Linked project
            </p>
            <p className="mt-1 font-medium">{projectName ?? 'Not linked'}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Public verification
            </p>
            <Link
              href={verifyUrl}
              target="_blank"
              className="mt-1 inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Open verification page <ExternalLink className="size-3.5" />
            </Link>
          </div>
        </div>
      </div>
      {certificate.status === 'revoked' ? (
        <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100">
          <strong>Revoked {certificate.revokedAt ? formatDate(certificate.revokedAt) : ''}.</strong>
          {certificate.revokedReason ? ` Reason: ${certificate.revokedReason}` : ''}
        </div>
      ) : canRevoke ? (
        <details className="rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950">
          <summary className="cursor-pointer font-medium text-amber-950 dark:text-amber-100">
            <span className="inline-flex items-center gap-2">
              <ShieldAlert className="size-4" />
              Revoke this certificate
            </span>
          </summary>
          <form action={revokeCertificate} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input type="hidden" name="id" value={certificate.id} />
            <input
              name="reason"
              required
              minLength={3}
              maxLength={500}
              className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
              placeholder="Reason for revocation"
            />
            <Button variant="destructive" type="submit">
              Confirm revocation
            </Button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
