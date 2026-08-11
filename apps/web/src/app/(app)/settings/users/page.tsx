import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  PageHeader,
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import { users } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import type { AppRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { and, eq } from 'drizzle-orm';
import { UserCog, UserPlus, Users } from 'lucide-react';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Users & roles' };
export const dynamic = 'force-dynamic';

// Every assignable role. devadmin is full-access like ceo but kept separate so
// developer logins are distinguishable from the real CEO in the audit trail.
const APP_ROLES: ReadonlyArray<AppRole> = [
  'ceo',
  'devadmin',
  'manager',
  'engineer',
  'vendor',
  'client',
];

const ROLE_LABEL: Record<string, string> = {
  ceo: 'CEO — full access',
  accountant: 'Accountant — finance & compliance',
  engineer: 'Engineer — full ERP access',
  sales: 'Sales — quotations, invoices, customers only',
  vendor: 'Vendor — vendor portal',
  client: 'Client — customer portal (My Orders)',
};

// ── Server actions ──────────────────────────────────────────────────────────

async function addUser(formData: FormData) {
  'use server';
  const session = await requireRole(ADMIN_ROLES).catch(() => null);
  if (!session) return; // abort — not authorised
  const email = (formData.get('email') as string)?.trim().toLowerCase();
  const name = (formData.get('name') as string)?.trim();
  const role = formData.get('role') as AppRole;
  if (!email || !role || !APP_ROLES.includes(role)) return;

  // New users join the same org as the CEO creating them — so ERP pages,
  // which require session.user.orgId, work for them immediately.
  const orgId = (session.user as { orgId?: string }).orgId ?? null;
  if (!orgId) return;

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) {
    // Email is globally unique. Do not let an administrator in one tenant
    // take over a user that belongs to another tenant.
    if (existing.orgId !== orgId) return;
    await db
      .update(users)
      .set({ role, orgId, ...(name ? { name } : {}) })
      .where(eq(users.email, email));
  } else {
    await db.insert(users).values({
      email,
      name: name || null,
      role,
      orgId,
      isActive: true,
    });
  }
  revalidatePath('/settings/users');
}

async function updateUserRole(formData: FormData) {
  'use server';
  const session = await requireRole(ADMIN_ROLES).catch(() => null);
  if (!session) return;
  const userId = formData.get('userId') as string;
  const role = formData.get('role') as AppRole;
  const orgId = session.user.orgId;
  if (!userId || !role || !APP_ROLES.includes(role) || !orgId || userId === session.user.id) return;
  await db
    .update(users)
    .set({ role })
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)));
  revalidatePath('/settings/users');
}

async function toggleUserActive(formData: FormData) {
  'use server';
  const session = await requireRole(ADMIN_ROLES).catch(() => null);
  if (!session) return;
  const userId = formData.get('userId') as string;
  const currentActive = formData.get('isActive') === 'true';
  const orgId = session.user.orgId;
  // Retaining one active CEO prevents accidental tenant lockout.
  if (!userId || !orgId || userId === session.user.id) return;
  await db
    .update(users)
    .set({ isActive: !currentActive })
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)));
  revalidatePath('/settings/users');
}

// ── Page ────────────────────────────────────────────────────────────────────

export default async function UsersSettingsPage() {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const allUsers = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.orgId, session.user.orgId ?? '00000000-0000-0000-0000-000000000000'))
    .orderBy(users.createdAt);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Users & roles"
        description="Add team members and assign roles. New users can sign in via OTP once added."
      />

      {/* ── Add new user ─────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="size-4 text-primary" aria-hidden="true" />
            Add / invite user
          </CardTitle>
          <CardDescription>
            If the email already exists, their role is updated instead. They log in via OTP or magic
            link — no password needed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={addUser} className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-name">Full name</Label>
              <Input
                id="add-name"
                name="name"
                type="text"
                placeholder="Ravi Kumar"
                className="w-44"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-email">
                Email address <span className="text-destructive">*</span>
              </Label>
              <Input
                id="add-email"
                name="email"
                type="email"
                required
                placeholder="ravi@rapidcircuitry.com"
                className="w-56"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-role">
                Role <span className="text-destructive">*</span>
              </Label>
              <select
                id="add-role"
                name="role"
                required
                className="h-9 rounded-md border border-input bg-card px-2 text-sm shadow-sm outline-none transition-[color,box-shadow,border-color] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {APP_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]?.split(' — ')[0]}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit">
              <UserPlus className="size-4" />
              Add user
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ── Role reference ────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCog className="size-4 text-primary" aria-hidden="true" />
            Role permissions
          </CardTitle>
          <CardDescription>What each role can access across the ERP.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border/60 rounded-xl border border-border/60">
            {APP_ROLES.map((r) => (
              <li key={r} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Badge variant="outline" className="w-24 shrink-0 justify-center font-mono">
                  {r.toUpperCase()}
                </Badge>
                <span className="text-muted-foreground">{ROLE_LABEL[r]}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* ── Users table ───────────────────────────────────────────────────── */}
      {allUsers.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No users yet"
          description="Add your first team member above — they can sign in via OTP once invited."
        />
      ) : (
        <TableCard>
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">
              {allUsers.length} user{allUsers.length !== 1 ? 's' : ''}
            </h2>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allUsers.map((user) => {
                const isSelf = user.id === session?.user?.id;
                const roleInList = APP_ROLES.includes(user.role as AppRole);

                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      <span className="font-medium text-foreground">{user.name ?? '—'}</span>
                      {isSelf && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{user.email}</TableCell>
                    <TableCell>
                      <form action={updateUserRole} className="flex items-center gap-2">
                        <input type="hidden" name="userId" value={user.id} />
                        <select
                          key={user.role}
                          name="role"
                          aria-label="User role"
                          defaultValue={roleInList ? user.role : 'engineer'}
                          className="h-8 rounded-md border border-input bg-card px-2 text-xs shadow-sm outline-none transition-[color,box-shadow,border-color] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                        >
                          {APP_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r.charAt(0).toUpperCase() + r.slice(1)}
                            </option>
                          ))}
                        </select>
                        <Button type="submit" size="sm">
                          Save
                        </Button>
                      </form>
                    </TableCell>
                    <TableCell>
                      <form action={toggleUserActive}>
                        <input type="hidden" name="userId" value={user.id} />
                        <input type="hidden" name="isActive" value={String(user.isActive)} />
                        <button
                          type="submit"
                          className="rounded-md outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring/60"
                          aria-label={user.isActive ? 'Deactivate user' : 'Activate user'}
                        >
                          <Badge variant={user.isActive ? 'success' : 'destructive'}>
                            {user.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </button>
                      </form>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                      {user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-IN') : '—'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableCard>
      )}
    </div>
  );
}
