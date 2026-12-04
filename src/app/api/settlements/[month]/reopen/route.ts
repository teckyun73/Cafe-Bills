import { NextResponse } from 'next/server';
import { z } from 'zod';
import { canAccessDepartment, getSessionUser, hasRole } from '@/lib/auth';
import { getRepository } from '@/lib/store';

const reopenSchema = z.object({
  department_id: z.string().optional(),
  reason: z.string().min(2, '마감 해제 사유를 2자 이상 입력해 주세요.').max(200),
});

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
      { error: '부서 관리자 이상만 마감을 해제할 수 있습니다.' },
      { status: 403 }
    );
  }

  const { month } = await context.params;
  const body = await request.json();
  const parsed = reopenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || '사유를 입력해 주세요.' },
      { status: 400 }
    );
  }

  const deptId =
    user.role === 'SUPER_ADMIN' && parsed.data.department_id
      ? parsed.data.department_id
      : user.department_id;

  if (!canAccessDepartment(user, deptId)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  const settlement = await repo.upsertSettlement({
    department_id: deptId,
    target_month: month,
    status: 'RECONCILING',
    closed_by: null,
    closed_at: null,
  });

  await repo.createAuditLog({
    actor_id: user.id,
    department_id: deptId,
    entity_type: 'settlement',
    entity_id: settlement.id,
    action: 'REOPEN',
    before_data: { status: 'CLOSED' },
    after_data: { status: 'RECONCILING' },
    reason: parsed.data.reason.trim(),
  });

  return NextResponse.json({ settlement });
}
