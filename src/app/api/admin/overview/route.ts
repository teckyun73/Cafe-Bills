import { NextResponse } from 'next/server';
import { getSessionUser, hasRole } from '@/lib/auth';
import { calculateBaselineMetrics } from '@/lib/domain/metrics';
import { getRepository } from '@/lib/store';
import { getKstMonth } from '@/lib/utils';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (!hasRole(user, ['SUPER_ADMIN'])) {
    return NextResponse.json(
      { error: '총무/재무 관리자만 전사 통합 대시보드를 조회할 수 있습니다.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get('month') || getKstMonth();

  const repo = getRepository();
  const [departments, allReceipts, settlements] = await Promise.all([
    repo.listDepartments(),
    repo.listReceipts({ target_month: month }),
    repo.listSettlementsForMonth(month),
  ]);

  const settlementMap = new Map(settlements.map((s) => [s.department_id, s]));
  const totalCompanyAmount = allReceipts.reduce((sum, r) => sum + r.total_amount, 0);

  const deptSummaries = await Promise.all(
    departments.map(async (dept) => {
      const deptReceipts = allReceipts.filter((r) => r.department_id === dept.id);
      const deptTotal = deptReceipts.reduce((s, r) => s + r.total_amount, 0);
      const { avg_3m, prev_1m } = await calculateBaselineMetrics(
        repo,
        dept.id,
        month,
        deptTotal
      );
      const settlement = settlementMap.get(dept.id) ?? null;
      const sharePct =
        totalCompanyAmount > 0
          ? Math.round((deptTotal / totalCompanyAmount) * 1000) / 10
          : 0;

      return {
        department: dept,
        receipt_count: deptReceipts.length,
        total_amount: deptTotal,
        share_pct: sharePct,
        avg_3m_pct: avg_3m.pct,
        prev_1m_pct: prev_1m.pct,
        cafe_billed_amount: settlement?.cafe_billed_amount ?? null,
        settlement_status: settlement?.status ?? 'OPEN',
      };
    })
  );

  return NextResponse.json({
    target_month: month,
    total_company_amount: totalCompanyAmount,
    total_receipt_count: allReceipts.length,
    departments: deptSummaries.sort((a, b) => b.total_amount - a.total_amount),
  });
}
