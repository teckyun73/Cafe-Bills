'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarCog,
  CheckCheck,
  LogOut,
  Smartphone,
} from 'lucide-react';
import { MobileShell } from '@/components/MobileShell';
import { ROLE_LABELS, type NotificationItem, type PublicUser } from '@/lib/types';
import { formatKrw, formatKstDateTime, formatMonthLabel } from '@/lib/utils';

interface BaselineRow {
  target_month: string;
  actual_amount: number;
  manual_amount: number | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<string>('확인 중...');
  const [baselineRows, setBaselineRows] = useState<BaselineRow[]>([]);
  const [baselineInputs, setBaselineInputs] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const meRes = await fetch('/api/auth/me');
    if (meRes.status === 401) {
      router.replace('/login');
      return;
    }
    const meData = await meRes.json();
    const me = meData.user as PublicUser;
    setUser(me);
    setVapidPublicKey(meData.capabilities?.vapid_public_key ?? null);

    const [notiRes, baseRes] = await Promise.all([
      fetch('/api/notifications'),
      fetch('/api/departments/baselines'),
    ]);

    if (notiRes.ok) {
      const nData = await notiRes.json();
      setNotifications(nData.notifications || []);
      setUnreadCount(nData.unread_count || 0);
    }

    if (baseRes.ok) {
      const bData = await baseRes.json();
      const rows = (bData.recent_months || []) as BaselineRow[];
      setBaselineRows(rows);
      const map: Record<string, string> = {};
      for (const r of rows) {
        map[r.target_month] =
          r.manual_amount !== null ? String(r.manual_amount) : '';
      }
      setBaselineInputs(map);
    }
  }, [router]);

  useEffect(() => {
    loadAll();
    if (typeof window !== 'undefined') {
      if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        setPushStatus('현재 브라우저는 Web Push를 지원하지 않습니다 (인앱 알림은 정상 작동)');
      } else {
        setPushStatus(
          Notification.permission === 'granted'
            ? '알림 허용됨'
            : Notification.permission === 'denied'
            ? '브라우저 알림 차단됨'
            : '알림 미구독 상태'
        );
      }
    }
  }, [loadAll]);

  async function enablePush() {
    setMsg(null);
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      setMsg('이 브라우저에서는 Web Push가 지원되지 않습니다.');
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setPushStatus('브라우저 알림 차단됨');
      setMsg('알림 권한이 허용되지 않았습니다.');
      return;
    }

    if (!vapidPublicKey) {
      setPushStatus('알림 허용됨 (서버 VAPID 키 미설정 — 인앱 알림 정상 동작)');
      setMsg('브라우저 권한이 허용되었습니다. (서버 VAPID 키 설정 시 백그라운드 푸시가 활성화됩니다)');
      return;
    }

    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey).buffer as ArrayBuffer,
    });
    const json = sub.toJSON();
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: json.keys,
      }),
    });
    setPushStatus('Web Push 구독 완료');
    setMsg('모바일 푸시 알림이 활성화되었습니다.');
  }

  async function markAllRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    await loadAll();
  }

  async function saveBaselines() {
    setMsg(null);
    const items = baselineRows
      .filter((r) => baselineInputs[r.target_month]?.trim() !== '')
      .map((r) => ({
        target_month: r.target_month,
        manual_total_amount: Math.max(
          0,
          Number(baselineInputs[r.target_month]) || 0
        ),
      }));

    const res = await fetch('/api/departments/baselines', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (res.ok) {
      setMsg('과거 3개월 기준 금액이 저장되었습니다.');
      await loadAll();
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        불러오는 중...
      </div>
    );
  }

  const isAdmin = user.role === 'DEPT_ADMIN' || user.role === 'SUPER_ADMIN';

  return (
    <MobileShell user={user} unreadCount={unreadCount} title="알림 · 설정">
      <div className="space-y-4">
        {msg && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
            {msg}
          </div>
        )}

        {/* PWA Web Push 설정 + iOS 가이드 */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-700" />
              <h2 className="text-sm font-bold text-stone-900">PWA 푸시 알림</h2>
            </div>
            <span className="text-[11px] font-semibold text-stone-500">
              {pushStatus}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-stone-500">
            부서 누적액이 3개월 평균·전월 대비 30%, 60%, 90%에 도달하면 푸시 알림을 받습니다.
          </p>
          <button
            type="button"
            onClick={enablePush}
            className="mt-3 w-full rounded-xl bg-amber-700 py-2.5 text-xs font-bold text-white hover:bg-amber-800"
          >
            브라우저 푸시 알림 활성화
          </button>

          <div className="mt-3 flex items-start gap-2 rounded-xl bg-stone-50 p-3 text-[11px] text-stone-600">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" />
            <div>
              <p className="font-bold text-stone-700">iPhone (iOS Safari) 안내</p>
              <p className="mt-0.5">
                iOS에서는 Safari 하단 <strong>공유 버튼 → 홈 화면에 추가</strong>로 앱을 설치한 뒤 실행해야 푸시 알림이 정상 동작합니다.
              </p>
            </div>
          </div>
        </section>

        {/* 인앱 알림함 */}
        <section
          id="notifications"
          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Bell className="h-4 w-4 text-amber-700" />
              <h2 className="text-sm font-bold text-stone-900">
                인앱 알림함 ({unreadCount}건 미확인)
              </h2>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                모두 읽음
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="py-4 text-center text-xs text-stone-400">
              수신된 알림이 없습니다.
            </p>
          ) : (
            <div className="divide-y divide-stone-100">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => router.push(n.link_url || '/')}
                  className={`cursor-pointer py-2.5 ${
                    n.is_read ? 'opacity-70' : 'bg-amber-50/40 -mx-2 px-2 rounded-xl'
                  }`}
                >
                  <p className="text-xs font-bold text-stone-900">{n.title}</p>
                  <p className="mt-0.5 text-[11px] text-stone-600">{n.body}</p>
                  <p className="mt-1 text-[10px] text-stone-400">
                    {formatKstDateTime(n.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 관리자: 도입 초기 과거 3개월 기준값 입력 */}
        {isAdmin && (
          <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center gap-1.5">
              <CalendarCog className="h-4 w-4 text-amber-700" />
              <h2 className="text-sm font-bold text-stone-900">
                과거 3개월 기준 금액 설정 ({user.department_name})
              </h2>
            </div>
            <p className="mb-3 text-[11px] text-stone-500">
              앱 도입 이전 과거 월의 정산 총액을 입력하면 3개월 평균·전월 대비 30/60/90% 계산에 즉시 반영됩니다. (실제 앱 집계액이 있으면 자동 우선 적용)
            </p>

            <div className="space-y-2">
              {baselineRows.map((row) => (
                <div key={row.target_month} className="flex items-center gap-2">
                  <span className="w-24 text-xs font-semibold text-stone-700">
                    {formatMonthLabel(row.target_month)}
                  </span>
                  <input
                    type="number"
                    value={baselineInputs[row.target_month] ?? ''}
                    onChange={(e) =>
                      setBaselineInputs({
                        ...baselineInputs,
                        [row.target_month]: e.target.value,
                      })
                    }
                    placeholder={
                      row.actual_amount > 0
                        ? `앱 집계 ${formatKrw(row.actual_amount)}`
                        : '정산 총액 (원)'
                    }
                    className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-bold tabular-nums"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={saveBaselines}
              className="mt-3 w-full rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white"
            >
              기준 금액 저장
            </button>
          </section>
        )}

        {/* 내 계정 정보 & 로그아웃 */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs">
            <div>
              <p className="font-bold text-stone-900">
                {user.name} ({ROLE_LABELS[user.role]})
              </p>
              <p className="text-stone-500">
                {user.department_name} · {user.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              로그아웃
            </button>
          </div>
        </section>
      </div>
    </MobileShell>
  );
}
