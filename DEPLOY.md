# 사내 카페 장부 (CAFE BILLS) 배포 가이드

경영혁신실 5명 파일럿 및 전사 확대를 위한 **Supabase + Web Push + Vercel HTTPS 배포** 절차입니다.

---

## 1. 사전 자동 준비 완료 항목
이미 아래 항목이 프로젝트에 준비되어 있습니다.
- `.env.local` 생성 및 암호화 키 자동 발급 (`APP_SESSION_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`)
  - 추후 키 재발급이 필요하면 `npm run deploy:prep` 실행
- Vercel 서버리스 타임아웃(`maxDuration = 30`초: OCR 분석·ZIP 다운로드) 및 PWA 서비스워커 캐시 방지 헤더([vercel.json](./vercel.json))
- 배포 상태 확인용 헬스체크 엔드포인트: `GET /api/health`
- 초기 가입자 자동 관리자 부여 지원(`INITIAL_ADMIN_EMAILS`, `INITIAL_SUPER_ADMIN_EMAILS`)

---

## 2. Supabase 프로젝트 생성 및 DB 초기화 (약 5분)

1. [Supabase](https://supabase.com/dashboard)에서 새 프로젝트를 생성합니다. (Region: **Northeast Asia (Seoul / ap-northeast-2)** 권장)
2. 좌측 메뉴 **SQL Editor → New Query**를 열고 [supabase/migrations/001_initial_schema.sql](./supabase/migrations/001_initial_schema.sql) 전체 내용을 복사해 **Run** 합니다.
   - 10개 테이블(`departments`, `users`, `receipts`, `receipt_items`, `monthly_settlements`, `department_baselines`, `alert_events`, `notifications`, `push_subscriptions`, `audit_logs`), RLS 정책, Private Storage 버킷(`receipt-images`), 기본 부서(`경영혁신실`, `총무팀`, `서비스개발팀`)가 생성됩니다.
3. 좌측 메뉴 **Project Settings → API**에서 아래 3개 값을 확인합니다.
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` 키 → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role secret` 키 → `SUPABASE_SERVICE_ROLE_KEY`

---

## 3. Vercel 프로젝트 연결 및 환경 변수 등록 (약 5분)

### 방법 A: GitHub 연동 배포 (권장)
1. 이 프로젝트 폴더를 GitHub 비공개(Private) 저장소에 푸시합니다. (`.gitignore`에 `.env.local`, `samples`, `.local-data`가 이미 제외되어 있습니다.)
2. [Vercel Dashboard](https://vercel.com/new)에서 **Add New → Project**로 GitHub 저장소를 가져옵니다.
3. **Environment Variables**에 아래 항목을 입력하고 **Deploy**를 클릭합니다.

### 방법 B: Vercel CLI로 직접 배포
```bash
npx vercel login
npx vercel
# 환경 변수 등록 후 프로덕션 배포
npx vercel --prod
```

### Vercel Environment Variables 체크리스트
*(비밀 키 값은 로컬 `.env.local` 파일에서 복사해 입력합니다.)*

| 변수명 | 설명 | 비고 |
| :--- | :--- | :--- |
| `ALLOWED_EMAIL_DOMAINS` | 가입/로그인 허용 사내 이메일 도메인 (쉼표 구분) | 예: `ateccn.co.kr` |
| `INITIAL_ADMIN_EMAILS` | 최초 가입 시 `DEPT_ADMIN`(부서 관리자) 자동 부여할 이메일 | 예: `manager@ateccn.co.kr` |
| `INITIAL_SUPER_ADMIN_EMAILS` | 최초 가입 시 `SUPER_ADMIN`(총무/재무) 자동 부여할 이메일 | 선택 사항 |
| `APP_SESSION_SECRET` | 세션 쿠키 서명 키 | `.env.local`에서 복사 |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL | Supabase에서 복사 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase `anon` 키 | Supabase에서 복사 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` 키 (서버 전용) | Supabase에서 복사 |
| `GEMINI_API_KEY` | Google AI Studio Gemini API 키 | OCR 실인식 필수 |
| `GEMINI_OCR_MODEL` | 사용할 Gemini 모델명 | 기본값 `gemini-3.5-flash-lite` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push 공개키 | `.env.local`에서 복사 |
| `VAPID_PRIVATE_KEY` | Web Push 비밀키 (서버 전용) | `.env.local`에서 복사 |
| `VAPID_SUBJECT` | 관리자 연락 이메일 (`mailto:...`) | 예: `mailto:admin@ateccn.co.kr` |

---

## 4. 배포 직후 파일럿 오픈 체크리스트

1. **헬스체크 확인**: 브라우저에서 `https://배포도메인/api/health` 접속 후 아래 항목이 모두 `true`인지 확인합니다.
   - `"storage_mode": "supabase"`
   - `"db_connected": true`
   - `"capabilities": { "supabase": true, "gemini_ocr": true, "web_push": true }`
2. **경영혁신실 5명 가입**: `/login` → `사내 이메일 가입` 탭에서 부서 `경영혁신실`을 선택해 5명 모두 가입합니다. (`INITIAL_ADMIN_EMAILS`에 지정된 담당자는 자동으로 부서 관리자가 됩니다.)
3. **초기 3개월 기준값 입력**: 부서 관리자가 `알림·설정` 화면에서 직전 3개월 카페 정산 총액을 입력합니다.
4. **스마트폰 PWA 설치 및 푸시 활성화**:
   - **Android (Chrome)**: 주소창 설치 배너 또는 메뉴 → `앱 설치` → `알림·설정`에서 `브라우저 푸시 알림 활성화`
   - **iPhone (Safari)**: 하단 `공유` 버튼 → `홈 화면에 추가` → 홈 화면 아이콘으로 실행 후 `알림·설정`에서 `브라우저 푸시 알림 활성화`
5. **실물 영수증 1건 촬영 테스트**: `[+] 촬영`에서 실제 카페 영수증을 찍어 OCR 인식, 저장, 30/60/90% 알림 및 월말 정산 화면 반영을 확인합니다.
