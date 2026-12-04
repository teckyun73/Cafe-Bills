'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Image as ImageIcon,
  Lock,
  Save,
  Trash2,
} from 'lucide-react';
import { MobileShell } from '@/components/MobileShell';
import { ReceiptImageModal } from '@/components/ReceiptImageModal';
import {
  PURPOSE_TAG_LABELS,
  RECONCILE_STATUS_LABELS,
  type PublicUser,
  type PurposeTag,
  type ReceiptWithDetails,
} from '@/lib/types';
import { formatKrw, formatKstDateTime, toKstDateTimeInput } from '@/lib/utils';

export default function ReceiptDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const receiptId = params?.id;

  const [user, setUser] = useState<PublicUser | null>(null);
  const [receipt, setReceipt] = useState<ReceiptWithDetails | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isClosed, setIsClosed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const [editing, setEditing] = useState(false);
  const [totalAmount, setTotalAmount] = useState('');
  const [transactedAt, setTransactedAt] = useState('');
  const [purposeTag, setPurposeTag] = useState<PurposeTag>('INTERNAL_MEETING');
  const [memo, setMemo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptId) return;
    (async () => {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.replace('/login');
        return;
      }
      const meData = await meRes.json();
      setUser(meData.user);

      const res = await fetch(`/api/receipts/${receiptId}`);
      if (!res.ok) {
        router.replace('/receipts');
        return;
      }
      const data = await res.json();
      const rec = data.receipt as ReceiptWithDetails;
      setReceipt(rec);
      setImageUrl(data.image_url);
      setIsClosed(Boolean(data.is_month_closed));

      setTotalAmount(String(rec.total_amount));
      setTransactedAt(toKstDateTimeInput(rec.transacted_at));
      setPurposeTag(rec.purpose_tag);
      setMemo(rec.memo || '');
    })();
  }, [receiptId, router]);

  async function handleSave() {
    if (!receipt) return;
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/receipts/${receipt.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          total_amount: Math.round(Number(totalAmount) || 0),
          transacted_at: transactedAt,
          purpose_tag: purposeTag,
          memo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '수정에 실패했습니다.');
        return;
      }
      setReceipt(data.receipt);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!receipt) return;
    if (!window.confirm('이 영수증 내역을 삭제하시겠습니까?')) return;
    const res = await fetch(`/api/receipts/${receipt.id}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || '삭제에 실패했습니다.');
      return;
    }
    router.push('/receipts');
  }

  if (!user || !receipt) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        불러오는 중...
      </div>
    );
  }

  const canModify =
    !isClosed &&
    (user.role === 'DEPT_ADMIN' ||
      user.role === 'SUPER_ADMIN' ||
      receipt.user_id === user.id);

  return (
    <MobileShell user={user} title="영수증 상세">
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600"
        >
          <ArrowLeft className="h-4 w-4" />
          목록으로
        </button>

        {isClosed && (
          <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-100 px-3.5 py-2.5 text-xs font-semibold text-stone-700">
            <Lock className="h-4 w-4" />
            <span>{receipt.target_month}월 정산이 마감되어 수정·삭제할 수 없습니다.</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* 요약 카드 */}
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                {PURPOSE_TAG_LABELS[receipt.purpose_tag]}
              </span>
              <h2 className="mt-2 text-2xl font-extrabold text-stone-900 tabular-nums">
                {formatKrw(receipt.total_amount)}
              </h2>
              <p className="mt-1 text-xs text-stone-500">
                {formatKstDateTime(receipt.transacted_at)} · {receipt.user_name}
              </p>
            </div>
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-700">
              {RECONCILE_STATUS_LABELS[receipt.reconcile_status]}
            </span>
          </div>

          <div className="mt-4 space-y-1.5 border-t border-stone-100 pt-3 text-xs text-stone-600">
            <div className="flex justify-between">
              <span className="text-stone-400">매장명</span>
              <span className="font-medium text-stone-800">
                {receipt.merchant_name || '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">영수증 번호</span>
              <span className="font-medium text-stone-800">
                {receipt.receipt_no || '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">비고/메모</span>
              <span className="font-medium text-stone-800">
                {receipt.memo || '-'}
              </span>
            </div>
          </div>
        </div>

        {/* 주문 메뉴 품목 */}
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <h3 className="mb-2.5 text-xs font-bold text-stone-900">주문 메뉴 상세</h3>
          {receipt.items.length === 0 ? (
            <p className="text-xs text-stone-400">등록된 상세 품목이 없습니다.</p>
          ) : (
            <div className="divide-y divide-stone-100 text-xs">
              {receipt.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-semibold text-stone-800">
                      {item.menu_name}
                    </span>
                    <span className="ml-1.5 text-stone-400">x{item.quantity}</span>
                  </div>
                  <span className="font-bold text-stone-900 tabular-nums">
                    {formatKrw(item.subtotal_amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 원본 영수증 이미지 */}
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-stone-900">
            <ImageIcon className="h-4 w-4 text-amber-700" />
            <span>원본 영수증 증빙</span>
          </div>
          {imageUrl ? (
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl}
                alt="원본 영수증"
                onClick={() => setModalOpen(true)}
                className="max-h-72 w-full cursor-pointer rounded-xl border border-stone-200 bg-stone-50 object-contain"
              />
              <p className="mt-1.5 text-center text-[11px] text-stone-400">
                이미지를 탭하면 전체 크기로 확인할 수 있습니다.
              </p>
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-stone-400">
              첨부된 영수증 사진이 없습니다. (수기 등록)
            </p>
          )}
        </div>

        {/* 수정 폼 */}
        {editing && canModify && (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-4">
            <h3 className="text-xs font-bold text-stone-900">내역 수정</h3>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                총금액 (원)
              </label>
              <input
                type="number"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                거래일시
              </label>
              <input
                type="datetime-local"
                value={transactedAt}
                onChange={(e) => setTransactedAt(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                이용 목적
              </label>
              <select
                value={purposeTag}
                onChange={(e) => setPurposeTag(e.target.value as PurposeTag)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
              >
                {(Object.keys(PURPOSE_TAG_LABELS) as PurposeTag[]).map((k) => (
                  <option key={k} value={k}>
                    {PURPOSE_TAG_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                메모
              </label>
              <input
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex-1 rounded-xl border border-stone-200 bg-white py-2.5 text-xs font-semibold text-stone-700"
              >
                취소
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-700 py-2.5 text-xs font-bold text-white"
              >
                <Save className="h-3.5 w-3.5" />
                저장
              </button>
            </div>
          </div>
        )}

        {canModify && !editing && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex-1 rounded-2xl border border-stone-200 bg-white py-3 text-xs font-bold text-stone-800"
            >
              내역 수정
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="flex items-center justify-center gap-1 rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-xs font-bold text-red-700"
            >
              <Trash2 className="h-4 w-4" />
              삭제
            </button>
          </div>
        )}
      </div>

      <ReceiptImageModal
        imageUrl={imageUrl}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </MobileShell>
  );
}
