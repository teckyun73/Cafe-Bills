export type UserRole = 'MEMBER' | 'DEPT_ADMIN' | 'SUPER_ADMIN';

export type PurposeTag =
  | 'INTERNAL_MEETING'
  | 'EXTERNAL_GUEST'
  | 'CROSS_TEAM'
  | 'PERSONAL'
  | 'ETC';

export type ReconcileStatus = 'PENDING' | 'MATCHED' | 'DISCREPANCY';

export type SettlementStatus = 'OPEN' | 'RECONCILING' | 'CLOSED';

export type BaselineType = 'AVG_3M' | 'PREV_1M';

export type ThresholdPct = 30 | 60 | 90;

export type ThresholdStage = 'NORMAL' | 'CAUTION' | 'WARNING' | 'CRITICAL';

export const PURPOSE_TAG_LABELS: Record<PurposeTag, string> = {
  INTERNAL_MEETING: '내부 회의',
  EXTERNAL_GUEST: '외부 손님 접대',
  CROSS_TEAM: '부서 간 협업',
  PERSONAL: '개인 이용',
  ETC: '기타',
};

export const RECONCILE_STATUS_LABELS: Record<ReconcileStatus, string> = {
  PENDING: '미대조',
  MATCHED: '일치',
  DISCREPANCY: '불일치',
};

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  OPEN: '집계 중',
  RECONCILING: '대조 중',
  CLOSED: '정산 마감',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  MEMBER: '일반 구성원',
  DEPT_ADMIN: '부서 관리자',
  SUPER_ADMIN: '총무/재무 관리자',
};

export interface Department {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface User {
  id: string;
  department_id: string;
  email: string;
  name: string;
  password_hash?: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface PublicUser {
  id: string;
  department_id: string;
  department_name: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface ReceiptItem {
  id: string;
  receipt_id: string;
  menu_name: string;
  quantity: number;
  unit_price: number;
  subtotal_amount: number;
}

export interface Receipt {
  id: string;
  department_id: string;
  user_id: string;
  target_month: string; // YYYY-MM
  transacted_at: string; // ISO string
  total_amount: number;
  purpose_tag: PurposeTag;
  memo: string;
  receipt_no: string | null;
  merchant_name: string | null;
  image_path: string | null;
  reconcile_status: ReconcileStatus;
  reconcile_note: string;
  is_ocr_edited: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReceiptWithDetails extends Receipt {
  user_name: string;
  user_email: string;
  department_name: string;
  items: ReceiptItem[];
}

export interface MonthlySettlement {
  id: string;
  department_id: string;
  target_month: string;
  cafe_billed_amount: number | null;
  status: SettlementStatus;
  closed_by: string | null;
  closed_at: string | null;
  updated_at: string;
}

export interface DepartmentBaseline {
  id: string;
  department_id: string;
  target_month: string;
  manual_total_amount: number;
  updated_by: string | null;
  updated_at: string;
}

export interface AlertEvent {
  id: string;
  department_id: string;
  target_month: string;
  baseline_type: BaselineType;
  threshold_pct: ThresholdPct;
  baseline_amount: number;
  current_amount: number;
  triggered_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  alert_event_id: string | null;
  title: string;
  body: string;
  link_url: string;
  is_read: boolean;
  created_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  department_id: string | null;
  entity_type: string;
  entity_id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RECONCILE' | 'CLOSE' | 'REOPEN' | 'BASELINE';
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  reason: string;
  created_at: string;
}

export interface BaselineMetric {
  baseline_type: BaselineType;
  label: string;
  baseline_amount: number | null;
  current_amount: number;
  pct: number | null;
  remaining_amount: number | null;
  stage: ThresholdStage;
  available_months: number;
  is_provisional: boolean;
  status_note: string | null;
  triggered_thresholds: ThresholdPct[];
}

export interface PurposeBreakdown {
  purpose_tag: PurposeTag;
  label: string;
  amount: number;
  count: number;
  pct: number;
}

export interface DailyCumulativePoint {
  day: number;
  date: string;
  daily_amount: number;
  cumulative_amount: number;
}

export interface DepartmentDashboardData {
  department: Department;
  target_month: string;
  total_amount: number;
  receipt_count: number;
  settlement: MonthlySettlement | null;
  avg_3m: BaselineMetric;
  prev_1m: BaselineMetric;
  purpose_breakdown: PurposeBreakdown[];
  daily_series: DailyCumulativePoint[];
  recent_receipts: ReceiptWithDetails[];
  unread_notifications: number;
}

export interface OcrParseResult {
  transacted_at: string; // YYYY-MM-DDTHH:mm
  total_amount: number;
  merchant_name: string;
  receipt_no: string;
  items: Array<{
    menu_name: string;
    quantity: number;
    unit_price: number;
    subtotal_amount: number;
  }>;
  ocr_confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  warning: string | null;
  is_demo_fallback: boolean;
  image_path: string | null;
}

export interface DuplicateCandidate {
  id: string;
  user_name: string;
  transacted_at: string;
  total_amount: number;
  receipt_no: string | null;
  reason: string;
}
