import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AlertEvent,
  AuditLog,
  BaselineType,
  Department,
  DepartmentBaseline,
  MonthlySettlement,
  NotificationItem,
  PushSubscriptionRecord,
  ReceiptItem,
  ReceiptWithDetails,
  ThresholdPct,
  User,
} from '../types';
import type {
  CafeBillsRepository,
  CreateReceiptInput,
  CreateUserInput,
  ReceiptFilter,
  UpdateReceiptInput,
} from './repository';

const STORAGE_BUCKET = 'receipt-images';

export class SupabaseRepository implements CafeBillsRepository {
  private readonly client: SupabaseClient;

  constructor() {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
    const url = new URL(rawUrl).origin;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async listDepartments(): Promise<Department[]> {
    const { data, error } = await this.client
      .from('departments')
      .select('*')
      .eq('is_active', true)
      .order('name');
    if (error) throw error;
    return (data ?? []) as Department[];
  }

  async getDepartmentById(id: string): Promise<Department | null> {
    const { data, error } = await this.client
      .from('departments')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data as Department | null;
  }

  async getUserById(id: string): Promise<User | null> {
    const { data, error } = await this.client
      .from('users')
      .select('*')
      .eq('id', id)
      .eq('is_active', true)
      .maybeSingle();
    if (error) throw error;
    return data as User | null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    const { data, error } = await this.client
      .from('users')
      .select('*')
      .ilike('email', email.trim().toLowerCase())
      .eq('is_active', true)
      .maybeSingle();
    if (error) throw error;
    return data as User | null;
  }

  async listUsersByDepartment(departmentId: string): Promise<User[]> {
    const { data, error } = await this.client
      .from('users')
      .select('*')
      .eq('department_id', departmentId)
      .eq('is_active', true);
    if (error) throw error;
    return (data ?? []) as User[];
  }

  async listAllUsers(): Promise<User[]> {
    const { data, error } = await this.client
      .from('users')
      .select('*')
      .eq('is_active', true);
    if (error) throw error;
    return (data ?? []) as User[];
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const { data, error } = await this.client
      .from('users')
      .insert({
        department_id: input.department_id,
        email: input.email.trim().toLowerCase(),
        name: input.name.trim(),
        password_hash: input.password_hash,
        role: input.role,
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as User;
  }

  async listReceipts(filter: ReceiptFilter): Promise<ReceiptWithDetails[]> {
    let query = this.client
      .from('receipts')
      .select(
        '*, users!inner(name, email), departments!inner(name), receipt_items(*)'
      )
      .is('deleted_at', null)
      .order('transacted_at', { ascending: false });

    if (filter.department_id) query = query.eq('department_id', filter.department_id);
    if (filter.target_month) query = query.eq('target_month', filter.target_month);
    if (filter.purpose_tag) query = query.eq('purpose_tag', filter.purpose_tag);
    if (filter.reconcile_status) query = query.eq('reconcile_status', filter.reconcile_status);
    if (filter.user_id) query = query.eq('user_id', filter.user_id);

    const { data, error } = await query;
    if (error) throw error;

    let mapped = (data ?? []).map((row: Record<string, unknown>) => {
      const userObj = row.users as { name?: string; email?: string } | null;
      const deptObj = row.departments as { name?: string } | null;
      const items = (row.receipt_items as ReceiptItem[]) ?? [];
      const rest = { ...row };
      delete rest.users;
      delete rest.departments;
      delete rest.receipt_items;
      return {
        ...(rest as unknown as ReceiptWithDetails),
        user_name: userObj?.name ?? '알 수 없음',
        user_email: userObj?.email ?? '',
        department_name: deptObj?.name ?? '',
        items,
      };
    });

    if (filter.search) {
      const q = filter.search.trim().toLowerCase();
      mapped = mapped.filter(
        (r) =>
          r.memo.toLowerCase().includes(q) ||
          r.user_name.toLowerCase().includes(q) ||
          (r.receipt_no ?? '').toLowerCase().includes(q) ||
          r.items.some((i) => i.menu_name.toLowerCase().includes(q))
      );
    }

    return mapped;
  }

  async getReceiptById(id: string): Promise<ReceiptWithDetails | null> {
    const { data, error } = await this.client
      .from('receipts')
      .select(
        '*, users!inner(name, email), departments!inner(name), receipt_items(*)'
      )
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const row = data as Record<string, unknown>;
    const userObj = row.users as { name?: string; email?: string } | null;
    const deptObj = row.departments as { name?: string } | null;
    const items = (row.receipt_items as ReceiptItem[]) ?? [];
    const rest = { ...row };
    delete rest.users;
    delete rest.departments;
    delete rest.receipt_items;
    return {
      ...(rest as unknown as ReceiptWithDetails),
      user_name: userObj?.name ?? '알 수 없음',
      user_email: userObj?.email ?? '',
      department_name: deptObj?.name ?? '',
      items,
    };
  }

  async createReceipt(input: CreateReceiptInput): Promise<ReceiptWithDetails> {
    const { data: created, error } = await this.client
      .from('receipts')
      .insert({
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
        is_ocr_edited: input.is_ocr_edited,
      })
      .select('*')
      .single();
    if (error) throw error;

    if (input.items.length > 0) {
      const { error: itemErr } = await this.client.from('receipt_items').insert(
        input.items.map((i) => ({
          receipt_id: created.id,
          menu_name: i.menu_name,
          quantity: i.quantity,
          unit_price: i.unit_price,
          subtotal_amount: i.subtotal_amount,
        }))
      );
      if (itemErr) throw itemErr;
    }

    const detail = await this.getReceiptById(created.id);
    return detail!;
  }

  async updateReceipt(id: string, input: UpdateReceiptInput): Promise<ReceiptWithDetails | null> {
    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (input.target_month !== undefined) updatePayload.target_month = input.target_month;
    if (input.transacted_at !== undefined) updatePayload.transacted_at = input.transacted_at;
    if (input.total_amount !== undefined) updatePayload.total_amount = input.total_amount;
    if (input.purpose_tag !== undefined) updatePayload.purpose_tag = input.purpose_tag;
    if (input.memo !== undefined) updatePayload.memo = input.memo;
    if (input.receipt_no !== undefined) updatePayload.receipt_no = input.receipt_no;
    if (input.merchant_name !== undefined) updatePayload.merchant_name = input.merchant_name;
    if (input.reconcile_status !== undefined) updatePayload.reconcile_status = input.reconcile_status;
    if (input.reconcile_note !== undefined) updatePayload.reconcile_note = input.reconcile_note;
    if (input.is_ocr_edited !== undefined) updatePayload.is_ocr_edited = input.is_ocr_edited;

    const { error } = await this.client
      .from('receipts')
      .update(updatePayload)
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;

    if (input.items) {
      await this.client.from('receipt_items').delete().eq('receipt_id', id);
      if (input.items.length > 0) {
        await this.client.from('receipt_items').insert(
          input.items.map((i) => ({
            receipt_id: id,
            menu_name: i.menu_name,
            quantity: i.quantity,
            unit_price: i.unit_price,
            subtotal_amount: i.subtotal_amount,
          }))
        );
      }
    }

    return this.getReceiptById(id);
  }

  async softDeleteReceipt(id: string): Promise<boolean> {
    const { error } = await this.client
      .from('receipts')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null);
    if (error) throw error;
    return true;
  }

  async getMonthlyReceiptTotal(departmentId: string, targetMonth: string): Promise<number> {
    const { data, error } = await this.client
      .from('receipts')
      .select('total_amount')
      .eq('department_id', departmentId)
      .eq('target_month', targetMonth)
      .is('deleted_at', null);
    if (error) throw error;
    return (data ?? []).reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
  }

  async getSettlement(departmentId: string, targetMonth: string): Promise<MonthlySettlement | null> {
    const { data, error } = await this.client
      .from('monthly_settlements')
      .select('*')
      .eq('department_id', departmentId)
      .eq('target_month', targetMonth)
      .maybeSingle();
    if (error) throw error;
    return data as MonthlySettlement | null;
  }

  async listSettlementsForMonth(targetMonth: string): Promise<MonthlySettlement[]> {
    const { data, error } = await this.client
      .from('monthly_settlements')
      .select('*')
      .eq('target_month', targetMonth);
    if (error) throw error;
    return (data ?? []) as MonthlySettlement[];
  }

  async upsertSettlement(data: {
    department_id: string;
    target_month: string;
    cafe_billed_amount?: number | null;
    status?: MonthlySettlement['status'];
    closed_by?: string | null;
    closed_at?: string | null;
  }): Promise<MonthlySettlement> {
    const payload: Record<string, unknown> = {
      department_id: data.department_id,
      target_month: data.target_month,
      updated_at: new Date().toISOString(),
    };
    if (data.cafe_billed_amount !== undefined) payload.cafe_billed_amount = data.cafe_billed_amount;
    if (data.status !== undefined) payload.status = data.status;
    if (data.closed_by !== undefined) payload.closed_by = data.closed_by;
    if (data.closed_at !== undefined) payload.closed_at = data.closed_at;

    const { data: row, error } = await this.client
      .from('monthly_settlements')
      .upsert(payload, { onConflict: 'department_id,target_month' })
      .select('*')
      .single();
    if (error) throw error;
    return row as MonthlySettlement;
  }

  async listBaselines(departmentId: string): Promise<DepartmentBaseline[]> {
    const { data, error } = await this.client
      .from('department_baselines')
      .select('*')
      .eq('department_id', departmentId)
      .order('target_month', { ascending: false });
    if (error) throw error;
    return (data ?? []) as DepartmentBaseline[];
  }

  async upsertBaseline(data: {
    department_id: string;
    target_month: string;
    manual_total_amount: number;
    updated_by: string | null;
  }): Promise<DepartmentBaseline> {
    const { data: row, error } = await this.client
      .from('department_baselines')
      .upsert(
        {
          department_id: data.department_id,
          target_month: data.target_month,
          manual_total_amount: data.manual_total_amount,
          updated_by: data.updated_by,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'department_id,target_month' }
      )
      .select('*')
      .single();
    if (error) throw error;
    return row as DepartmentBaseline;
  }

  async listAlertEvents(departmentId: string, targetMonth: string): Promise<AlertEvent[]> {
    const { data, error } = await this.client
      .from('alert_events')
      .select('*')
      .eq('department_id', departmentId)
      .eq('target_month', targetMonth);
    if (error) throw error;
    return (data ?? []) as AlertEvent[];
  }

  async createAlertEventIfAbsent(data: {
    department_id: string;
    target_month: string;
    baseline_type: BaselineType;
    threshold_pct: ThresholdPct;
    baseline_amount: number;
    current_amount: number;
  }): Promise<{ created: boolean; event: AlertEvent }> {
    const { data: existing } = await this.client
      .from('alert_events')
      .select('*')
      .eq('department_id', data.department_id)
      .eq('target_month', data.target_month)
      .eq('baseline_type', data.baseline_type)
      .eq('threshold_pct', data.threshold_pct)
      .maybeSingle();

    if (existing) {
      return { created: false, event: existing as AlertEvent };
    }

    const { data: inserted, error } = await this.client
      .from('alert_events')
      .insert(data)
      .select('*')
      .single();

    if (error) {
      // Handle race condition unique violation gracefully
      const { data: retry } = await this.client
        .from('alert_events')
        .select('*')
        .eq('department_id', data.department_id)
        .eq('target_month', data.target_month)
        .eq('baseline_type', data.baseline_type)
        .eq('threshold_pct', data.threshold_pct)
        .single();
      return { created: false, event: retry as AlertEvent };
    }
    return { created: true, event: inserted as AlertEvent };
  }

  async listNotifications(userId: string, limit = 50): Promise<NotificationItem[]> {
    const { data, error } = await this.client
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as NotificationItem[];
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    const { count, error } = await this.client
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false);
    if (error) throw error;
    return count ?? 0;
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
    if (items.length === 0) return [];
    const { data, error } = await this.client
      .from('notifications')
      .insert(items)
      .select('*');
    if (error) throw error;
    return (data ?? []) as NotificationItem[];
  }

  async markNotificationsRead(userId: string, notificationIds?: string[]): Promise<void> {
    let query = this.client
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId);
    if (notificationIds && notificationIds.length > 0) {
      query = query.in('id', notificationIds);
    }
    const { error } = await query;
    if (error) throw error;
  }

