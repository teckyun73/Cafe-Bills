import { NextResponse } from 'next/server';
import { canAccessDepartment, getSessionUser } from '@/lib/auth';
import { getRepository } from '@/lib/store';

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
    return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  }

  if (!receipt.image_path) {
    return NextResponse.json({ url: null });
  }

  const url = await repo.getImageSignedUrl(receipt.image_path);
  return NextResponse.json({ url });
}
