import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getRepository } from '@/lib/store';

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const repo = getRepository();
  const [notifications, unreadCount] = await Promise.all([
    repo.listNotifications(user.id, 50),
    repo.countUnreadNotifications(user.id),
  ]);

  return NextResponse.json({ notifications, unread_count: unreadCount });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  let ids: string[] | undefined;
  try {
    const body = (await request.json()) as { ids?: string[] };
    ids = Array.isArray(body.ids) ? body.ids : undefined;
  } catch {
    ids = undefined;
  }

  const repo = getRepository();
  await repo.markNotificationsRead(user.id, ids);
  const unreadCount = await repo.countUnreadNotifications(user.id);

  return NextResponse.json({ ok: true, unread_count: unreadCount });
}
