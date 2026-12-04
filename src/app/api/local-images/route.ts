import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getRepository } from '@/lib/store';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const relPath = searchParams.get('path');
  if (!relPath) {
    return NextResponse.json({ error: 'Missing path' }, { status: 400 });
  }

  // 소속 부서 격리 검사 (SUPER_ADMIN 제외)
  const pathDeptId = relPath.split('/')[0];
  if (user.role !== 'SUPER_ADMIN' && pathDeptId !== user.department_id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const repo = getRepository();
  const buf = await repo.readImageBuffer(relPath);
  if (!buf) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const lower = relPath.toLowerCase();
  const contentType = lower.endsWith('.svg')
    ? 'image/svg+xml'
    : lower.endsWith('.png')
    ? 'image/png'
    : lower.endsWith('.webp')
    ? 'image/webp'
    : 'image/jpeg';

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=300',
    },
  });
}
