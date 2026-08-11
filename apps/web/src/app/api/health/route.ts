import { NextResponse } from 'next/server';

/** Liveness probe — Vercel uptime monitor + deploy gate. */
export async function GET() {
  return NextResponse.json({
    status: 'ok',
    name: '@rapidcircuitry/web',
    timestamp: new Date().toISOString(),
  });
}

export const dynamic = 'force-dynamic';
