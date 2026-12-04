'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MobileShell } from '@/components/MobileShell';
import { ReceiptImageModal } from '@/components/ReceiptImageModal';
import {
  PURPOSE_TAG_LABELS,
  type DuplicateCandidate,
  type OcrParseResult,
  type PublicUser,
  type PurposeTag,
} from '@/lib/types';
import { formatKrw, formatKstDateTime, toKstDateTimeInput } from '@/lib/utils';

interface EditableItem {
  menu_name: string;
  quantity: number;
  unit_price: number;
}

async function compressReceiptImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(
            new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), {
              type: 'image/jpeg',
            })
          );
        },
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export default function ScanPage() {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);

  const [user, setUser] = useState<PublicUser | null>(null);
  const [step, setStep] = useState<'pick' | 'parsing' | 'review' | 'done'>('pick');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [ocrMeta, setOcrMeta] = useState<OcrParseResult | null>(null);
  const [transactedAt, setTransactedAt] = useState(
    toKstDateTimeInput(new Date().toISOString())
  );
  const [totalAmount, setTotalAmount] = useState<string>('');
  const [merchantName, setMerchantName] = useState('사내 라운지 카페');
  const [receiptNo, setReceiptNo] = useState('');
  const [purposeTag, setPurposeTag] = useState<PurposeTag>('INTERNAL_MEETING');
  const [memo, setMemo] = useState('');
  const [items, setItems] = useState<EditableItem[]>([]);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [isEdited, setIsEdited] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateCandidates, setDuplicateCandidates] = useState<DuplicateCandidate[]>([]);
  const [alertNotice, setAlertNotice] = useState<{
    title: string;
    body: string;
  } | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => {
        if (res.status === 401) {
          router.replace('/login');
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data?.user) setUser(data.user);
      });
  }, [router]);

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStep('parsing');

    const localObjUrl = URL.createObjectURL(file);
    setPreviewUrl(localObjUrl);

    try {
      const compressed = await compressReceiptImage(file);
      const fd = new FormData();
      fd.append('image', compressed);

      const res = await fetch('/api/ocr/parse', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'OCR 분석 실패');
      }
      const ocr = data.ocr as OcrParseResult;
      setOcrMeta(ocr);
      setTransactedAt(ocr.transacted_at);
      setTotalAmount(String(ocr.total_amount));
      setMerchantName(ocr.merchant_name || '사내 라운지 카페');
      setReceiptNo(ocr.receipt_no || '');
      setImagePath(ocr.image_path);
      setItems(
        ocr.items.map((i) => ({
          menu_name: i.menu_name,
          quantity: i.quantity,
          unit_price: i.unit_price,
        }))
      );
      setIsEdited(false);
      setStep('review');
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} — 수기 입력 모드로 전환되었습니다.`
          : '자동 분석에 실패해 수기 입력 모드로 전환합니다.'
      );
      setItems([{ menu_name: '아메리카노', quantity: 1, unit_price: 4500 }]);
      setTotalAmount('4500');
      setStep('review');
    }
  }

  function startManualEntry() {
    setError(null);
    setOcrMeta(null);
    setImagePath(null);
    setPreviewUrl(null);
    setTransactedAt(toKstDateTimeInput(new Date().toISOString()));
    setItems([{ menu_name: '아메리카노', quantity: 1, unit_price: 4500 }]);
    setTotalAmount('4500');
    setIsEdited(true);
    setStep('review');
  }

  async function submitReceipt(forceSave = false) {
    setError(null);
    const parsedAmount = Number(totalAmount);
    if (!Number.isFinite(parsedAmount) || totalAmount.trim() === '') {
      setError('유효한 총금액을 입력해 주세요.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/receipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transacted_at: transactedAt,
          total_amount: Math.round(parsedAmount),
          purpose_tag: purposeTag,
          memo,
          receipt_no: receiptNo || null,
          merchant_name: merchantName || null,
          image_path: imagePath,
          is_ocr_edited: isEdited,
          force_save: forceSave,
          items: items
            .filter((i) => i.menu_name.trim().length > 0)
            .map((i) => {
              const rawQty = Math.round(Number(i.quantity) || 1);
              const qty = rawQty === 0 ? 1 : rawQty;
              const unit = Math.max(0, Math.round(Number(i.unit_price) || 0));
              return {
                menu_name: i.menu_name.trim(),
                quantity: qty,
                unit_price: unit,
                subtotal_amount: qty * unit,
              };
            }),
        }),
      });

      const data = await res.json();
      if (res.status === 409 && data.code === 'DUPLICATE_SUSPECTED') {
        setDuplicateCandidates(data.candidates || []);
        return;
      }
      if (!res.ok) {
        setError(data.error || '저장에 실패했습니다.');
        return;
      }

      setDuplicateCandidates([]);
      if (data.alert_summary?.notification_title) {
        setAlertNotice({
          title: data.alert_summary.notification_title,
          body: data.alert_summary.notification_body,
        });
      }
      setStep('done');
    } catch {
      setError('저장 요청 중 네트워크 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        불러오는 중...
      </div>
    );
  }

  const itemsSum = items.reduce(
    (s, i) => s + (Number(i.quantity) || 0) * (Number(i.unit_price) || 0),
    0
  );
  const amountMismatch =
    items.length > 0 && Number(totalAmount || 0) !== itemsSum;

  return (
    <MobileShell user={user} title="영수증 등록">
      {step === 'pick' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <Camera className="h-8 w-8" />
            </div>
            <h2 className="text-lg font-extrabold text-stone-900">
              카페 영수증(청구서) 촬영
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              POS 종이 영수증을 찍으면 AI가 거래일시, 총금액, 메뉴를 자동으로 추출합니다.
            </p>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
            <input
              ref={albumInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-700 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-amber-800"
              >
                <Camera className="h-5 w-5" />
                카메라로 바로 찍기
              </button>
              <button
                type="button"
                onClick={() => albumInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-50"
              >
                <ImagePlus className="h-5 w-5 text-stone-500" />
                앨범에서 영수증 선택
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={startManualEntry}
            className="w-full rounded-2xl border border-dashed border-stone-300 py-3 text-xs font-semibold text-stone-600 hover:bg-white"
          >
            사진 없이 수기 입력으로 등록하기
          </button>
        </div>
      )}

      {step === 'parsing' && (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-stone-200 bg-white px-6 py-16 text-center shadow-sm">
          <Loader2 className="h-10 w-10 animate-spin text-amber-700" />
          <h3 className="mt-4 text-base font-bold text-stone-900">
            영수증 내용 인식 중...
          </h3>
          <p className="mt-1 text-xs text-stone-500">
            거래일시, 메뉴, 수량, 합계 금액을 추출하고 있습니다.
          </p>
        </div>
      )}

      {step === 'review' && (
        <div className="space-y-4">
          {ocrMeta?.is_demo_fallback && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                데모 OCR 모드: `GEMINI_API_KEY` 미설정 상태이므로 샘플 추출 값을 표시합니다. 실제 영수증에 맞게 수정 후 저장하세요.
              </span>
            </div>
          )}

          {(ocrMeta?.warning || error) && (
            <div className="flex items-start gap-2 rounded-2xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs text-orange-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <span>{error || ocrMeta?.warning}</span>
            </div>
          )}

          {previewUrl && (
            <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="영수증 미리보기"
                onClick={() => setModalOpen(true)}
                className="h-16 w-16 cursor-pointer rounded-xl border border-stone-200 object-cover"
              />
              <div className="flex-1 text-xs">
                <p className="font-bold text-stone-800">첨부된 영수증 사진</p>
                <p className="text-stone-500">사진을 탭하면 크게 확대됩니다.</p>
              </div>
              <button
                type="button"
                onClick={() => setStep('pick')}
                className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-600"
              >
                다시 찍기
              </button>
            </div>
          )}

          {/* 기본 정보 검수 폼 */}
          <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">추출 결과 확인·수정</h3>
              <span className="text-[11px] text-stone-400">
                등록자: {user.name}
              </span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                총 결제 금액 (원)
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={totalAmount}
                onChange={(e) => {
                  setTotalAmount(e.target.value);
                  setIsEdited(true);
                }}
                className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-lg font-extrabold text-amber-800 tabular-nums outline-none focus:border-amber-600"
              />
              {amountMismatch && (
                <p className="mt-1 text-[11px] font-medium text-orange-700">
                  품목 합계({formatKrw(itemsSum)})와 총금액이 다릅니다. 필요 시 금액을 맞춰 주세요.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  거래일시 (KST)
                </label>
                <input
                  type="datetime-local"
                  value={transactedAt}
                  onChange={(e) => {
                    setTransactedAt(e.target.value);
                    setIsEdited(true);
                  }}
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    매장명
                  </label>
                  <input
                    type="text"
                    value={merchantName}
                    onChange={(e) => {
                      setMerchantName(e.target.value);
                      setIsEdited(true);
                    }}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    영수증 번호
                  </label>
                  <input
                    type="text"
                    value={receiptNo}
                    onChange={(e) => {
                      setReceiptNo(e.target.value);
                      setIsEdited(true);
                    }}
                    placeholder="선택"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none focus:border-amber-600"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 이용 목적 태그 & 메모 */}
          <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div>
              <label className="mb-2 block text-xs font-semibold text-stone-700">
                이용 목적 태그 (필수)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(PURPOSE_TAG_LABELS) as PurposeTag[]).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setPurposeTag(tag)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      purposeTag === tag
                        ? 'bg-amber-700 text-white'
                        : 'border border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    {PURPOSE_TAG_LABELS[tag]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                비고 / 메모
              </label>
              <input
                type="text"
                maxLength={200}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="예: 주간 팀 회의, 외부 파트너 방문 등"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none focus:border-amber-600"
              />
            </div>
          </div>

          {/* 메뉴 품목 리스트 */}
          <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-stone-900">주문 메뉴 상세</h3>
              <button
                type="button"
                onClick={() => {
                  setItems([
                    ...items,
                    { menu_name: '', quantity: 1, unit_price: 4500 },
                  ]);
                  setIsEdited(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-semibold text-stone-700"
              >
                <Plus className="h-3.5 w-3.5" />
                품목 추가
              </button>
            </div>

            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="메뉴명"
                  value={item.menu_name}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...next[idx], menu_name: e.target.value };
                    setItems(next);
                    setIsEdited(true);
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  value={item.quantity}
                  onChange={(e) => {
                    const next = [...items];
                    const val = Math.round(Number(e.target.value) || 0);
                    next[idx] = {
                      ...next[idx],
                      quantity: val,
                    };
                    setItems(next);
                    setIsEdited(true);
                  }}
                  className="w-12 rounded-lg border border-stone-200 px-2 py-1.5 text-center text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  value={item.unit_price}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = {
                      ...next[idx],
                      unit_price: Math.max(0, Number(e.target.value) || 0),
                    };
                    setItems(next);
                    setIsEdited(true);
                  }}
                  className="w-20 rounded-lg border border-stone-200 px-2 py-1.5 text-right text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    setItems(items.filter((_, i) => i !== idx));
                    setIsEdited(true);
                  }}
                  aria-label="품목 삭제"
                  className="p-1.5 text-stone-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => submitReceipt(false)}
            className="w-full rounded-2xl bg-amber-700 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-amber-800 disabled:opacity-60"
          >
            {saving ? '저장 중...' : `${formatKrw(Number(totalAmount || 0))} 저장 확정`}
          </button>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h2 className="mt-3 text-lg font-extrabold text-stone-900">
              영수증이 등록되었습니다!
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              {formatKrw(Number(totalAmount || 0))}이 {user.department_name} 장부에 반영되었습니다.
            </p>

            {alertNotice && (
              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-left">
                <p className="text-xs font-extrabold text-amber-900">
                  {alertNotice.title}
                </p>
                <p className="mt-1 text-[11px] text-amber-800">
                  {alertNotice.body}
                </p>
              </div>
            )}

            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => router.push('/')}
                className="flex-1 rounded-xl bg-amber-700 py-3 text-xs font-bold text-white"
              >
                대시보드 확인
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlertNotice(null);
                  setMemo('');
                  setStep('pick');
                }}
                className="flex-1 rounded-xl border border-stone-200 py-3 text-xs font-semibold text-stone-700"
              >
                추가 촬영하기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 중복 영수증 경고 모달 */}
      {duplicateCandidates.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl">
            <div className="flex items-center gap-2 text-orange-700">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-sm font-extrabold">중복 등록 의심 알림</h3>
            </div>
            <p className="mt-2 text-xs text-stone-600">
              이미 유사한 영수증이 등록되어 있습니다. 중복 건이 아닌지 확인해 주세요.
            </p>
            <div className="mt-3 space-y-2 rounded-xl bg-stone-50 p-3 text-xs">
              {duplicateCandidates.map((c) => (
                <div key={c.id} className="border-b border-stone-200 pb-2 last:border-0 last:pb-0">
                  <p className="font-bold text-stone-800">
                    {c.user_name} · {formatKrw(c.total_amount)}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {formatKstDateTime(c.transacted_at)}
                  </p>
                  <p className="text-[11px] text-orange-700">{c.reason}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDuplicateCandidates([])}
                className="flex-1 rounded-xl border border-stone-200 py-2.5 text-xs font-semibold text-stone-700"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => submitReceipt(true)}
                className="flex-1 rounded-xl bg-amber-700 py-2.5 text-xs font-bold text-white"
              >
                중복 아님(그대로 저장)
              </button>
            </div>
          </div>
        </div>
      )}

      <ReceiptImageModal
        imageUrl={previewUrl}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
      />
    </MobileShell>
  );
}
