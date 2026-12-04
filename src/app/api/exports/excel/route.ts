import { NextResponse } from 'next/server';
import { canAccessDepartment, getSessionUser, hasRole } from '@/lib/auth';
import {
  generateMonthlyCsvBuffer,
  generateMonthlyExcelBuffer,
} from '@/lib/domain/exports';
import { getRepository } from '@/lib/store';
import { getKstMonth } from '@/lib/utils';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (!hasRole(user, ['DEPT_ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json(
      { error: '부서 관리자 이상만 내역을 내보낼 수 있습니다.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get('month') || getKstMonth();
  const format = (searchParams.get('format') || 'xlsx').toLowerCase();
  const deptId = searchParams.get('department_id') || user.department_id;

  if (!canAccessDepartment(user, deptId)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  if (format === 'csv') {
    const { buffer, fileName } = await generateMonthlyCsvBuffer(repo, deptId, month);
    const encoded = encodeURIComponent(fileName);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="cafe-bills.csv"; filename*=UTF-8''${encoded}`,
      },
    });
  }

  const { buffer, fileName } = await generateMonthlyExcelBuffer(repo, deptId, month);
  const encoded = encodeURIComponent(fileName);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="cafe-bills.xlsx"; filename*=UTF-8''${encoded}`,
    },
  });
}
