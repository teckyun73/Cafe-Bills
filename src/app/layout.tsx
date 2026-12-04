import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '사내 카페 장부 | CAFE BILLS',
  description:
    '사내 카페 외상 이용 실시간 현황, 영수증 OCR 자동 등록, 30/60/90% 임계치 알림 및 월말 정산 관리 앱',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '카페장부',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#B45309',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-[#F3EFEA] antialiased">
        <div className="mx-auto min-h-screen max-w-md bg-[#FAF8F5] shadow-xl">
          {children}
        </div>
      </body>
    </html>
  );
}
