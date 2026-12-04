import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { isGeminiConfigured, isSupabaseConfigured, isWebPushConfigured } from '@/lib/env';

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({
    user,
    capabilities: {
      supabase: isSupabaseConfigured(),
      gemini_ocr: isGeminiConfigured(),
      web_push: isWebPushConfigured(),
      vapid_public_key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null,
    },
  });
}
