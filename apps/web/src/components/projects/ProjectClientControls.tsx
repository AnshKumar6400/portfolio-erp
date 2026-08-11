'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { postProjectUpdate, updateProject } from '@/server/actions/projects';
import { useRouter } from 'next/navigation';
import { type FormEvent, useOptimistic, useState, useTransition } from 'react';
import { toast } from 'sonner';

function CopyLinkRow({ shareUrl }: { shareUrl: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={shareUrl}
        onFocus={(e) => e.currentTarget.select()}
        className="min-w-0 flex-1 rounded-md border bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard blocked — user can still select the text manually */
          }
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

export function ProjectClientControls({
  projectId,
  clientVisible,
  hasOrganization,
  organizationName,
  recipientName,
  recipientEmail,
  shareUrl,
}: {
  projectId: string;
  clientVisible: boolean;
  hasOrganization: boolean;
  organizationName?: string | null;
  recipientName?: string | null;
  recipientEmail?: string | null;
  shareUrl?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Optimistic visibility: the toggle flips instantly and reconciles to the
  // server value on refresh; on failure it reverts to the committed prop.
  const [optimisticVisible, setOptimisticVisible] = useOptimistic(clientVisible);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  function setPublished(next: boolean, isUndo = false) {
    setError(null);
    startTransition(async () => {
      setOptimisticVisible(next);
      try {
        await updateProject({ id: projectId, clientVisible: next });
        router.refresh();
        if (!isUndo) {
          toast.success(next ? 'Published to client' : 'Unpublished', {
            description: next
              ? 'The client can now follow live progress.'
              : 'Hidden from the client portal.',
            action: { label: 'Undo', onClick: () => setPublished(!next, true) },
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update visibility';
        setError(msg);
        toast.error(msg);
      }
    });
  }

  function togglePublish() {
    setPublished(!clientVisible);
  }

  function onPost(e: FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await postProjectUpdate({ projectId, title, body: body || undefined, clientVisible: true });
        setTitle('');
        setBody('');
        router.refresh();
        toast.success('Update posted', {
          description: 'The client will see it on their timeline.',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to post update';
        setError(msg);
        toast.error(msg);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-card">
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 size-2.5 shrink-0 rounded-full ${optimisticVisible ? 'bg-primary' : 'bg-muted-foreground/40'}`}
          />
          <div>
            <p className="text-sm font-medium">Client portal</p>
            <p className="text-xs text-muted-foreground">
              {optimisticVisible
                ? 'This project is visible to the client.'
                : 'Hidden — publish to let the client follow progress.'}
            </p>
          </div>
        </div>
        <Button
          variant={optimisticVisible ? 'outline' : 'default'}
          size="sm"
          disabled={pending || !hasOrganization}
          onClick={togglePublish}
        >
          {optimisticVisible ? 'Unpublish' : 'Publish to client'}
        </Button>
      </div>
      {!hasOrganization && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Link a client organization (edit the project) before publishing.
        </p>
      )}

      {/* Who client notifications go to */}
      {hasOrganization && (
        <div className="space-y-2 rounded-xl border border-border/70 bg-card px-4 py-3 text-sm shadow-card">
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Client</span>
            <span className="font-medium">{organizationName ?? '—'}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Emails go to</span>
            {recipientEmail ? (
              <span className="text-right">
                <span className="font-medium">{recipientName ?? 'Primary contact'}</span>
                <br />
                <span className="text-xs text-muted-foreground">{recipientEmail}</span>
              </span>
            ) : (
              <span className="text-right text-xs text-amber-600 dark:text-amber-400">
                No primary contact email —<br />
                emails won’t be sent. Add one in the client’s Contacts.
              </span>
            )}
          </div>
        </div>
      )}

      {/* Public no-login link + when emails fire */}
      <div className="space-y-2 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          <strong className="text-foreground">Publishing</strong> makes this project visible in the
          client portal and emails the contact above a branded link to the live progress page below
          (no login needed) — sent <strong>once, on publish</strong>. After that, the same contact
          is emailed <strong className="text-foreground">automatically</strong> whenever you mark a
          client-visible milestone <strong>Completed</strong>.
        </p>
        {optimisticVisible && shareUrl ? (
          <>
            <p className="text-xs font-medium">Shareable progress link (no login):</p>
            <CopyLinkRow shareUrl={shareUrl} />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            Publish the project to generate a shareable progress link.
          </p>
        )}
      </div>

      <form
        onSubmit={onPost}
        className="space-y-3 rounded-xl border border-dashed border-border bg-muted/30 p-4"
      >
        <p className="text-sm font-medium">Post an update to the client timeline</p>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Update title (e.g. First prototype assembled)"
          required
        />
        <textarea
          className="min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Details (optional)"
        />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <Button type="submit" size="sm" disabled={pending || title.trim().length < 2}>
          Post update
        </Button>
      </form>
    </div>
  );
}
