import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { appProject } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { MANAGER_ROLES } from '@/lib/roles';
import { issueCertificate } from '@/server/actions/certificates';
import { asc, eq } from 'drizzle-orm';
import { ArrowLeft, Award, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Issue certificate' };

export default async function NewCertificatePage() {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/certificates'));
  const orgId = session.user.orgId;
  // The certificate itself does not depend on project data. Keep issuance
  // available if the optional project lookup is temporarily unavailable
  // (for example, during a database migration or a transient connection error).
  const projects = orgId
    ? await db
        .select({ id: appProject.id, code: appProject.code, name: appProject.name })
        .from(appProject)
        .where(eq(appProject.orgId, orgId))
        .orderBy(asc(appProject.name))
        .catch(() => [])
    : [];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Certificate studio"
        title="Issue a certificate"
        description="Each issue receives a unique QR verification code and a permanent issuance record."
        actions={
          <Button asChild variant="ghost">
            <Link href="/certificates">
              <ArrowLeft className="size-4" />
              Back
            </Link>
          </Button>
        }
      />
      <form
        action={issueCertificate}
        className="space-y-6 rounded-2xl border bg-card p-6 shadow-sm sm:p-8"
      >
        <div className="flex gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <p>
            <strong className="text-foreground">Publicly verifiable by design.</strong> The
            recipient’s email is never shown on the public verification page; only the certificate
            status and essential issuance details are exposed.
          </p>
        </div>
        <fieldset className="space-y-4">
          <legend className="mb-3 font-semibold">Recipient</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="recipientName" className="text-sm font-medium">
                Full name
              </label>
              <Input
                id="recipientName"
                name="recipientName"
                required
                minLength={2}
                placeholder="Recipient name"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="recipientEmail" className="text-sm font-medium">
                Email <span className="font-normal text-muted-foreground">(private)</span>
              </label>
              <Input
                id="recipientEmail"
                name="recipientEmail"
                type="email"
                placeholder="name@example.com"
              />
            </div>
          </div>
        </fieldset>
        <fieldset className="space-y-4">
          <legend className="mb-3 font-semibold">Recognition</legend>
          <div className="space-y-1.5">
            <label htmlFor="title" className="text-sm font-medium">
              Certificate title
            </label>
            <Input
              id="title"
              name="title"
              required
              minLength={3}
              placeholder="Outstanding Project Partnership"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="description" className="text-sm font-medium">
              Citation <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <textarea
              id="description"
              name="description"
              maxLength={3000}
              rows={4}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Describe the achievement, delivery, or contribution being recognized."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="validUntil" className="text-sm font-medium">
                Valid until <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id="validUntil" name="validUntil" type="date" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="projectId" className="text-sm font-medium">
                Linked project <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <select
                id="projectId"
                name="projectId"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">No project linked</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.code} — {project.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </fieldset>
        <div className="flex flex-col-reverse gap-3 border-t pt-6 sm:flex-row sm:justify-end">
          <Button asChild variant="outline">
            <Link href="/certificates">Cancel</Link>
          </Button>
          <Button type="submit">
            <Award className="size-4" />
            Issue & view certificate
          </Button>
        </div>
      </form>
    </div>
  );
}
