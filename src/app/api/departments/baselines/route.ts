import { NextResponse } from 'next/server';
import { z } from 'zod';
import { canAccessDepartment, getSessionUser, hasRole } from '@/lib/auth';
import { getRepository } from '@/lib/store';
import { getKstMonth, shiftMonth } from '@/lib/utils';

const baselinesSchema = z.object({
  department_id: z.string().optional(),
  items: z.array(
    z.object({
      target_month: z.string().regex(/^\d{4}-\d{2}$/),
      manual_total_amount: z.number().int().nonnegative(),
    })
  ),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const deptId = searchParams.get('department_id') || user.department_id;
  if (!canAccessDepartment(user, deptId)) {
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  const baselines = await repo.listBaselines(deptId);
  const currentMonth = getKstMonth();
  const recentMonths = [
    shiftMonth(currentMonth, -1),
    shiftMonth(currentMonth, -2),
    shiftMonth(currentMonth, -3),
  ];

  const actuals = await Promise.all(
    recentMonths.map(async (m) => ({
      target_month: m,
      actual_amount: await repo.getMonthlyReceiptTotal(deptId, m),
      manual_amount:
        baselines.find((b) => b.target_month === m)?.manual_total_amount ?? null,
    }))
  );

  return NextResponse.json({ baselines, recent_months: actuals });
}

export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (!hasRole(user, ['DEPT_ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json(
      { error: '부서 관리자 이상만 기준값을 수정할 수 있습니다.' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = baselinesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.' },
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
  const saved = [];
  for (const item of parsed.data.items) {
    const rec = await repo.upsertBaseline({
      department_id: deptId,
      target_month: item.target_month,
      manual_total_amount: item.manual_total_amount,
      updated_by: user.id,
    });
    saved.push(rec);
  }

  await repo.createAuditLog({
    actor_id: user.id,
    department_id: deptId,
    entity_type: 'baseline',
    entity_id: deptId,
    action: 'BASELINE',
    before_data: null,
    after_data: { items: parsed.data.items },
    reason: '과거 월 기준 금액 설정',
  });

  return NextResponse.json({ baselines: saved });
}
