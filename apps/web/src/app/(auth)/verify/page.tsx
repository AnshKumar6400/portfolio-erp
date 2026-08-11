import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signIn } from '@/lib/auth';
import { issueOtp } from '@/server/actions/auth-otp';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { redirect } from 'next/navigation';

interface VerifyPageProps {
  searchParams: Promise<{ mode?: string; email?: string; sent?: string; error?: string }>;
}

export default async function VerifyPage({ searchParams }: VerifyPageProps) {
  const { mode, email, sent, error } = await searchParams;
  const otpMode = mode === 'otp';

  async function requestOtp(formData: FormData) {
    'use server';
    const e = formData.get('email');
    if (typeof e !== 'string' || !e) return;
    const result = await issueOtp(e);
    if (!result.ok) {
      const reason = result.reason === 'not_registered' ? 'not_registered' : 'send_failed';
      redirect(`/verify?mode=otp&email=${encodeURIComponent(e)}&error=${reason}`);
    }
    redirect(`/verify?mode=otp&email=${encodeURIComponent(e)}&sent=1`);
  }

  async function verifyOtp(formData: FormData) {
    'use server';
    const e = formData.get('email');
    const code = formData.get('code');
    if (typeof e !== 'string' || typeof code !== 'string') return;
    try {
      await signIn('otp', { email: e, code, redirectTo: '/dashboard' });
    } catch (err) {
      if (isRedirectError(err)) throw err;
      redirect(`/verify?mode=otp&email=${encodeURIComponent(e)}&error=invalid_code`);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="text-2xl font-extrabold tracking-wide">
            <span className="text-foreground">RAPID</span>
            <span className="text-emerald-600">CIRCUITRY</span>
          </div>
          <p className="mt-1 text-xs uppercase tracking-widest text-muted-foreground">
            Accounting Platform
          </p>
        </div>

        {!otpMode ? (
          <Card className="shadow-pop">
            <CardHeader className="items-center text-center">
              <span className="mb-2 flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <MailCheck className="size-6" />
              </span>
              <CardTitle>Check your inbox</CardTitle>
              <CardDescription>
                We sent a sign-in link. Open it on this device to continue.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-center text-xs text-muted-foreground">
              The link expires in 15 minutes. Didn&apos;t get it? Check spam, or use a one-time
              code.
            </CardContent>
          </Card>
        ) : (
          <Card className="shadow-pop">
            <CardHeader className="text-center">
              <CardTitle>One-time code</CardTitle>
              <CardDescription>
                Enter your email to receive a 6-digit code. The code expires in 10 minutes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {sent === '1' && email && (
                <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-accent px-4 py-2.5 text-sm text-accent-foreground">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>
                    Code sent to <strong>{email}</strong>. Check your inbox.
                  </span>
                </div>
              )}
              {error === 'invalid_code' && (
                <div
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
                  role="alert"
                >
                  Invalid or expired code. Request a new one below.
                </div>
              )}
              {error === 'not_registered' && (
                <div
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
                  role="alert"
                >
                  User is not registered. Please contact your administrator.
                </div>
              )}
              {error === 'send_failed' && (
                <div
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
                  role="alert"
                >
                  Failed to send code. Please try again later.
                </div>
              )}
              <form action={requestOtp} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" name="email" type="email" defaultValue={email ?? ''} required />
                </div>
                <Button type="submit" variant="outline" className="w-full">
                  Send code
                </Button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs text-muted-foreground">then</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <form action={verifyOtp} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="code">Code</Label>
                  <Input
                    id="code"
                    name="code"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    className="text-center text-lg tracking-[0.5em]"
                  />
                </div>
                <input type="hidden" name="email" value={email ?? ''} />
                <Button type="submit" className="w-full">
                  Verify and sign in
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
