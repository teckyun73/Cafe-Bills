# 사내 카페 장부 (CAFE BILLS)

[PRD.md](./PRD.md) 기반으로 구축된 **사내 카페 외상(장부) 이용 관리 모바일 웹 앱(PWA)** 입니다.
경영혁신실 5명 파일럿부터 전 임직원(100명+) 다부서·총무/재무 통합 정산까지 확장할 수 있는 구조로 설계되었습니다.

## 주요 기능
- **영수증 촬영 및 AI OCR 자동 등록**: 모바일 카메라 촬영/앨범 업로드 후 이미지 압축 및 Gemini 2.5 Flash Vision Structured Output으로 거래일시·총금액·메뉴/수량/단가 자동 추출 → 검수 후 저장 (수기 입력 폴백 및 중복 영수증 `±5분/동일금액/영수증번호` 탐지)
- **30% / 60% / 90% 이중 임계치 알림**: 부서 누적 사용액 기준 **직전 3개월 평균(`AVG_3M`)** 및 **전월 합계(`PREV_1M`)** 대비 도달률 독립 평가, 부서원 전원 인앱 알림함 + PWA Web Push 발송 (월별 중복 발송 방지 및 동시 돌파 통합 알림)
- **월말 정산 대조 및 증빙 내보내기**: 카페 청구서 총액 대비 차액 산정, 건별 대조(`미대조`/`일치`/`불일치`), 월 정산 마감 잠금/해제, **엑셀(XLSX)/CSV** 및 **원본 영수증 일괄 ZIP** 다운로드
- **Phase 3 전사 확장 기반**: 다부서(Multi-Department) 데이터 격리(RLS), 총무/재무 관리자(`SUPER_ADMIN`)용 전사 비용 배분 대시보드

## 빠른 시작 (로컬 데모 모드)
별도의 외부 DB/API 키를 설정하지 않아도 `.local-data/` 파일 저장소와 데모 OCR로 즉시 실행됩니다.

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:3000` 접속 후 **원터치 파일럿 로그인** 또는 아래 계정(비밀번호 `password1234`)으로 로그인하세요.
- `kim.admin@company.com` — 김혁신 (경영혁신실 **부서 관리자**)
- `lee.plan@company.com` — 이기획 (경영혁신실 **일반 구성원**)
- `han.ga@company.com` — 한총무 (총무팀 **전사 총무/재무 관리자**)

## 프로덕션 배포 (Vercel + Supabase + Gemini + Web Push)
1. `.env.example`을 참고하여 환경 변수를 설정합니다.
   - Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - Gemini OCR: `GEMINI_API_KEY`
   - Web Push: `npx web-push generate-vapid-keys` 실행 후 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` 설정
2. Supabase SQL Editor에서 `supabase/migrations/001_initial_schema.sql`을 실행합니다.
3. Vercel에 저장소를 연결하고 배포합니다(HTTPS 환경에서 카메라·PWA·Web Push 정상 동작).

## 테스트
```bash
npm test
npm run build
```
