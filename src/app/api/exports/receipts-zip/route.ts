import { NextResponse } from 'next/server';
import { canAccessDepartment, getSessionUser, hasRole } from '@/lib/auth';
import { generateReceiptsZipBuffer } from '@/lib/domain/exports';
import { getRepository } from '@/lib/store';
import { getKstMonth } from '@/lib/utils';

export const maxDuration = 30;

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (!hasRole(user, ['DEPT_ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json(
      { error: '부서 관리자 이상만 원본 영수증을 일괄 다운로드할 수 있습니다.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get('month') || getKstMonth();
  const deptId = searchParams.get('department_id') || user.department_id;

  if (!canAccessDepartment(user, deptId)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  const { buffer, fileName } = await generateReceiptsZipBuffer(repo, deptId, month);
  const encoded = encodeURIComponent(fileName);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="receipts.zip"; filename*=UTF-8''${encoded}`,
    },
  });
}
