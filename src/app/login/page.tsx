'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Coffee, Lock, Mail, Sparkles, UserCheck } from 'lucide-react';
import type { Department } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/departments')
      .then((res) => res.json())
      .then((data) => {
        setDepartments(data.departments || []);
        setAllowedDomains(data.allowed_domains || []);
        setIsDemoMode(Boolean(data.is_demo_mode));
        if (data.departments?.length > 0) {
          setDepartmentId(data.departments[0].id);
        }
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload =
        mode === 'login'
          ? { email, password }
          : { email, password, name, department_id: departmentId };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '인증에 실패했습니다.');
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(demoEmail: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: demoEmail, password: 'password1234' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '빠른 로그인 실패');
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center px-5 py-8">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-700 text-white shadow-md">
          <Coffee className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-extrabold text-stone-900">사내 카페 장부</h1>
        <p className="mt-1 text-xs text-stone-500">
          영수증 촬영 OCR 등록 · 30/60/90% 알림 · 월말 정산 관리
        </p>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
            }`}
          >
            로그인
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === 'signup' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
            }`}
          >
            사내 이메일 가입
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  이름
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="홍길동"
                  className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  소속 부서
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-amber-600"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              사내 이메일
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-xl border border-stone-200 py-2.5 pl-10 pr-3.5 text-sm outline-none focus:border-amber-600"
              />
            </div>
            {allowedDomains.length > 0 && (
              <p className="mt-1 text-[11px] text-stone-400">
                허용 도메인: {allowedDomains.map((d) => `@${d}`).join(', ')}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              비밀번호
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-stone-200 py-2.5 pl-10 pr-3.5 text-sm outline-none focus:border-amber-600"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-amber-700 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-amber-800 disabled:opacity-60"
          >
            {loading
              ? '처리 중...'
              : mode === 'login'
              ? '로그인'
              : '가입하고 시작하기'}
          </button>
        </form>
      </div>

      {isDemoMode && (
        <div className="mt-5 rounded-3xl border border-amber-200 bg-amber-50/80 p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-900">
            <Sparkles className="h-4 w-4 text-amber-700" />
            <span>파일럿 테스트 원터치 로그인 (비밀번호: password1234)</span>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin('kim.admin@company.com')}
              className="flex w-full items-center justify-between rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-left text-xs transition hover:bg-amber-50"
            >
              <div>
                <span className="font-bold text-stone-900">김혁신 (경영혁신실)</span>
                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  부서 관리자
                </span>
                <p className="text-[11px] text-stone-500">
                  대조·마감·엑셀/ZIP·기준값 설정 가능
                </p>
              </div>
              <UserCheck className="h-4 w-4 text-amber-700" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin('lee.plan@company.com')}
              className="flex w-full items-center justify-between rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-left text-xs transition hover:bg-stone-50"
            >
              <div>
                <span className="font-bold text-stone-900">이기획 (경영혁신실)</span>
                <span className="ml-1.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
                  일반 구성원
                </span>
                <p className="text-[11px] text-stone-500">
                  영수증 촬영 등록·부서 현황·알림 수신
                </p>
              </div>
              <UserCheck className="h-4 w-4 text-stone-500" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => quickLogin('han.ga@company.com')}
              className="flex w-full items-center justify-between rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-left text-xs transition hover:bg-stone-50"
            >
              <div>
                <span className="font-bold text-stone-900">한총무 (총무팀 · Phase 3)</span>
                <span className="ml-1.5 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800">
                  총무/재무
                </span>
                <p className="text-[11px] text-stone-500">
                  전사 통합 정산·부서별 비용 배분 조회
                </p>
              </div>
              <UserCheck className="h-4 w-4 text-purple-700" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
