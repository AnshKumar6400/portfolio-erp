'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowRight, Loader2 } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { sendCodeAction, sendMagicLinkAction, signInWithOtpAction } from './actions';

// ── 6-box OTP input ───────────────────────────────────────────────────────────

function OtpInput({
  value,
  onChange,
  disabled,
  onComplete,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  onComplete?: (code: string) => void;
}) {
  // Single ref array — avoids calling useRef inside a loop (hooks rule)
  const inputs = React.useRef<Array<HTMLInputElement | null>>([]);
  const digits = value
    .padEnd(6, ' ')
    .slice(0, 6)
    .split('')
    .map((c) => (c === ' ' ? '' : c));

  function focus(i: number) {
    inputs.current[Math.min(Math.max(i, 0), 5)]?.focus();
  }

  function setAt(i: number, char: string) {
    const next = digits.map((d, j) => (j === i ? char : d)).join('');
    onChange(next);
    return next;
  }

  function handleChange(i: number, e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) return;
    const next = setAt(i, raw.slice(-1));
    if (i < 5) focus(i + 1);
    const clean = next.replace(/\s/g, '');
    if (clean.length === 6) onComplete?.(clean);
  }

  function handleKey(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) {
        setAt(i, '');
      } else if (i > 0) {
        setAt(i - 1, '');
        focus(i - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focus(i + 1);
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    onChange(pasted.padEnd(6, ' '));
    focus(Math.min(pasted.length, 5));
    if (pasted.length === 6) onComplete?.(pasted);
  }

  return (
    <div className="flex gap-2 justify-center" onPaste={handlePaste}>
      {['otp-0', 'otp-1', 'otp-2', 'otp-3', 'otp-4', 'otp-5'].map((slotId, i) => (
        <input
          key={slotId}
          ref={(el) => {
            inputs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          value={digits[i]}
          disabled={disabled}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKey(i, e)}
          onFocus={(e) => e.target.select()}
          className={[
            'h-14 w-12 rounded-lg text-center text-2xl font-bold outline-none transition-all',
            'bg-card text-foreground caret-primary border-2',
            digits[i]
              ? 'border-primary'
              : 'border-input focus:border-primary focus:ring-2 focus:ring-primary/20',
            disabled ? 'cursor-not-allowed opacity-40' : '',
          ].join(' ')}
        />
      ))}
    </div>
  );
}

// ── Login page ────────────────────────────────────────────────────────────────

export default function LoginPage() {
  const [email, setEmail] = React.useState('');
  const [digits, setDigits] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [signing, setSigning] = React.useState(false);
  const [codeSent, setCodeSent] = React.useState(false);
  const emailRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    emailRef.current?.focus();
  }, []);

  const code = digits.replace(/\s/g, '');
  const codeReady = code.length === 6 && email.trim().length > 0;

  // Single source of truth for sign-in — accepts an explicit code so callers
  // (paste, auto-submit) don't depend on async React state having flushed.
  async function attemptSignIn(otpCode: string) {
    if (otpCode.length !== 6 || !email.trim()) return;
    setSigning(true);
    const result = await signInWithOtpAction(email, otpCode);
    if (!result.ok) {
      setSigning(false);
      toast.error(result.error ?? 'Incorrect code');
      setDigits('');
      return;
    }
    // Hard navigation — guarantees fresh state, no stale router cache / loop.
    // The layout sends clients to their portal automatically.
    window.location.href = '/dashboard';
  }

  async function handleSendCode() {
    if (!email.trim()) {
      toast.error('Enter your email first');
      return;
    }
    setSending(true);
    const result = await sendCodeAction(email);
    setSending(false);
    if (!result.ok) {
      toast.error(result.error ?? 'Failed to send code');
      return;
    }
    setCodeSent(true);
    setDigits('');
    toast.success('Code sent! Check your inbox.');
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    await attemptSignIn(code);
  }

  async function handleMagicLink() {
    if (!email.trim()) {
      toast.error('Enter your email first');
      return;
    }
    setSending(true);
    const result = await sendMagicLinkAction(email);
    setSending(false);
    if (!result.ok) toast.error(result.error ?? 'Failed');
    else toast.success('Magic link sent — check your inbox!');
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        {/* Brand */}
        <div className="mb-6 text-center">
          <div className="text-2xl font-extrabold tracking-wide">
            <span className="text-foreground">RAPID</span>
            <span className="text-emerald-600">CIRCUITRY</span>
          </div>
          <p className="mt-1 text-xs uppercase tracking-widest text-muted-foreground">
            Accounting Platform
          </p>
        </div>

        <Card className="shadow-pop">
          <CardContent className="space-y-6 p-8">
            {/* Step 1 — email */}
            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-accent-foreground">
                  1
                </span>
                Work email
              </Label>
              <div className="flex gap-2">
                <Input
                  ref={emailRef}
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setCodeSent(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSendCode();
                    }
                  }}
                  placeholder="you@rapidcircuitry.com"
                  className="h-11 flex-1"
                />
                <Button
                  type="button"
                  onClick={handleSendCode}
                  disabled={sending || !email.trim()}
                  className="h-11 shrink-0"
                >
                  {sending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : codeSent ? (
                    'Resend'
                  ) : (
                    'Send code'
                  )}
                </Button>
              </div>
              {codeSent && <p className="text-xs font-medium text-primary">Code sent to {email}</p>}
            </div>

            {/* Step 2 — code */}
            <form onSubmit={handleSignIn} className="space-y-4">
              <Label className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-accent-foreground">
                  2
                </span>
                Enter 6-digit code
              </Label>

              <OtpInput
                value={digits}
                onChange={setDigits}
                disabled={signing}
                onComplete={attemptSignIn}
              />

              <Button type="submit" disabled={signing || !codeReady} className="h-11 w-full">
                {signing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <>
                    Sign In <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </form>

            {/* Magic link */}
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">or</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={handleMagicLink}
              disabled={sending || !email.trim()}
              className="w-full"
            >
              Email me a magic link instead
            </Button>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Rapid Circuitry · Hyderabad
        </p>
      </div>
    </div>
  );
}
