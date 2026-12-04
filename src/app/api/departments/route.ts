import { NextResponse } from 'next/server';
import { getAllowedEmailDomains, isSupabaseConfigured } from '@/lib/env';
import { getRepository } from '@/lib/store';

export async function GET() {
  const repo = getRepository();
  const departments = await repo.listDepartments();
  return NextResponse.json({
    departments,
    allowed_domains: getAllowedEmailDomains(),
    is_demo_mode: !isSupabaseConfigured(),
  });
}
