import { NextResponse } from 'next/server';
import { canAccessDepartment, getSessionUser } from '@/lib/auth';
import { getRepository } from '@/lib/store';
import { getKstMonth } from '@/lib/utils';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get('month') || getKstMonth();
  const deptId = searchParams.get('department_id') || user.department_id;

  if (!canAccessDepartment(user, deptId)) {
    return NextResponse.json({ error: '조회 권한이 없습니다.' }, { status: 403 });
  }

  const repo = getRepository();
  const [department, receipts, settlement] = await Promise.all([
    repo.getDepartmentById(deptId),
    repo.listReceipts({ department_id: deptId, target_month: month }),
    repo.getSettlement(deptId, month),
  ]);

  const appTotal = receipts.reduce((sum, r) => sum + r.total_amount, 0);
  const billed = settlement?.cafe_billed_amount ?? null;
  const diff = billed !== null ? appTotal - billed : null;

  return NextResponse.json({
    department,
    target_month: month,
    app_total_amount: appTotal,
    cafe_billed_amount: billed,
    diff_amount: diff,
    settlement: settlement ?? {
      id: '',
      department_id: deptId,
      target_month: month,
      cafe_billed_amount: null,
      status: 'OPEN',
      closed_by: null,
      closed_at: null,
      updated_at: new Date().toISOString(),
    },
    receipts,
  });
}
