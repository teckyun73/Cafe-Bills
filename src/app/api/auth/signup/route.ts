import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSessionCookieValue, SESSION_COOKIE_NAME, toPublicUser } from '@/lib/auth';
import {
  getAllowedEmailDomains,
  getInitialAdminEmails,
  getInitialSuperAdminEmails,
} from '@/lib/env';
import { hashPassword } from '@/lib/password';
import { getRepository } from '@/lib/store';
import { isAllowedCorporateEmail } from '@/lib/utils';

const signupSchema = z.object({
  email: z.string().email('유효한 사내 이메일을 입력해 주세요.'),
  name: z.string().min(2, '이름은 2자 이상 입력해 주세요.').max(30),
  password: z.string().min(8, '비밀번호는 8자 이상이어야 합니다.'),
  department_id: z.string().min(1, '소속 부서를 선택해 주세요.'),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (!isAllowedCorporateEmail(email)) {
      return NextResponse.json(
        {
          error: `허용된 사내 이메일 도메인(${getAllowedEmailDomains()
            .map((d) => `@${d}`)
            .join(', ')})만 가입할 수 있습니다.`,
        },
        { status: 403 }
      );
    }

    const repo = getRepository();
    const existing = await repo.getUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: '이미 가입된 사내 이메일입니다.' },
        { status: 409 }
      );
    }

    const dept = await repo.getDepartmentById(parsed.data.department_id);
    if (!dept) {
      return NextResponse.json(
        { error: '선택한 부서를 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    const initialSuperAdmins = getInitialSuperAdminEmails();
    const initialDeptAdmins = getInitialAdminEmails();
    const assignedRole = initialSuperAdmins.includes(email)
      ? 'SUPER_ADMIN'
      : initialDeptAdmins.includes(email)
      ? 'DEPT_ADMIN'
      : 'MEMBER';

    const user = await repo.createUser({
      department_id: dept.id,
      email,
      name: parsed.data.name.trim(),
      password_hash: hashPassword(parsed.data.password),
      role: assignedRole,
    });

    const cookieVal = createSessionCookieValue(user.id);
    const res = NextResponse.json(
      { user: toPublicUser(user, dept.name) },
      { status: 201 }
    );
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
    console.error('[auth/signup]', err);
    return NextResponse.json({ error: '회원가입 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
