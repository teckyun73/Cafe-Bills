import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { getAllowedEmailDomains } from './env';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * KST(UTC+9) 기준 YYYY-MM 문자열 반환
 */
export function getKstMonth(date: Date = new Date()): string {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = kst.getUTCFullYear();
  const month = String(kst.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * KST 기준 YYYY-MM-DDTHH:mm 로컬 인풋 문자열 반환
 */
export function toKstDateTimeInput(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) {
    const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return nowKst.toISOString().slice(0, 16);
  }
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 16);
}

/**
 * KST 기준 날짜+시각 문자열 (예: 2026-12-04T10:15 또는 2026-12-04 10:15)을 UTC ISO로 변환
 */
export function kstInputToIso(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return new Date().toISOString();
  if (trimmed.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(trimmed)) {
    return new Date(trimmed).toISOString();
  }
  const normalized = trimmed.replace(' ', 'T');
  const withSeconds = normalized.length === 16 ? `${normalized}:00` : normalized;
  return new Date(`${withSeconds}+09:00`).toISOString();
}

export function getMonthFromIsoKst(isoString: string): string {
  return getKstMonth(new Date(isoString));
}

export function getDayFromIsoKst(isoString: string): number {
  const d = new Date(isoString);
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return kst.getUTCDate();
}

/**
 * YYYY-MM에서 offset 개월 이동한 YYYY-MM 반환 (예: shiftMonth('2026-01', -1) -> '2025-12')
 */
export function shiftMonth(targetMonth: string, offset: number): string {
  const [yStr, mStr] = targetMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const date = new Date(Date.UTC(y, m - 1 + offset, 1));
  const ny = date.getUTCFullYear();
  const nm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export function formatKrw(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '-';
  }
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export function formatMonthLabel(targetMonth: string): string {
  const [y, m] = targetMonth.split('-');
  return `${y}년 ${Number(m)}월`;
}

export function formatKstDateTime(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function formatKstCompactStamp(isoString: string): string {
  const d = new Date(isoString);
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${y}${m}${day}_${hh}${mm}`;
}

export function isAllowedCorporateEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex <= 0) return false;
  const domain = normalized.slice(atIndex + 1);
  const allowed = getAllowedEmailDomains();
  return allowed.includes(domain);
}

export function sanitizeFileNamePart(value: string): string {
  return value.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'unknown';
}
