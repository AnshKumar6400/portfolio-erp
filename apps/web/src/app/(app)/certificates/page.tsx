import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { formatDate } from '@/lib/utils';
import { listCertificates } from '@/server/queries/certificates';
import { Award, ExternalLink, Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Certificates' };

export default async function CertificatesPage() {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');
  const rows = await listCertificates(orgId).catch(() => []);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Trust & recognition"
        title="Certificates"
        description="Issue beautiful, QR-verifiable certificates with a permanent revocation record."
        actions={
          <Button asChild>
            <Link href="/certificates/new">
              <Plus className="size-4" />
              Issue certificate
            </Link>
          </Button>
        }
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={<Award />}
          title="No certificates issued"
          description="Create your first verifiable certificate for a client, partner, or team member."
          action={
            <Button asChild>
              <Link href="/certificates/new">
                <Plus className="size-4" />
                Issue certificate
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Certificate</th>
                  <th className="px-5 py-3">Recipient</th>
                  <th className="px-5 py-3">Project</th>
                  <th className="px-5 py-3">Issued</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ certificate, projectName }) => (
                  <tr key={certificate.id} className="border-b last:border-0 hover:bg-muted/25">
                    <td className="px-5 py-4">
                      <Link
                        href={`/certificates/${certificate.id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {certificate.title}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {certificate.certificateNumber}
                      </p>
                    </td>
                    <td className="px-5 py-4 font-medium">{certificate.recipientName}</td>
                    <td className="px-5 py-4 text-muted-foreground">{projectName ?? '—'}</td>
                    <td className="px-5 py-4 text-muted-foreground">
                      {formatDate(certificate.issuedAt)}
                    </td>
                    <td className="px-5 py-4">
                      <Badge variant={certificate.status === 'active' ? 'success' : 'destructive'}>
                        {certificate.status === 'active' ? 'Active' : 'Revoked'}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/certificates/${certificate.id}`}
                        className="inline-flex text-muted-foreground hover:text-foreground"
                        aria-label="Open certificate"
                      >
                        <ExternalLink className="size-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
