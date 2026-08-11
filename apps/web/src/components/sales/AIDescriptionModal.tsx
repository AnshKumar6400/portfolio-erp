'use client';

import { Sparkles, X } from 'lucide-react';
import * as React from 'react';

interface Props {
  description: string;
  onAccept: (enhanced: string) => void;
  disabled?: boolean;
}

export function AIDescriptionButton({ description, onAccept, disabled }: Props) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  // Editable copy of the input — user can tweak before enhancing
  const [draft, setDraft] = React.useState('');
  // Editable AI result — user can refine before using
  const [enhanced, setEnhanced] = React.useState('');
  const [error, setError] = React.useState('');
  const [setup, setSetup] = React.useState<string[]>([]);

  function handleOpen() {
    if (disabled) return;
    setOpen(true);
    setDraft(description); // seed with current field value
    setEnhanced('');
    setError('');
    setSetup([]);
  }

  async function handleEnhance() {
    if (!draft?.trim()) return;
    setLoading(true);
    setEnhanced('');
    setError('');
    setSetup([]);

    try {
      const res = await fetch('/api/ai/enhance-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: draft }),
      });
      const data = (await res.json()) as { enhanced?: string; error?: string; setup?: string[] };

      if (res.status === 503 && data.setup) {
        setSetup(data.setup);
        setError(data.error ?? 'AI not configured');
        return;
      }
      if (res.status === 503) {
        setError('Model is loading… retrying in 12 s');
        await new Promise((r) => setTimeout(r, 12000));
        setError('');
        await handleEnhance();
        return;
      }
      if (!res.ok || !data.enhanced) {
        setError(data.error ?? 'Enhancement failed — try again');
        return;
      }
      setEnhanced(data.enhanced);
    } catch {
      setError('Network error — please try again');
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={handleOpen}
        disabled={disabled}
        title="Enhance description with AI"
        className="shrink-0 rounded p-1 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:pointer-events-none"
        tabIndex={-1}
      >
        <Sparkles className="size-3.5" />
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
    >
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span className="font-semibold text-sm">AI Description Enhancer</span>
            <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
              Free · HuggingFace
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          {/* Editable input */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5">
              Your description{' '}
              <span className="text-muted-foreground/60">(edit before enhancing)</span>
            </p>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              placeholder="e.g. pcb design, assembly, testing…"
              className="w-full text-sm bg-muted/40 rounded-lg px-3 py-2.5 resize-none border border-transparent focus:border-border focus:outline-none focus:bg-muted/60 transition-colors"
            />
          </div>

          {/* Enhance button */}
          {!enhanced && (
            <button
              type="button"
              onClick={handleEnhance}
              disabled={loading || !draft?.trim()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground rounded-lg text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {loading ? (
                <>
                  <span className="inline-block animate-spin">⟳</span> Enhancing…
                </>
              ) : (
                <>
                  <Sparkles className="size-4" /> Enhance with AI
                </>
              )}
            </button>
          )}

          {/* Setup instructions */}
          {setup.length > 0 && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 px-4 py-3 space-y-1">
              <p className="text-xs font-semibold text-amber-400">One-time setup needed:</p>
              {setup.map((step) => (
                <p key={step} className="text-xs text-amber-300/80 font-mono">
                  {step}
                </p>
              ))}
            </div>
          )}

          {/* Error */}
          {error && !setup.length && (
            <p className="text-xs text-destructive bg-destructive/10 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {/* Editable AI result */}
          {enhanced && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1.5">
                Enhanced version{' '}
                <span className="text-muted-foreground/60">(edit before using)</span>
              </p>
              <textarea
                value={enhanced}
                onChange={(e) => setEnhanced(e.target.value)}
                rows={3}
                className="w-full text-sm bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2.5 resize-none focus:border-emerald-500/50 focus:outline-none transition-colors"
              />
              <div className="flex gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    onAccept(enhanced);
                    setOpen(false);
                  }}
                  className="flex-1 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-sm font-semibold transition-colors"
                >
                  Use this
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEnhanced('');
                    handleEnhance();
                  }}
                  disabled={loading}
                  className="px-3 py-2 border border-border rounded-lg text-xs hover:bg-muted disabled:opacity-50"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-3 py-2 border border-border rounded-lg text-xs hover:bg-muted"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
