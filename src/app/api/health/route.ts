import { NextResponse } from 'next/server';
import {
  isGeminiConfigured,
  isSupabaseConfigured,
  isWebPushConfigured,
} from '@/lib/env';
import { getRepository } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabaseEnabled = isSupabaseConfigured();
  let dbConnected = false;
  let departmentCount = 0;

  try {
    const repo = getRepository();
    const depts = await repo.listDepartments();
    dbConnected = true;
    departmentCount = depts.length;
  } catch (err) {
    console.error('[health]', err);
    dbConnected = false;
  }

  return NextResponse.json(
    {
      status: dbConnected ? 'ok' : 'degraded',
      storage_mode: supabaseEnabled ? 'supabase' : 'local_demo',
      capabilities: {
        supabase: supabaseEnabled,
        gemini_ocr: isGeminiConfigured(),
        web_push: isWebPushConfigured(),
      },
      db_connected: dbConnected,
      department_count: departmentCount,
      timestamp: new Date().toISOString(),
    },
    { status: dbConnected ? 200 : 503 }
  );
}
