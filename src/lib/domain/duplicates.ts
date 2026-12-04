import type { CafeBillsRepository } from '../store/repository';
import type { DuplicateCandidate } from '../types';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

export async function findDuplicateCandidates(
  repo: CafeBillsRepository,
  params: {
    departmentId: string;
    targetMonth: string;
    totalAmount: number;
    transactedAtIso: string;
    receiptNo: string | null;
    excludeReceiptId?: string;
  }
): Promise<DuplicateCandidate[]> {
  const existing = await repo.listReceipts({
    department_id: params.departmentId,
    target_month: params.targetMonth,
  });

  const targetMs = new Date(params.transactedAtIso).getTime();
  const normalizedNo = params.receiptNo?.trim().toLowerCase() || null;

  const candidates: DuplicateCandidate[] = [];

  for (const rec of existing) {
    if (params.excludeReceiptId && rec.id === params.excludeReceiptId) continue;

    const recNo = rec.receipt_no?.trim().toLowerCase() || null;
    if (normalizedNo && recNo && normalizedNo === recNo) {
      candidates.push({
        id: rec.id,
        user_name: rec.user_name,
        transacted_at: rec.transacted_at,
        total_amount: rec.total_amount,
        receipt_no: rec.receipt_no,
        reason: `동일한 영수증 번호(${rec.receipt_no})가 이미 등록되어 있습니다.`,
      });
      continue;
    }

    const diffMs = Math.abs(new Date(rec.transacted_at).getTime() - targetMs);
    if (rec.total_amount === params.totalAmount && diffMs <= FIVE_MINUTES_MS) {
      candidates.push({
        id: rec.id,
        user_name: rec.user_name,
        transacted_at: rec.transacted_at,
        total_amount: rec.total_amount,
        receipt_no: rec.receipt_no,
        reason: '동일한 금액 및 ±5분 이내 거래시각의 영수증이 이미 등록되어 있습니다.',
      });
    }
  }

  return candidates;
}
