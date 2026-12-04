import { NextResponse } from 'next/server';
import { canAccessDepartment, getSessionUser, hasRole } from '@/lib/auth';
import { getRepository } from '@/lib/store';

export async function POST(
  request: Request,
  context: { params: Promise<{ month: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (!hasRole(user, ['DEPT_ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json(
      { error: '부서 관리자 이상만 월 정산 마감을 할 수 있습니다.' },
      { status: 403 }
    );
  }

  const { month } = await context.params;
  let requestedDeptId: string | undefined;
  try {
    const body = (await request.json()) as { department_id?: string };
    requestedDeptId = body.department_id;
  } catch {
    requestedDeptId = undefined;
  }

  const deptId =
    user.role === 'SUPER_ADMIN' && requestedDeptId
      ? requestedDeptId
      : user.department_id;

  if (!canAccessDepartment(user, deptId)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  const settlement = await repo.upsertSettlement({
    department_id: deptId,
    target_month: month,
    status: 'CLOSED',
    closed_by: user.id,
    closed_at: new Date().toISOString(),
  });

  await repo.createAuditLog({
    actor_id: user.id,
    department_id: deptId,
    entity_type: 'settlement',
    entity_id: settlement.id,
    action: 'CLOSE',
    before_data: null,
    after_data: { status: 'CLOSED', target_month: month },
    reason: '월 정산 마감',
  });

  return NextResponse.json({ settlement });
}