  async listPushSubscriptionsByUsers(userIds: string[]): Promise<PushSubscriptionRecord[]> {
    if (userIds.length === 0) return [];
    const { data, error } = await this.client
      .from('push_subscriptions')
      .select('*')
      .in('user_id', userIds);
    if (error) throw error;
    return (data ?? []) as PushSubscriptionRecord[];
  }

  async upsertPushSubscription(data: {
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string;
  }): Promise<PushSubscriptionRecord> {
    const { data: row, error } = await this.client
      .from('push_subscriptions')
      .upsert(data, { onConflict: 'endpoint' })
      .select('*')
      .single();
    if (error) throw error;
    return row as PushSubscriptionRecord;
  }

  async deletePushSubscriptionByEndpoint(endpoint: string): Promise<void> {
    await this.client.from('push_subscriptions').delete().eq('endpoint', endpoint);
  }

  async createAuditLog(data: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    const { data: row, error } = await this.client
      .from('audit_logs')
      .insert(data)
      .select('*')
      .single();
    if (error) throw error;
    return row as AuditLog;
  }

  async listAuditLogs(departmentId: string, limit = 50): Promise<AuditLog[]> {
    const { data, error } = await this.client
      .from('audit_logs')
      .select('*')
      .eq('department_id', departmentId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as AuditLog[];
  }

  async saveImage(params: {
    departmentId: string;
    targetMonth: string;
    fileName: string;
    buffer: Buffer;
    contentType: string;
  }): Promise<string> {
    const pathKey = `${params.departmentId}/${params.targetMonth}/${params.fileName}`;
    const { error } = await this.client.storage
      .from(STORAGE_BUCKET)
      .upload(pathKey, params.buffer, {
        contentType: params.contentType,
        upsert: true,
      });
    if (error) throw error;
    return pathKey;
  }

  async getImageSignedUrl(imagePath: string): Promise<string | null> {
    const { data, error } = await this.client.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(imagePath, 300);
    if (error) return null;
    return data.signedUrl;
  }

  async readImageBuffer(imagePath: string): Promise<Buffer | null> {
    const { data, error } = await this.client.storage
      .from(STORAGE_BUCKET)
      .download(imagePath);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
}
