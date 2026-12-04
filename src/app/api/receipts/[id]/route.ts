import { NextResponse } from 'next/server';
import { z } from 'zod';
import { canAccessDepartment, getSessionUser } from '@/lib/auth';
import { evaluateAndTriggerThresholds } from '@/lib/domain/alerts';
import { getRepository } from '@/lib/store';
import { getMonthFromIsoKst, kstInputToIso } from '@/lib/utils';

const updateReceiptSchema = z.object({
  transacted_at: z.string().optional(),
  total_amount: z.number().int().optional(),
  purpose_tag: z
    .enum(['INTERNAL_MEETING', 'EXTERNAL_GUEST', 'CROSS_TEAM', 'PERSONAL', 'ETC'])
    .optional(),
  memo: z.string().max(200).optional(),
  receipt_no: z.string().max(60).nullable().optional(),
  merchant_name: z.string().max(80).nullable().optional(),
  items: z
    .array(
      z.object({
        menu_name: z.string().min(1),
        quantity: z.number().int().refine((v) => v !== 0, '수량은 0이 될 수 없습니다.'),
        unit_price: z.number().int().nonnegative(),
        subtotal_amount: z.number().int(),
      })
    )
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { id } = await context.params;
  const repo = getRepository();
  const receipt = await repo.getReceiptById(id);
  if (!receipt) {
    return NextResponse.json({ error: '영수증을 찾을 수 없습니다.' }, { status: 404 });
  }

  if (!canAccessDepartment(user, receipt.department_id)) {
    return NextResponse.json({ error: '조회 권한이 없습니다.' }, { status: 403 });
  }

  const settlement = await repo.getSettlement(
    receipt.department_id,
    receipt.target_month
  );
  const imageUrl = receipt.image_path
    ? await repo.getImageSignedUrl(receipt.image_path)
    : null;

  return NextResponse.json({
    receipt,
    image_url: imageUrl,
    is_month_closed: settlement?.status === 'CLOSED',
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { id } = await context.params;
  const repo = getRepository();
  const existing = await repo.getReceiptById(id);
  if (!existing) {
    return NextResponse.json({ error: '영수증을 찾을 수 없습니다.' }, { status: 404 });
  }

  if (!canAccessDepartment(user, existing.department_id)) {
    return NextResponse.json({ error: '수정 권한이 없습니다.' }, { status: 403 });
  }

  if (user.role === 'MEMBER' && existing.user_id !== user.id) {
    return NextResponse.json(
      { error: '본인이 등록한 영수증만 수정할 수 있습니다.' },
      { status: 403 }
    );
  }

  const settlement = await repo.getSettlement(
    existing.department_id,
    existing.target_month
  );
  if (settlement?.status === 'CLOSED') {
    return NextResponse.json(
      { error: `${existing.target_month}월 정산이 마감되어 수정할 수 없습니다.` },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = updateReceiptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.' },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const nextTransactedIso = input.transacted_at
    ? kstInputToIso(input.transacted_at)
    : existing.transacted_at;
  const nextMonth = getMonthFromIsoKst(nextTransactedIso);

  if (nextMonth !== existing.target_month) {
    const destSettlement = await repo.getSettlement(existing.department_id, nextMonth);
    if (destSettlement?.status === 'CLOSED') {
      return NextResponse.json(
        { error: `${nextMonth}월 정산이 마감되어 이동할 수 없습니다.` },
        { status: 403 }
      );
    }
  }

  const updated = await repo.updateReceipt(id, {
    transacted_at: nextTransactedIso,
    target_month: nextMonth,
    total_amount: input.total_amount,
    purpose_tag: input.purpose_tag,
    memo: input.memo?.trim(),
    receipt_no: input.receipt_no !== undefined ? input.receipt_no?.trim() || null : undefined,
    merchant_name:
      input.merchant_name !== undefined ? input.merchant_name?.trim() || null : undefined,
    items: input.items,
  });

  await repo.createAuditLog({
    actor_id: user.id,
    department_id: existing.department_id,
    entity_type: 'receipt',
    entity_id: id,
    action: 'UPDATE',
    before_data: {
      total_amount: existing.total_amount,
      purpose_tag: existing.purpose_tag,
      memo: existing.memo,
    },
    after_data: updated
      ? {
          total_amount: updated.total_amount,
          purpose_tag: updated.purpose_tag,
          memo: updated.memo,
        }
      : null,
    reason: '',
  });

  const alertSummary = await evaluateAndTriggerThresholds(
    repo,
    existing.department_id,
    nextMonth
  );

  return NextResponse.json({ receipt: updated, alert_summary: alertSummary });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { id } = await context.params;
  const repo = getRepository();
  const existing = await repo.getReceiptById(id);
  if (!existing) {
    return NextResponse.json({ error: '영수증을 찾을 수 없습니다.' }, { status: 404 });
  }

  if (!canAccessDepartment(user, existing.department_id)) {
    return NextResponse.json({ error: '삭제 권한이 없습니다.' }, { status: 403 });
  }

  if (user.role === 'MEMBER' && existing.user_id !== user.id) {
    return NextResponse.json(
      { error: '본인이 등록한 영수증만 삭제할 수 있습니다.' },
      { status: 403 }
    );
  }

  const settlement = await repo.getSettlement(
    existing.department_id,
    existing.target_month
  );
  if (settlement?.status === 'CLOSED') {
    return NextResponse.json(
      { error: `${existing.target_month}월 정산이 마감되어 삭제할 수 없습니다.` },
      { status: 403 }
    );
  }

  await repo.softDeleteReceipt(id);
  await repo.createAuditLog({
    actor_id: user.id,
    department_id: existing.department_id,
    entity_type: 'receipt',
    entity_id: id,
    action: 'DELETE',
    before_data: {
      total_amount: existing.total_amount,
      purpose_tag: existing.purpose_tag,
      target_month: existing.target_month,
    },
    after_data: null,
    reason: '',
  });

  return NextResponse.json({ ok: true });
}
