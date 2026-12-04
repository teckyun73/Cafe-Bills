import { NextResponse } from 'next/server';
import { canAccessDepartment, getSessionUser } from '@/lib/auth';
import { getDepartmentMonthDashboard } from '@/lib/domain/metrics';
import { getRepository } from '@/lib/store';
import { getKstMonth } from '@/lib/utils';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get('month') || getKstMonth();
  const requestedDeptId = searchParams.get('department_id') || user.department_id;

  if (!canAccessDepartment(user, requestedDeptId)) {
    return NextResponse.json({ error: '해당 부서 조회 권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  const dashboard = await getDepartmentMonthDashboard(
    repo,
    requestedDeptId,
    month,
    user.id
  );
  if (!dashboard) {
    return NextResponse.json({ error: '부서를 찾을 수 없습니다.' }, { status: 404 });
  }

  return NextResponse.json({ dashboard });
}
