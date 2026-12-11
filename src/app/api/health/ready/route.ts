import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { withApiHandler } from '@/lib/apiHandler';
import { checkReadiness } from '@/lib/health';
import { isRedisConfigured, redis } from '@/lib/redis';

async function probeSupabase(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return false;
  }

  const client = createSupabaseClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { error } = await client.from('word_pool').select('word', { head: true }).limit(1);
  return !error;
}

async function probeRedis(): Promise<boolean> {
  const result = await redis.ping();
  return result === 'PONG';
}

export const GET = withApiHandler(
  async () => {
    const readiness = await checkReadiness(
      {
        supabase: probeSupabase,
        redis: isRedisConfigured() ? probeRedis : null,
      },
      2000
    );

    return NextResponse.json(
      {
        status: readiness.status,
        checks: readiness.checks,
        timestamp: new Date().toISOString(),
      },
      { status: readiness.httpStatus }
    );
  },
  { noStore: true }
);
