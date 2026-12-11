import { NextResponse } from 'next/server';
import { withApiHandler } from '@/lib/apiHandler';

export const GET = withApiHandler(
  async () => {
    return NextResponse.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  },
  { noStore: true }
);
