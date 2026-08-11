'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';

const KIND_OPTIONS = [
  { value: '', label: 'Auto-detect' },
  { value: 'gerber', label: 'PCB / Gerber' },
  { value: 'step', label: '3D model (STEP)' },
  { value: 'glb', label: '3D model (GLB)' },
  { value: 'kicad', label: 'KiCad file' },
  { value: 'pdf', label: 'PDF / schematic' },
  { value: 'image', label: 'Image' },
  { value: 'document', label: 'Other document' },
] as const;

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function DeliverableUploader({
  projectId,
  milestones,
}: {
  projectId: string;
  milestones: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('');
  const [milestoneId, setMilestoneId] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set('file', file);
      fd.set('projectId', projectId);
      if (title) fd.set('title', title);
      if (kind) fd.set('kind', kind);
      if (milestoneId) fd.set('milestoneId', milestoneId);
      const res = await fetch('/api/deliverables/upload', { method: 'POST', body: fd });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? 'Upload failed');
      setTitle('');
      setKind('');
      setMilestoneId('');
      if (fileRef.current) fileRef.current.value = '';
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-xl border border-dashed border-border bg-muted/30 p-4"
    >
      <div className="flex items-center gap-2">
        <Upload className="size-4 text-muted-foreground" />
        <p className="text-sm font-medium">Upload deliverable</p>
      </div>
      <input
        ref={fileRef}
        type="file"
        className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-accent-foreground hover:file:bg-accent/80"
      />
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title (optional)"
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <select className={SELECT_CLASS} value={kind} onChange={(e) => setKind(e.target.value)}>
          {KIND_OPTIONS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        <select
          className={SELECT_CLASS}
          value={milestoneId}
          onChange={(e) => setMilestoneId(e.target.value)}
        >
          <option value="">No milestone</option>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Stored privately. Publish a deliverable to make it visible to the client. Max 50 MB.
      </p>
      <Button type="submit" size="sm" disabled={busy}>
        {busy ? 'Uploading…' : 'Upload'}
      </Button>
    </form>
  );
}
