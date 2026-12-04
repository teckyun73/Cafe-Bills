import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSessionCookieValue, SESSION_COOKIE_NAME, toPublicUser } from '@/lib/auth';
import { verifyPassword } from '@/lib/password';
import { getRepository } from '@/lib/store';
import { isAllowedCorporateEmail } from '@/lib/utils';

const loginSchema = z.object({
  email: z.string().email('유효한 이메일 주소를 입력해 주세요.'),
  password: z.string().min(1, '비밀번호를 입력해 주세요.'),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (!isAllowedCorporateEmail(email)) {
      return NextResponse.json(
        { error: '허용된 사내 이메일 도메인만 로그인할 수 있습니다.' },
        { status: 403 }
      );
    }

    const repo = getRepository();
    const user = await repo.getUserByEmail(email);
    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      return NextResponse.json(
        { error: '이메일 또는 비밀번호가 올바르지 않습니다.' },
        { status: 401 }
      );
    }

    const dept = await repo.getDepartmentById(user.department_id);
    const cookieVal = createSessionCookieValue(user.id);
    const res = NextResponse.json({
      user: toPublicUser(user, dept?.name ?? '미지정'),
    });
    const isHttps =
      request.headers.get('x-forwarded-proto') === 'https' ||
      request.url.startsWith('https://');
    res.cookies.set(SESSION_COOKIE_NAME, cookieVal, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      secure: isHttps,
    });
    return res;
  } catch (err) {
    console.error('[auth/login]', err);
    return NextResponse.json({ error: '로그인 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
