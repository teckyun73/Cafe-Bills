import { NextResponse } from 'next/server';
import { z } from 'zod';
import { canAccessDepartment, getSessionUser, hasRole } from '@/lib/auth';
import { getRepository } from '@/lib/store';

const reconcileSchema = z.object({
  department_id: z.string().optional(),
  cafe_billed_amount: z.number().int().nonnegative().nullable().optional(),
  receipt_updates: z
    .array(
      z.object({
        id: z.string().min(1),
        reconcile_status: z.enum(['PENDING', 'MATCHED', 'DISCREPANCY']),
        reconcile_note: z.string().max(200).optional(),
      })
    )
    .optional()
    .default([]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ month: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (!hasRole(user, ['DEPT_ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json(
      { error: '부서 관리자 이상만 대조 처리를 할 수 있습니다.' },
      { status: 403 }
    );
  }

  const { month } = await context.params;
  const body = await request.json();
  const parsed = reconcileSchema.safeParse(body);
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
  const currentSettlement = await repo.getSettlement(deptId, month);
  if (currentSettlement?.status === 'CLOSED') {
    return NextResponse.json(
      { error: '마감된 월은 대조 상태를 변경할 수 없습니다. 먼저 마감을 해제해 주세요.' },
      { status: 403 }
    );
  }

  for (const upd of parsed.data.receipt_updates) {
    const rec = await repo.getReceiptById(upd.id);
    if (!rec || rec.department_id !== deptId || rec.target_month !== month) continue;
    await repo.updateReceipt(upd.id, {
      reconcile_status: upd.reconcile_status,
      reconcile_note: upd.reconcile_note ?? rec.reconcile_note,
    });
  }

  const settlement = await repo.upsertSettlement({
    department_id: deptId,
    target_month: month,
    cafe_billed_amount: parsed.data.cafe_billed_amount,
    status: 'RECONCILING',
  });

  await repo.createAuditLog({
    actor_id: user.id,
    department_id: deptId,
    entity_type: 'settlement',
    entity_id: settlement.id,
    action: 'RECONCILE',
    before_data: currentSettlement
      ? { cafe_billed_amount: currentSettlement.cafe_billed_amount }
      : null,
    after_data: {
      cafe_billed_amount: settlement.cafe_billed_amount,
      updated_count: parsed.data.receipt_updates.length,
    },
    reason: '',
  });

  return NextResponse.json({ settlement });
}
