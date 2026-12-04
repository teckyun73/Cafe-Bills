'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import {
  Bell,
  Camera,
  ClipboardCheck,
  Coffee,
  Home,
  ReceiptText,
  Settings,
} from 'lucide-react';
import { ROLE_LABELS, type PublicUser } from '@/lib/types';
import { cn } from '@/lib/utils';

interface MobileShellProps {
  user: PublicUser;
  unreadCount?: number;
  title?: string;
  children: React.ReactNode;
}

export function MobileShell({
  user,
  unreadCount = 0,
  title,
  children,
}: MobileShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  const isAdmin = user.role === 'DEPT_ADMIN' || user.role === 'SUPER_ADMIN';

  return (
    <div className="flex min-h-screen flex-col pb-24">
      {/* 상단 앱 바 */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200/80 bg-[#FAF8F5]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-700 text-white shadow-sm">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-stone-900">
                {title || user.department_name}
              </span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                {ROLE_LABELS[user.role]}
              </span>
            </div>
            <p className="text-[11px] text-stone-500">
              {user.name} · {user.email}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => router.push('/settings#notifications')}
          aria-label="알림함 열기"
          className="relative flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-50"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </header>

      {/* 메인 콘텐츠 */}
      <main className="flex-1 px-4 py-4">{children}</main>

      {/* 하단 5탭 모바일 네비게이션 */}
      <nav className="fixed bottom-0 left-1/2 z-40 w-full max-w-md -translate-x-1/2 border-t border-stone-200 bg-white/95 px-2 pb-2 pt-1.5 backdrop-blur">
        <div className="grid grid-cols-5 items-end">
          <Link
            href="/"
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition',
              pathname === '/' ? 'text-amber-700' : 'text-stone-500'
            )}
          >
            <Home className="h-5 w-5" />
            <span>홈</span>
          </Link>

          <Link
            href="/receipts"
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition',
              pathname.startsWith('/receipts') ? 'text-amber-700' : 'text-stone-500'
            )}
          >
            <ReceiptText className="h-5 w-5" />
            <span>내역</span>
          </Link>

          <Link
            href="/scan"
            className="flex flex-col items-center justify-center -mt-5"
          >
            <span
              className={cn(
                'flex h-14 w-14 items-center justify-center rounded-full bg-amber-700 text-white shadow-lg ring-4 ring-[#FAF8F5] transition active:scale-95',
                pathname === '/scan' && 'bg-amber-800'
              )}
            >
              <Camera className="h-6 w-6" />
            </span>
            <span className="mt-0.5 text-[11px] font-bold text-amber-800">
              촬영
            </span>
          </Link>

          <Link
            href="/settlement"
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition',
              pathname.startsWith('/settlement') ? 'text-amber-700' : 'text-stone-500'
            )}
          >
            <ClipboardCheck className="h-5 w-5" />
            <span>{isAdmin ? '정산' : '마감현황'}</span>
          </Link>

          <Link
            href="/settings"
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition',
              pathname.startsWith('/settings') ? 'text-amber-700' : 'text-stone-500'
            )}
          >
            <Settings className="h-5 w-5" />
            <span>알림·설정</span>
            {unreadCount > 0 && (
              <span className="absolute right-4 top-0.5 h-2 w-2 rounded-full bg-red-500" />
            )}
          </Link>
        </div>
      </nav>
    </div>
  );
}
