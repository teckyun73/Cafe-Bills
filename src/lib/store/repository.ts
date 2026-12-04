import type {
  AlertEvent,
  AuditLog,
  BaselineType,
  Department,
  DepartmentBaseline,
  MonthlySettlement,
  NotificationItem,
  PurposeTag,
  PushSubscriptionRecord,
  Receipt,
  ReceiptItem,
  ReceiptWithDetails,
  ReconcileStatus,
  ThresholdPct,
  User,
  UserRole,
} from '../types';

export interface ReceiptFilter {
  department_id?: string;
  target_month?: string;
  purpose_tag?: PurposeTag;
  reconcile_status?: ReconcileStatus;
  user_id?: string;
  search?: string;
}

export interface CreateReceiptInput {
  department_id: string;
  user_id: string;
  target_month: string;
  transacted_at: string;
  total_amount: number;
  purpose_tag: PurposeTag;
  memo: string;
  receipt_no: string | null;
  merchant_name: string | null;
  image_path: string | null;
  is_ocr_edited: boolean;
  items: Array<{
    menu_name: string;
    quantity: number;
    unit_price: number;
    subtotal_amount: number;
  }>;
}

export interface UpdateReceiptInput {
  target_month?: string;
  transacted_at?: string;
  total_amount?: number;
  purpose_tag?: PurposeTag;
  memo?: string;
  receipt_no?: string | null;
  merchant_name?: string | null;
  reconcile_status?: ReconcileStatus;
  reconcile_note?: string;
  is_ocr_edited?: boolean;
  items?: Array<{
    menu_name: string;
    quantity: number;
    unit_price: number;
    subtotal_amount: number;
  }>;
}

export interface CreateUserInput {
  department_id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
}

export interface CafeBillsRepository {
  // Departments & Users
  listDepartments(): Promise<Department[]>;
  getDepartmentById(id: string): Promise<Department | null>;
  getUserById(id: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  listUsersByDepartment(departmentId: string): Promise<User[]>;
  listAllUsers(): Promise<User[]>;
  createUser(input: CreateUserInput): Promise<User>;

  // Receipts
  listReceipts(filter: ReceiptFilter): Promise<ReceiptWithDetails[]>;
  getReceiptById(id: string): Promise<ReceiptWithDetails | null>;
  createReceipt(input: CreateReceiptInput): Promise<ReceiptWithDetails>;
  updateReceipt(id: string, input: UpdateReceiptInput): Promise<ReceiptWithDetails | null>;
  softDeleteReceipt(id: string): Promise<boolean>;
  getMonthlyReceiptTotal(departmentId: string, targetMonth: string): Promise<number>;

  // Settlements & Baselines
  getSettlement(departmentId: string, targetMonth: string): Promise<MonthlySettlement | null>;
  listSettlementsForMonth(targetMonth: string): Promise<MonthlySettlement[]>;
  upsertSettlement(data: {
    department_id: string;
    target_month: string;
    cafe_billed_amount?: number | null;
    status?: MonthlySettlement['status'];
    closed_by?: string | null;
    closed_at?: string | null;
  }): Promise<MonthlySettlement>;

  listBaselines(departmentId: string): Promise<DepartmentBaseline[]>;
  upsertBaseline(data: {
    department_id: string;
    target_month: string;
    manual_total_amount: number;
    updated_by: string | null;
  }): Promise<DepartmentBaseline>;

  // Alerts & Notifications
  listAlertEvents(departmentId: string, targetMonth: string): Promise<AlertEvent[]>;
  createAlertEventIfAbsent(data: {
    department_id: string;
    target_month: string;
    baseline_type: BaselineType;
    threshold_pct: ThresholdPct;
    baseline_amount: number;
    current_amount: number;
  }): Promise<{ created: boolean; event: AlertEvent }>;

  listNotifications(userId: string, limit?: number): Promise<NotificationItem[]>;
  countUnreadNotifications(userId: string): Promise<number>;
  createNotifications(
    items: Array<{
      user_id: string;
      alert_event_id: string | null;
      title: string;
      body: string;
      link_url: string;
    }>
  ): Promise<NotificationItem[]>;
  markNotificationsRead(userId: string, notificationIds?: string[]): Promise<void>;

  // Push Subscriptions
  listPushSubscriptionsByUsers(userIds: string[]): Promise<PushSubscriptionRecord[]>;
  upsertPushSubscription(data: {
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string;
  }): Promise<PushSubscriptionRecord>;
  deletePushSubscriptionByEndpoint(endpoint: string): Promise<void>;

  // Audit
  createAuditLog(data: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog>;
  listAuditLogs(departmentId: string, limit?: number): Promise<AuditLog[]>;

  // Image storage
  saveImage(params: {
    departmentId: string;
    targetMonth: string;
    fileName: string;
    buffer: Buffer;
    contentType: string;
  }): Promise<string>;
  getImageSignedUrl(imagePath: string): Promise<string | null>;
  readImageBuffer(imagePath: string): Promise<Buffer | null>;
}
