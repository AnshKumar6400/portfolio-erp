import { ContactRow } from '@/components/masters/ContactEditPanel';
import { ContactForm } from '@/components/masters/ContactForm';
import { OrganizationForm } from '@/components/masters/OrganizationForm';
import { TasksPanel } from '@/components/tasks/TasksPanel';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCard,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { listContacts } from '@/server/queries/contacts';
import { getOrganization } from '@/server/queries/organizations';
import { listTasks } from '@/server/queries/tasks';
import type { ContactInput } from '@/server/schemas/contact';
import type { OrganizationInput } from '@/server/schemas/organization';
import { ArrowLeft, Users } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Organization' };

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function OrganizationDetailPage({ params, searchParams }: PageProps) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  const tab = tabParam === 'contacts' ? 'contacts' : tabParam === 'tasks' ? 'tasks' : 'details';

  const [org, contacts, tasks] = await Promise.all([
    getOrganization(id, orgId),
    listContacts(id, orgId),
    listTasks(id, orgId),
  ]);

  if (!org) notFound();

  // Map DB row → OrganizationForm defaultValues
  const billing = org.billingAddress as {
    line1?: string;
    line2?: string;
    city?: string;
    stateCode?: string;
    pincode?: string;
    country?: string;
  } | null;

  const shipping = org.shippingAddress as {
    line1?: string;
    line2?: string;
    city?: string;
    stateCode?: string;
    pincode?: string;
    country?: string;
  } | null;

  const defaultValues: Partial<OrganizationInput> = {
    legalName: org.legalName,
    tradeName: org.tradeName ?? '',
    gstin: org.gstin ?? '',
    pan: org.pan ?? '',
    isCustomer: org.isCustomer,
    isSupplier: org.isSupplier,
    creditLimit: Number(org.creditLimit),
    paymentTermsDays: org.paymentTermsDays,
    msme: org.msme,
    udyamRegistration: org.udyamRegistration ?? '',
    defaultTdsSection: org.defaultTdsSection as OrganizationInput['defaultTdsSection'],
    supplierPaymentTermsDays: org.supplierPaymentTermsDays,
    bankAccountName: org.bankAccountName ?? '',
    bankAccountNumber: org.bankAccountNumber ?? '',
    bankIfsc: org.bankIfsc ?? '',
    notes: org.notes ?? '',
    billingAddress: {
      line1: billing?.line1 ?? '',
      line2: billing?.line2 ?? '',
      city: billing?.city ?? '',
      stateCode: billing?.stateCode ?? '',
      pincode: billing?.pincode ?? '',
      country: billing?.country ?? 'India',
    },
    shippingAddress: shipping
      ? {
          sameAsBilling: false,
          line1: shipping.line1 ?? '',
          line2: shipping.line2 ?? '',
          city: shipping.city ?? '',
          stateCode: shipping.stateCode ?? '',
          pincode: shipping.pincode ?? '',
          country: shipping.country ?? 'India',
        }
      : {
          sameAsBilling: true,
          line1: '',
          line2: '',
          city: '',
          stateCode: '',
          pincode: '',
          country: 'India',
        },
  };

  async function handleSave(values: OrganizationInput) {
    'use server';
    const { updateOrganization } = await import('@/server/actions/organizations');
    return updateOrganization(id, values);
  }

  async function handleDeactivate() {
    'use server';
    const { deactivateOrganization } = await import('@/server/actions/organizations');
    return deactivateOrganization(id);
  }

  async function handleActivate() {
    'use server';
    const { activateOrganization } = await import('@/server/actions/organizations');
    return activateOrganization(id);
  }

  async function handleCreateContact(values: ContactInput) {
    'use server';
    const { createContact } = await import('@/server/actions/contacts');
    return createContact(id, values);
  }

  const tabClass = (active: boolean) =>
    active
      ? 'px-4 py-2 text-sm font-semibold text-primary border-b-2 border-primary -mb-px'
      : 'px-4 py-2 text-sm text-muted-foreground hover:text-foreground';

  const billingSummary = [billing?.line1, billing?.line2, billing?.city, billing?.pincode]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/organizations"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to organizations
      </Link>

      {/* Page header */}
      <PageHeader
        eyebrow="Organization"
        title={org.legalName}
        description={org.tradeName || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {org.isCustomer && <Badge variant="info">Customer</Badge>}
            {org.isSupplier && <Badge variant="warning">Vendor</Badge>}
            <Badge variant={org.isActive ? 'success' : 'secondary'}>
              {org.isActive ? 'Active' : 'Inactive'}
            </Badge>
          </div>
        }
      />

      {/* Entity summary */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-x-8 gap-y-4 pt-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Legal name
            </p>
            <p className="mt-1 text-sm font-medium text-foreground">{org.legalName}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Trade name
            </p>
            <p className="mt-1 text-sm text-foreground">{org.tradeName || '—'}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              GSTIN
            </p>
            <p className="mt-1 font-mono text-sm text-foreground">{org.gstin ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">PAN</p>
            <p className="mt-1 font-mono text-sm text-foreground">{org.pan ?? '—'}</p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Billing address
            </p>
            <p className="mt-1 text-sm text-foreground">{billingSummary || '—'}</p>
          </div>
        </CardContent>
      </Card>

      {/* Tab bar */}
      <nav className="flex gap-1 border-b border-border">
        <Link href={`/organizations/${id}?tab=details`} className={tabClass(tab === 'details')}>
          Details
        </Link>
        <Link href={`/organizations/${id}?tab=contacts`} className={tabClass(tab === 'contacts')}>
          Contacts{contacts.length > 0 ? ` (${contacts.length})` : ''}
        </Link>
        <Link href={`/organizations/${id}?tab=tasks`} className={tabClass(tab === 'tasks')}>
          Tasks{tasks.length > 0 ? ` (${tasks.length})` : ''}
        </Link>
      </nav>

      {/* ── Details tab ── */}
      {tab === 'details' && (
        <Card>
          <CardContent className="pt-6">
            <OrganizationForm
              defaultValues={defaultValues}
              onSave={handleSave}
              onDeactivate={org.isActive ? handleDeactivate : undefined}
              onActivate={org.isActive ? undefined : handleActivate}
            />
          </CardContent>
        </Card>
      )}

      {/* ── Contacts tab ── */}
      {tab === 'contacts' && (
        <section aria-labelledby="contacts-heading" className="space-y-6">
          {contacts.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title="No contacts yet"
              description="Add the people you coordinate with at this organization using the form below."
            />
          ) : (
            <TableCard>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Designation</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contacts.map((contact) => {
                    async function deactivateThisContact(_fd: FormData) {
                      'use server';
                      const { deactivateContact } = await import('@/server/actions/contacts');
                      await deactivateContact(contact.id, id);
                      redirect(`/organizations/${id}?tab=contacts`);
                    }

                    async function activateThisContact(_fd: FormData) {
                      'use server';
                      const { activateContact } = await import('@/server/actions/contacts');
                      await activateContact(contact.id, id);
                      redirect(`/organizations/${id}?tab=contacts`);
                    }

                    async function updateThisContact(values: ContactInput) {
                      'use server';
                      const { updateContact } = await import('@/server/actions/contacts');
                      return updateContact(contact.id, id, values);
                    }

                    const contactDefaults: Partial<ContactInput> = {
                      name: contact.name,
                      email: contact.email ?? '',
                      phone: contact.phone ?? '',
                      designation: contact.designation ?? '',
                      isPrimary: contact.isPrimary,
                    };

                    return (
                      <ContactRow
                        key={contact.id}
                        contactId={contact.id}
                        organizationId={id}
                        isActive={contact.isActive}
                        defaultValues={contactDefaults}
                        onSave={updateThisContact}
                        deactivateAction={deactivateThisContact}
                        activateAction={activateThisContact}
                        rowContent={
                          <>
                            <td className="px-4 py-3 align-middle">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-foreground">{contact.name}</span>
                                {contact.isPrimary && <Badge variant="success">Primary</Badge>}
                                {!contact.isActive && <Badge variant="secondary">Inactive</Badge>}
                              </div>
                            </td>
                            <td className="px-4 py-3 align-middle text-muted-foreground">
                              {contact.email ?? '—'}
                            </td>
                            <td className="px-4 py-3 align-middle text-muted-foreground">
                              {contact.phone ?? '—'}
                            </td>
                            <td className="px-4 py-3 align-middle text-muted-foreground">
                              {contact.designation ?? '—'}
                            </td>
                          </>
                        }
                      />
                    );
                  })}
                </TableBody>
              </Table>
            </TableCard>
          )}

          {/* Add contact form */}
          <Card>
            <CardHeader>
              <CardTitle>Add a contact</CardTitle>
            </CardHeader>
            <CardContent>
              <ContactForm organizationId={id} onSave={handleCreateContact} />
            </CardContent>
          </Card>
        </section>
      )}

      {/* ── Tasks tab ── */}
      {tab === 'tasks' && (
        <TasksPanel organizationId={id} tasks={tasks} isCeo={session.user.role === 'ceo'} />
      )}
    </div>
  );
}
