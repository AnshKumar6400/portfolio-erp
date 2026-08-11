import { request } from '@playwright/test';

export default async function globalSetup(): Promise<void> {
  const ctx = await request.newContext({ baseURL: 'http://localhost:3099' });

  let ready = false;
  for (let i = 0; i < 15; i++) {
    try {
      const resp = await ctx.get('/api/health');
      if (resp.status() < 500) {
        ready = true;
        break;
      }
    } catch {
      // server not yet reachable — retry
    }
    await new Promise<void>((r) => setTimeout(r, 2_000));
  }

  await ctx.dispose();

  if (!ready) {
    throw new Error('Test server not ready after 30s on port 3099');
  }
}
