'use client';

import { X } from 'lucide-react';

interface ReceiptImageModalProps {
  imageUrl: string | null;
  open: boolean;
  onClose: () => void;
}

export function ReceiptImageModal({
  imageUrl,
  open,
  onClose,
}: ReceiptImageModalProps) {
  if (!open || !imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-md overflow-auto rounded-2xl bg-white p-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white"
        >
          <X className="h-5 w-5" />
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt="원본 영수증"
          className="h-auto w-full rounded-xl object-contain"
        />
      </div>
    </div>
  );
}
