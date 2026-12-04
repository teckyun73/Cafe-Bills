import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { hashPassword } from '../password';
import type {
  AlertEvent,
  AuditLog,
  BaselineType,
  Department,
  DepartmentBaseline,
  MonthlySettlement,
  NotificationItem,
  PushSubscriptionRecord,
  Receipt,
  ReceiptItem,
  ReceiptWithDetails,
  ThresholdPct,
  User,
} from '../types';
import { getKstMonth, kstInputToIso, shiftMonth } from '../utils';
import type {
  CafeBillsRepository,
  CreateReceiptInput,
  CreateUserInput,
  ReceiptFilter,
  UpdateReceiptInput,
} from './repository';

interface LocalDbSchema {
  departments: Department[];
  users: User[];
  receipts: Receipt[];
  receipt_items: ReceiptItem[];
  monthly_settlements: MonthlySettlement[];
  department_baselines: DepartmentBaseline[];
  alert_events: AlertEvent[];
  notifications: NotificationItem[];
  push_subscriptions: PushSubscriptionRecord[];
  audit_logs: AuditLog[];
}

function buildSampleReceiptSvg(params: {
  receiptNo: string;
  dateStr: string;
  items: Array<{ name: string; qty: number; price: number }>;
  total: number;
}): Buffer {
  const rows = params.items
    .map(
      (item, idx) =>
        `<text x="24" y="${175 + idx * 24}" font-size="13" fill="#292524">${item.name} x${item.qty}</text>
         <text x="296" y="${175 + idx * 24}" font-size="13" text-anchor="end" fill="#292524">${(item.qty * item.price).toLocaleString('ko-KR')}원</text>`
    )
    .join('\n');

  const bottomY = 195 + params.items.length * 24;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="${bottomY + 95}" viewBox="0 0 320 ${bottomY + 95}">
  <rect width="320" height="${bottomY + 95}" fill="#FFFDF9" stroke="#E7E5E4" stroke-width="2"/>
  <text x="160" y="38" font-size="17" font-weight="bold" text-anchor="middle" fill="#1C1917">사내 라운지 카페 POS</text>
  <text x="160" y="60" font-size="11" text-anchor="middle" fill="#78716C">외상(부서장부) 매출전표</text>
  <line x1="20" y1="76" x2="300" y2="76" stroke="#D6D3D1" stroke-dasharray="4 4"/>
  <text x="24" y="100" font-size="12" fill="#57534E">거래일시: ${params.dateStr}</text>
  <text x="24" y="120" font-size="12" fill="#57534E">영수증번호: ${params.receiptNo}</text>
  <line x1="20" y1="138" x2="300" y2="138" stroke="#D6D3D1" stroke-dasharray="4 4"/>
  ${rows}
  <line x1="20" y1="${bottomY}" x2="300" y2="${bottomY}" stroke="#1C1917" stroke-width="1.5"/>
  <text x="24" y="${bottomY + 30}" font-size="15" font-weight="bold" fill="#1C1917">합계 금액</text>
  <text x="296" y="${bottomY + 30}" font-size="16" font-weight="bold" text-anchor="end" fill="#B45309">${params.total.toLocaleString('ko-KR')}원</text>
  <text x="160" y="${bottomY + 66}" font-size="11" text-anchor="middle" fill="#78716C">경영혁신실 외상 정산용 증빙</text>
</svg>`;
  return Buffer.from(svg, 'utf-8');
}

export class LocalFileRepository implements CafeBillsRepository {
  private readonly baseDir: string;
  private readonly dbPath: string;
  private readonly uploadsDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || path.join(process.cwd(), '.local-data');
    this.dbPath = path.join(this.baseDir, 'db.json');
    this.uploadsDir = path.join(this.baseDir, 'uploads');
  }

  private ensureInitialized(): LocalDbSchema {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
    if (!fs.existsSync(this.dbPath)) {
      const seeded = this.createSeedData();
      this.writeDb(seeded);
      return seeded;
    }
    const raw = fs.readFileSync(this.dbPath, 'utf-8');
    return JSON.parse(raw) as LocalDbSchema;
  }

  private writeDb(db: LocalDbSchema): void {
    const tmpPath = `${this.dbPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  private createSeedData(): LocalDbSchema {
    const nowIso = new Date().toISOString();
    const currentMonth = getKstMonth();
    const m1 = shiftMonth(currentMonth, -1);
    const m2 = shiftMonth(currentMonth, -2);
    const m3 = shiftMonth(currentMonth, -3);

    const deptMgmtId = '11111111-1111-4111-8111-111111111101';
    const deptGaId = '11111111-1111-4111-8111-111111111102';
    const deptDevId = '11111111-1111-4111-8111-111111111103';

    const departments: Department[] = [
      { id: deptMgmtId, code: 'MGMT_INNOV', name: '경영혁신실', is_active: true, created_at: nowIso },
      { id: deptGaId, code: 'GENERAL_AFFAIRS', name: '총무팀', is_active: true, created_at: nowIso },
      { id: deptDevId, code: 'PRODUCT_DEV', name: '서비스개발팀', is_active: true, created_at: nowIso },
    ];

    const defaultPwHash = hashPassword('password1234');
    const users: User[] = [
      {
        id: '22222222-2222-4222-8222-222222222201',
        department_id: deptMgmtId,
        email: 'kim.admin@company.com',
        name: '김혁신',
        password_hash: defaultPwHash,
        role: 'DEPT_ADMIN',
        is_active: true,
        created_at: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        department_id: deptMgmtId,
        email: 'lee.plan@company.com',
        name: '이기획',
        password_hash: defaultPwHash,
        role: 'MEMBER',
        is_active: true,
        created_at: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222203',
        department_id: deptMgmtId,
        email: 'park.strategy@company.com',
        name: '박전략',
        password_hash: defaultPwHash,
        role: 'MEMBER',
        is_active: true,
        created_at: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222204',
        department_id: deptMgmtId,
        email: 'choi.data@company.com',
        name: '최분석',
        password_hash: defaultPwHash,
        role: 'MEMBER',
        is_active: true,
        created_at: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222205',
        department_id: deptMgmtId,
        email: 'jung.ops@company.com',
        name: '정운영',
        password_hash: defaultPwHash,
        role: 'MEMBER',
        is_active: true,
        created_at: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222206',
        department_id: deptGaId,
        email: 'han.ga@company.com',
        name: '한총무',
        password_hash: defaultPwHash,
        role: 'SUPER_ADMIN',
        is_active: true,
        created_at: nowIso,
      },
      {
        id: '22222222-2222-4222-8222-222222222207',
        department_id: deptDevId,
        email: 'oh.dev@company.com',
        name: '오개발',
        password_hash: defaultPwHash,
        role: 'DEPT_ADMIN',
        is_active: true,
        created_at: nowIso,
      },
    ];

    // 과거 3개월 기준값 (경영혁신실 평균 500,000원 / 전월 500,000원)
    const department_baselines: DepartmentBaseline[] = [
      {
        id: crypto.randomUUID(),
        department_id: deptMgmtId,
        target_month: m3,
        manual_total_amount: 480000,
        updated_by: users[0].id,
        updated_at: nowIso,
      },
      {
        id: crypto.randomUUID(),
        department_id: deptMgmtId,
        target_month: m2,
        manual_total_amount: 520000,
        updated_by: users[0].id,
        updated_at: nowIso,
      },
      {
        id: crypto.randomUUID(),
        department_id: deptMgmtId,
        target_month: m1,
        manual_total_amount: 500000,
        updated_by: users[0].id,
        updated_at: nowIso,
      },
      {
        id: crypto.randomUUID(),
        department_id: deptDevId,
        target_month: m1,
        manual_total_amount: 650000,
        updated_by: users[6].id,
        updated_at: nowIso,
      },
    ];

    const sampleDefs = [
      {
        id: '33333333-3333-4333-8333-333333333301',
        deptId: deptMgmtId,
        userId: users[1].id,
        day: '01',
        time: '09:35',
        purpose: 'INTERNAL_MEETING' as const,
        memo: '월간 KPI 점검 티타임',
        receiptNo: 'POS-2026-1001',
        status: 'MATCHED' as const,
        items: [
          { menu_name: '아이스 아메리카노', quantity: 3, unit_price: 4500 },
          { menu_name: '카페라떼', quantity: 2, unit_price: 5000 },
        ],
      },
      {
        id: '33333333-3333-4333-8333-333333333302',
        deptId: deptMgmtId,
        userId: users[2].id,
        day: '02',
        time: '14:10',
        purpose: 'EXTERNAL_GUEST' as const,
        memo: '외부 컨설팅 파트너 미팅',
        receiptNo: 'POS-2026-1018',
        status: 'MATCHED' as const,
        items: [
          { menu_name: '아이스 바닐라라떼', quantity: 4, unit_price: 5500 },
          { menu_name: '플레인 스콘', quantity: 2, unit_price: 4500 },
        ],
      },
      {
        id: '33333333-3333-4333-8333-333333333303',
        deptId: deptMgmtId,
        userId: users[0].id,
        day: '03',
        time: '10:25',
        purpose: 'CROSS_TEAM' as const,
        memo: '총무팀 예산 협의',
        receiptNo: 'POS-2026-1042',
        status: 'PENDING' as const,
        items: [
          { menu_name: '콜드브루', quantity: 4, unit_price: 5000 },
          { menu_name: '허니자몽블랙티', quantity: 2, unit_price: 5500 },
        ],
      },
      {
        id: '33333333-3333-4333-8333-333333333304',
        deptId: deptMgmtId,
        userId: users[3].id,
        day: '04',
        time: '09:15',
        purpose: 'INTERNAL_MEETING' as const,
        memo: '데이터 분석 주간 스크럼',
        receiptNo: 'POS-2026-1065',
        status: 'PENDING' as const,
        items: [
          { menu_name: '따뜻한 아메리카노', quantity: 5, unit_price: 4500 },
          { menu_name: '카모마일 티', quantity: 1, unit_price: 5000 },
        ],
      },
      {
        id: '33333333-3333-4333-8333-333333333305',
        deptId: deptDevId,
        userId: users[6].id,
        day: '03',
        time: '15:30',
        purpose: 'INTERNAL_MEETING' as const,
        memo: '스프린트 리뷰 다과',
        receiptNo: 'POS-2026-1051',
        status: 'PENDING' as const,
        items: [
          { menu_name: '아이스 아메리카노', quantity: 10, unit_price: 4500 },
          { menu_name: '초코 크루아상', quantity: 6, unit_price: 4500 },
        ],
      },
    ];

    const receipts: Receipt[] = [];
    const receipt_items: ReceiptItem[] = [];

    for (const def of sampleDefs) {
      const total = def.items.reduce((acc, i) => acc + i.quantity * i.unit_price, 0);
      const dateStr = `${currentMonth}-${def.day} ${def.time}`;
      const transactedIso = kstInputToIso(`${currentMonth}-${def.day}T${def.time}`);
      const fileName = `seed-${def.id.slice(-4)}.svg`;
      const relPath = `${def.deptId}/${currentMonth}/${fileName}`;
      const fullPath = path.join(this.uploadsDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(
        fullPath,
        buildSampleReceiptSvg({
          receiptNo: def.receiptNo,
          dateStr,
          items: def.items.map((i) => ({ name: i.menu_name, qty: i.quantity, price: i.unit_price })),
          total,
        })
      );

      receipts.push({
        id: def.id,
        department_id: def.deptId,
        user_id: def.userId,
        target_month: currentMonth,
        transacted_at: transactedIso,
        total_amount: total,
        purpose_tag: def.purpose,
        memo: def.memo,
        receipt_no: def.receiptNo,
        merchant_name: '사내 라운지 카페',
        image_path: relPath,
        reconcile_status: def.status,
        reconcile_note: '',
        is_ocr_edited: false,
        deleted_at: null,
        created_at: transactedIso,
        updated_at: transactedIso,
      });

      for (const item of def.items) {
        receipt_items.push({
          id: crypto.randomUUID(),
          receipt_id: def.id,
          menu_name: item.menu_name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          subtotal_amount: item.quantity * item.unit_price,
        });
      }
    }

    const notifications: NotificationItem[] = users
      .filter((u) => u.department_id === deptMgmtId)
      .map((u) => ({
        id: crypto.randomUUID(),
        user_id: u.id,
        alert_event_id: null,
        title: '[경영혁신실] 카페 장부 파일럿이 시작되었습니다',
        body: '영수증을 촬영해 등록하면 3개월 평균·전월 대비 30/60/90% 도달 시 즉시 알림이 발송됩니다.',
        link_url: '/',
        is_read: false,
        created_at: nowIso,
      }));

    return {
      departments,
      users,
      receipts,
      receipt_items,
      monthly_settlements: [
        {
          id: crypto.randomUUID(),
          department_id: deptMgmtId,
          target_month: currentMonth,
          cafe_billed_amount: null,
          status: 'OPEN',
          closed_by: null,
          closed_at: null,
          updated_at: nowIso,
        },
      ],
      department_baselines,
      alert_events: [],
      notifications,
      push_subscriptions: [],
      audit_logs: [],
    };
  }

  private hydrateReceipts(db: LocalDbSchema, list: Receipt[]): ReceiptWithDetails[] {
    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const deptMap = new Map(db.departments.map((d) => [d.id, d]));
    const itemsMap = new Map<string, ReceiptItem[]>();
    for (const item of db.receipt_items) {
      const arr = itemsMap.get(item.receipt_id) ?? [];
      arr.push(item);
      itemsMap.set(item.receipt_id, arr);
    }

    return list.map((r) => {
      const user = userMap.get(r.user_id);
      const dept = deptMap.get(r.department_id);
      return {
        ...r,
        user_name: user?.name ?? '알 수 없음',
        user_email: user?.email ?? '',
        department_name: dept?.name ?? '미지정',
        items: itemsMap.get(r.id) ?? [],
      };
    });
  }

  async listDepartments(): Promise<Department[]> {
    const db = this.ensureInitialized();
    return db.departments.filter((d) => d.is_active);
  }

  async getDepartmentById(id: string): Promise<Department | null> {
    const db = this.ensureInitialized();
    return db.departments.find((d) => d.id === id) ?? null;
  }

  async getUserById(id: string): Promise<User | null> {
    const db = this.ensureInitialized();
    return db.users.find((u) => u.id === id && u.is_active) ?? null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const db = this.ensureInitialized();
    const norm = email.trim().toLowerCase();
    return db.users.find((u) => u.email.toLowerCase() === norm && u.is_active) ?? null;
  }

  async listUsersByDepartment(departmentId: string): Promise<User[]> {
    const db = this.ensureInitialized();
    return db.users.filter((u) => u.department_id === departmentId && u.is_active);
  }

  async listAllUsers(): Promise<User[]> {
    const db = this.ensureInitialized();
    return db.users.filter((u) => u.is_active);
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const db = this.ensureInitialized();
    const user: User = {
      id: crypto.randomUUID(),
      department_id: input.department_id,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      password_hash: input.password_hash,
      role: input.role,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.users.push(user);
    this.writeDb(db);
    return user;
  }

  async listReceipts(filter: ReceiptFilter): Promise<ReceiptWithDetails[]> {
    const db = this.ensureInitialized();
    let list = db.receipts.filter((r) => r.deleted_at === null);

    if (filter.department_id) {
      list = list.filter((r) => r.department_id === filter.department_id);
    }
    if (filter.target_month) {
      list = list.filter((r) => r.target_month === filter.target_month);
    }
    if (filter.purpose_tag) {
      list = list.filter((r) => r.purpose_tag === filter.purpose_tag);
    }
    if (filter.reconcile_status) {
      list = list.filter((r) => r.reconcile_status === filter.reconcile_status);
    }
    if (filter.user_id) {
      list = list.filter((r) => r.user_id === filter.user_id);
    }

    let hydrated = this.hydrateReceipts(db, list);

    if (filter.search) {
      const q = filter.search.trim().toLowerCase();
      hydrated = hydrated.filter((r) => {
        const inMemo = r.memo.toLowerCase().includes(q);
        const inUser = r.user_name.toLowerCase().includes(q);
        const inNo = (r.receipt_no ?? '').toLowerCase().includes(q);
        const inItems = r.items.some((i) => i.menu_name.toLowerCase().includes(q));
        return inMemo || inUser || inNo || inItems;
      });
    }

    return hydrated.sort((a, b) => b.transacted_at.localeCompare(a.transacted_at));
  }

  async getReceiptById(id: string): Promise<ReceiptWithDetails | null> {
    const db = this.ensureInitialized();
    const found = db.receipts.find((r) => r.id === id && r.deleted_at === null);
    if (!found) return null;
    return this.hydrateReceipts(db, [found])[0];
  }

  async createReceipt(input: CreateReceiptInput): Promise<ReceiptWithDetails> {
    const db = this.ensureInitialized();
    const nowIso = new Date().toISOString();
    const receiptId = crypto.randomUUID();
    const newReceipt: Receipt = {
      id: receiptId,
      department_id: input.department_id,
      user_id: input.user_id,
      target_month: input.target_month,
      transacted_at: input.transacted_at,
      total_amount: input.total_amount,
      purpose_tag: input.purpose_tag,
      memo: input.memo,
      receipt_no: input.receipt_no,
      merchant_name: input.merchant_name,
      image_path: input.image_path,
      reconcile_status: 'PENDING',
      reconcile_note: '',
      is_ocr_edited: input.is_ocr_edited,
      deleted_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    db.receipts.push(newReceipt);
    for (const item of input.items) {
      db.receipt_items.push({
        id: crypto.randomUUID(),
        receipt_id: receiptId,
        menu_name: item.menu_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        subtotal_amount: item.subtotal_amount,
      });
    }
    this.writeDb(db);
    return this.hydrateReceipts(db, [newReceipt])[0];
  }

  async updateReceipt(id: string, input: UpdateReceiptInput): Promise<ReceiptWithDetails | null> {
    const db = this.ensureInitialized();
    const idx = db.receipts.findIndex((r) => r.id === id && r.deleted_at === null);
    if (idx === -1) return null;

    const existing = db.receipts[idx];
    const updated: Receipt = {
      ...existing,
      target_month: input.target_month ?? existing.target_month,
      transacted_at: input.transacted_at ?? existing.transacted_at,
      total_amount: input.total_amount ?? existing.total_amount,
      purpose_tag: input.purpose_tag ?? existing.purpose_tag,
      memo: input.memo ?? existing.memo,
      receipt_no: input.receipt_no !== undefined ? input.receipt_no : existing.receipt_no,
      merchant_name: input.merchant_name !== undefined ? input.merchant_name : existing.merchant_name,
      reconcile_status: input.reconcile_status ?? existing.reconcile_status,
      reconcile_note: input.reconcile_note ?? existing.reconcile_note,
      is_ocr_edited: input.is_ocr_edited ?? existing.is_ocr_edited,
      updated_at: new Date().toISOString(),
    };
    db.receipts[idx] = updated;

    if (input.items) {
      db.receipt_items = db.receipt_items.filter((i) => i.receipt_id !== id);
      for (const item of input.items) {
        db.receipt_items.push({
          id: crypto.randomUUID(),
          receipt_id: id,
          menu_name: item.menu_name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          subtotal_amount: item.subtotal_amount,
        });
      }
    }

    this.writeDb(db);
    return this.hydrateReceipts(db, [updated])[0];
  }

  async softDeleteReceipt(id: string): Promise<boolean> {
    const db = this.ensureInitialized();
    const idx = db.receipts.findIndex((r) => r.id === id && r.deleted_at === null);
    if (idx === -1) return false;
    db.receipts[idx] = {
      ...db.receipts[idx],
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    this.writeDb(db);
    return true;
  }

  async getMonthlyReceiptTotal(departmentId: string, targetMonth: string): Promise<number> {
    const db = this.ensureInitialized();
    return db.receipts
      .filter(
        (r) =>
          r.deleted_at === null &&
          r.department_id === departmentId &&
          r.target_month === targetMonth
      )
      .reduce((sum, r) => sum + r.total_amount, 0);
  }

  async getSettlement(departmentId: string, targetMonth: string): Promise<MonthlySettlement | null> {
    const db = this.ensureInitialized();
    return (
      db.monthly_settlements.find(
        (s) => s.department_id === departmentId && s.target_month === targetMonth
      ) ?? null
    );
  }

  async listSettlementsForMonth(targetMonth: string): Promise<MonthlySettlement[]> {
    const db = this.ensureInitialized();
    return db.monthly_settlements.filter((s) => s.target_month === targetMonth);
  }

  async upsertSettlement(data: {
    department_id: string;
    target_month: string;
    cafe_billed_amount?: number | null;
    status?: MonthlySettlement['status'];
    closed_by?: string | null;
    closed_at?: string | null;
  }): Promise<MonthlySettlement> {
    const db = this.ensureInitialized();
    const idx = db.monthly_settlements.findIndex(
      (s) => s.department_id === data.department_id && s.target_month === data.target_month
    );
    const nowIso = new Date().toISOString();

    if (idx === -1) {
      const created: MonthlySettlement = {
        id: crypto.randomUUID(),
        department_id: data.department_id,
        target_month: data.target_month,
        cafe_billed_amount: data.cafe_billed_amount ?? null,
        status: data.status ?? 'OPEN',
        closed_by: data.closed_by ?? null,
        closed_at: data.closed_at ?? null,
        updated_at: nowIso,
      };
      db.monthly_settlements.push(created);
      this.writeDb(db);
      return created;
    }

    const existing = db.monthly_settlements[idx];
    const updated: MonthlySettlement = {
      ...existing,
      cafe_billed_amount:
        data.cafe_billed_amount !== undefined
          ? data.cafe_billed_amount
          : existing.cafe_billed_amount,
      status: data.status ?? existing.status,
      closed_by: data.closed_by !== undefined ? data.closed_by : existing.closed_by,
      closed_at: data.closed_at !== undefined ? data.closed_at : existing.closed_at,
      updated_at: nowIso,
    };
    db.monthly_settlements[idx] = updated;
    this.writeDb(db);
    return updated;
  }

  async listBaselines(departmentId: string): Promise<DepartmentBaseline[]> {
    const db = this.ensureInitialized();
    return db.department_baselines
      .filter((b) => b.department_id === departmentId)
      .sort((a, b) => b.target_month.localeCompare(a.target_month));
  }

  async upsertBaseline(data: {
    department_id: string;
    target_month: string;
    manual_total_amount: number;
    updated_by: string | null;
  }): Promise<DepartmentBaseline> {
    const db = this.ensureInitialized();
    const idx = db.department_baselines.findIndex(
      (b) => b.department_id === data.department_id && b.target_month === data.target_month
    );
    const nowIso = new Date().toISOString();

    if (idx === -1) {
      const created: DepartmentBaseline = {
        id: crypto.randomUUID(),
        department_id: data.department_id,
        target_month: data.target_month,
        manual_total_amount: data.manual_total_amount,
        updated_by: data.updated_by,
        updated_at: nowIso,
      };
      db.department_baselines.push(created);
      this.writeDb(db);
      return created;
    }

    const updated: DepartmentBaseline = {
      ...db.department_baselines[idx],
      manual_total_amount: data.manual_total_amount,
      updated_by: data.updated_by,
      updated_at: nowIso,
    };
    db.department_baselines[idx] = updated;
    this.writeDb(db);
    return updated;
  }

  async listAlertEvents(departmentId: string, targetMonth: string): Promise<AlertEvent[]> {
    const db = this.ensureInitialized();
    return db.alert_events.filter(
      (e) => e.department_id === departmentId && e.target_month === targetMonth
    );
  }

  async createAlertEventIfAbsent(data: {
    department_id: string;
    target_month: string;
    baseline_type: BaselineType;
    threshold_pct: ThresholdPct;
    baseline_amount: number;
    current_amount: number;
  }): Promise<{ created: boolean; event: AlertEvent }> {
    const db = this.ensureInitialized();
    const existing = db.alert_events.find(
      (e) =>
        e.department_id === data.department_id &&
        e.target_month === data.target_month &&
        e.baseline_type === data.baseline_type &&
        e.threshold_pct === data.threshold_pct
    );
    if (existing) {
      return { created: false, event: existing };
    }
    const created: AlertEvent = {
      id: crypto.randomUUID(),
      department_id: data.department_id,
      target_month: data.target_month,
      baseline_type: data.baseline_type,
      threshold_pct: data.threshold_pct,
      baseline_amount: data.baseline_amount,
      current_amount: data.current_amount,
      triggered_at: new Date().toISOString(),
    };
    db.alert_events.push(created);
    this.writeDb(db);
    return { created: true, event: created };
  }

  async listNotifications(userId: string, limit = 50): Promise<NotificationItem[]> {
    const db = this.ensureInitialized();
    return db.notifications
      .filter((n) => n.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    const db = this.ensureInitialized();
    return db.notifications.filter((n) => n.user_id === userId && !n.is_read).length;
  }

  async createNotifications(
    items: Array<{
      user_id: string;
      alert_event_id: string | null;
      title: string;
      body: string;
      link_url: string;
    }>
  ): Promise<NotificationItem[]> {
    const db = this.ensureInitialized();
    const nowIso = new Date().toISOString();
    const created: NotificationItem[] = items.map((item) => ({
      id: crypto.randomUUID(),
      user_id: item.user_id,
      alert_event_id: item.alert_event_id,
      title: item.title,
      body: item.body,
      link_url: item.link_url,
      is_read: false,
      created_at: nowIso,
    }));
    db.notifications.push(...created);
    this.writeDb(db);
    return created;
  }

  async markNotificationsRead(userId: string, notificationIds?: string[]): Promise<void> {
    const db = this.ensureInitialized();
    const idSet = notificationIds ? new Set(notificationIds) : null;
    db.notifications = db.notifications.map((n) => {
      if (n.user_id !== userId) return n;
      if (!idSet || idSet.has(n.id)) {
        return { ...n, is_read: true };
      }
      return n;
    });
    this.writeDb(db);
  }

  async listPushSubscriptionsByUsers(userIds: string[]): Promise<PushSubscriptionRecord[]> {
    const db = this.ensureInitialized();
    const set = new Set(userIds);
    return db.push_subscriptions.filter((s) => set.has(s.user_id));
  }

  async upsertPushSubscription(data: {
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string;
  }): Promise<PushSubscriptionRecord> {
    const db = this.ensureInitialized();
    const idx = db.push_subscriptions.findIndex((s) => s.endpoint === data.endpoint);
    if (idx !== -1) {
      const updated: PushSubscriptionRecord = {
        ...db.push_subscriptions[idx],
        user_id: data.user_id,
        p256dh: data.p256dh,
        auth: data.auth,
        user_agent: data.user_agent,
      };
      db.push_subscriptions[idx] = updated;
      this.writeDb(db);
      return updated;
    }
    const created: PushSubscriptionRecord = {
      id: crypto.randomUUID(),
      user_id: data.user_id,
      endpoint: data.endpoint,
      p256dh: data.p256dh,
      auth: data.auth,
      user_agent: data.user_agent,
      created_at: new Date().toISOString(),
    };
    db.push_subscriptions.push(created);
    this.writeDb(db);
    return created;
  }

  async deletePushSubscriptionByEndpoint(endpoint: string): Promise<void> {
    const db = this.ensureInitialized();
    db.push_subscriptions = db.push_subscriptions.filter((s) => s.endpoint !== endpoint);
    this.writeDb(db);
  }

  async createAuditLog(data: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    const db = this.ensureInitialized();
    const log: AuditLog = {
      ...data,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    db.audit_logs.push(log);
    this.writeDb(db);
    return log;
  }

  async listAuditLogs(departmentId: string, limit = 50): Promise<AuditLog[]> {
    const db = this.ensureInitialized();
    return db.audit_logs
      .filter((l) => l.department_id === departmentId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async saveImage(params: {
    departmentId: string;
    targetMonth: string;
    fileName: string;
    buffer: Buffer;
  }): Promise<string> {
    this.ensureInitialized();
    const relPath = `${params.departmentId}/${params.targetMonth}/${params.fileName}`;
    const fullPath = path.join(this.uploadsDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, params.buffer);
    return relPath;
  }

  async getImageSignedUrl(imagePath: string): Promise<string | null> {
    const fullPath = path.join(this.uploadsDir, imagePath);
    if (!fs.existsSync(fullPath)) return null;
    const encoded = encodeURIComponent(imagePath);
    return `/api/local-images?path=${encoded}`;
  }

  async readImageBuffer(imagePath: string): Promise<Buffer | null> {
    const resolvedBase = path.resolve(this.uploadsDir);
    const resolvedTarget = path.resolve(this.uploadsDir, imagePath);
    if (!resolvedTarget.startsWith(resolvedBase)) return null;
    if (!fs.existsSync(resolvedTarget)) return null;
    return fs.readFileSync(resolvedTarget);
  }
}
