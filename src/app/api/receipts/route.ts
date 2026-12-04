import { NextResponse } from 'next/server';
import { z } from 'zod';
import { canAccessDepartment, getSessionUser } from '@/lib/auth';
import { evaluateAndTriggerThresholds } from '@/lib/domain/alerts';
import { findDuplicateCandidates } from '@/lib/domain/duplicates';
import { getRepository } from '@/lib/store';
import type { PurposeTag, ReconcileStatus } from '@/lib/types';
import { getKstMonth, getMonthFromIsoKst, kstInputToIso } from '@/lib/utils';

const createReceiptSchema = z.object({
  department_id: z.string().optional(),
  transacted_at: z.string().min(1, '거래일시를 입력해 주세요.'),
  total_amount: z.number().int('금액은 정수여야 합니다.'),
  purpose_tag: z.enum([
    'INTERNAL_MEETING',
    'EXTERNAL_GUEST',
    'CROSS_TEAM',
    'PERSONAL',
    'ETC',
  ]),
  memo: z.string().max(200).optional().default(''),
  receipt_no: z.string().max(60).nullable().optional(),
  merchant_name: z.string().max(80).nullable().optional(),
  image_path: z.string().nullable().optional(),
  is_ocr_edited: z.boolean().optional().default(false),
  force_save: z.boolean().optional().default(false),
  items: z
    .array(
      z.object({
        menu_name: z.string().min(1),
        quantity: z.number().int().refine((v) => v !== 0, '수량은 0이 될 수 없습니다.'),
        unit_price: z.number().int().nonnegative(),
        subtotal_amount: z.number().int(),
      })
    )
    .optional()
    .default([]),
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

  const month = searchParams.get('month') || getKstMonth();
  const purpose = (searchParams.get('purpose') || undefined) as PurposeTag | undefined;
  const reconcileStatus = (searchParams.get('reconcile_status') || undefined) as
    | ReconcileStatus
    | undefined;
  const search = searchParams.get('search') || undefined;

  const repo = getRepository();
  const receipts = await repo.listReceipts({
    department_id: deptId,
    target_month: month,
    purpose_tag: purpose,
    reconcile_status: reconcileStatus,
    search,
  });

  return NextResponse.json({ receipts });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createReceiptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const deptId =
      user.role === 'SUPER_ADMIN' && input.department_id
        ? input.department_id
        : user.department_id;

    const transactedIso = kstInputToIso(input.transacted_at);
    const targetMonth = getMonthFromIsoKst(transactedIso);

    const repo = getRepository();
    const settlement = await repo.getSettlement(deptId, targetMonth);
    if (settlement?.status === 'CLOSED') {
      return NextResponse.json(
        { error: `${targetMonth}월 정산이 마감되어 영수증을 추가할 수 없습니다.` },
        { status: 403 }
      );
    }

    if (!input.force_save) {
      const duplicates = await findDuplicateCandidates(repo, {
        departmentId: deptId,
        targetMonth,
        totalAmount: input.total_amount,
        transactedAtIso: transactedIso,
        receiptNo: input.receipt_no ?? null,
      });
      if (duplicates.length > 0) {
        return NextResponse.json(
          {
            error: '중복 의심 영수증이 발견되었습니다.',
            code: 'DUPLICATE_SUSPECTED',
            candidates: duplicates,
          },
          { status: 409 }
        );
      }
    }

    const receipt = await repo.createReceipt({
      department_id: deptId,
      user_id: user.id,
      target_month: targetMonth,
      transacted_at: transactedIso,
      total_amount: input.total_amount,
      purpose_tag: input.purpose_tag,
      memo: input.memo.trim(),
      receipt_no: input.receipt_no?.trim() || null,
      merchant_name: input.merchant_name?.trim() || '사내 라운지 카페',
      image_path: input.image_path || null,
      is_ocr_edited: input.is_ocr_edited,
      items: input.items,
    });

    await repo.createAuditLog({
      actor_id: user.id,
      department_id: deptId,
      entity_type: 'receipt',
      entity_id: receipt.id,
      action: 'CREATE',
      before_data: null,
      after_data: {
        total_amount: receipt.total_amount,
        purpose_tag: receipt.purpose_tag,
        target_month: receipt.target_month,
      },
      reason: '',
    });

    const alertSummary = await evaluateAndTriggerThresholds(
      repo,
      deptId,
      targetMonth
    );

    return NextResponse.json(
      {
        receipt,
        alert_summary: alertSummary,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[receipts/POST]', err);
    return NextResponse.json(
      { error: '영수증 저장 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
