'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  getVapidPublicKey,
  removePushSubscription,
  savePushSubscription,
} from '@/server/actions/push-subscriptions';
import { Bell } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';

function base64UrlToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const base64Standard = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64Standard);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

type PermissionState = 'default' | 'granted' | 'denied';

export function NotificationsForm() {
  // `mounted` gates all browser-capability UI. The server has no `window`, so it
  // must render the same neutral state the client renders on its first paint —
  // otherwise `isSupported`/`permission` (which depend on `window`/`navigator`)
  // diverge between server and client and React throws a hydration mismatch.
  const [mounted, setMounted] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState<PermissionState>('default');
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setMounted(true);

    const supported = 'Notification' in window && 'serviceWorker' in navigator;
    setIsSupported(supported);
    if (!supported) return;

    setPermission(Notification.permission as PermissionState);

    if (Notification.permission === 'granted') {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setSubscription(sub))
        .catch(() => setSubscription(null));
    }
  }, []);

  function handleEnable() {
    startTransition(async () => {
      if (!('Notification' in window)) {
        toast.error('Push notifications are not supported in this browser.');
        return;
      }

      const perm = await Notification.requestPermission();
      setPermission(perm as PermissionState);

      if (perm !== 'granted') {
        toast.error('Permission denied. Enable notifications in your browser settings.');
        return;
      }

      if (!('serviceWorker' in navigator)) {
        toast.error('Service workers are not supported in this browser.');
        return;
      }

      try {
        const vapidPublicKey = await getVapidPublicKey();
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToUint8Array(vapidPublicKey),
        });

        setSubscription(sub);

        const subJson = sub.toJSON() as {
          endpoint: string;
          keys?: { p256dh?: string; auth?: string };
        };

        const result = await savePushSubscription(
          {
            endpoint: subJson.endpoint,
            keys: {
              p256dh: subJson.keys?.p256dh ?? '',
              auth: subJson.keys?.auth ?? '',
            },
          },
          navigator.userAgent,
        );

        if (!result.ok) {
          toast.error(result.error ?? 'Failed to save subscription.');
        } else {
          toast.success('Push notifications enabled for this device.');
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to subscribe.');
      }
    });
  }

  function handleDisable() {
    startTransition(async () => {
      if (!subscription) return;

      try {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        setSubscription(null);
        setPermission('default');

        await removePushSubscription(endpoint);
        toast.success('Push notifications disabled for this device.');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to unsubscribe.');
      }
    });
  }

  const isEnabled = permission === 'granted' && subscription !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="size-4 text-primary" aria-hidden="true" />
          Push notifications
        </CardTitle>
        <CardDescription>
          Receive real-time alerts for PO approvals, payments, and other important events on this
          device.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Toggle-style status row */}
        <div className="flex flex-col gap-4 rounded-xl border border-border/60 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-block size-2.5 rounded-full ${isEnabled ? 'bg-primary' : 'bg-muted-foreground/50'}`}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium text-foreground">
                {isEnabled ? 'Push notifications enabled' : 'Not enabled'}
              </p>
              <p className="text-xs text-muted-foreground">
                {isEnabled
                  ? 'This device will receive alerts.'
                  : 'Enable to start receiving alerts on this device.'}
              </p>
            </div>
          </div>

          {isSupported && permission !== 'denied' && (
            <div className="flex shrink-0 gap-3">
              {!isEnabled && (
                <Button
                  onClick={handleEnable}
                  disabled={isPending}
                  className="min-h-[44px]"
                  aria-disabled={isPending}
                >
                  {isPending ? 'Enabling…' : 'Enable'}
                </Button>
              )}

              {isEnabled && (
                <Button
                  variant="outline"
                  onClick={handleDisable}
                  disabled={isPending}
                  className="min-h-[44px]"
                  aria-disabled={isPending}
                >
                  {isPending ? 'Disabling…' : 'Disable'}
                </Button>
              )}
            </div>
          )}
        </div>

        {mounted && !isSupported && (
          <p className="text-sm text-destructive">
            Push notifications are not supported in this browser.
          </p>
        )}

        {isSupported && permission === 'denied' && (
          <p className="text-sm text-destructive">
            Notifications are blocked. Please enable them in your browser or OS settings, then
            reload this page.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
