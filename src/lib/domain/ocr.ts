import { GoogleGenAI, Type } from '@google/genai';
import { isGeminiConfigured } from '../env';
import type { OcrParseResult } from '../types';
import { toKstDateTimeInput } from '../utils';

const DEFAULT_OCR_MODEL = process.env.GEMINI_OCR_MODEL || 'gemini-3.5-flash-lite';

const RECEIPT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    transacted_at: {
      type: Type.STRING,
      description: '거래(매출) 일시 (YYYY-MM-DDTHH:mm 형식, KST 기준). 불명확하면 빈 문자열',
    },
    total_amount: {
      type: Type.INTEGER,
      description: '합계 금액 (원 단위 정수). [반품영수증] 등 반품/취소 건이면 음수(예: -4100)로 반환',
    },
    merchant_name: {
      type: Type.STRING,
      description: '카페/매장 상호명 (예: [매장명] 루멘 -> 루멘)',
    },
    receipt_no: {
      type: Type.STRING,
      description: '영수증 번호 또는 주문 번호 (없으면 빈 문자열)',
    },
    is_return: {
      type: Type.BOOLEAN,
      description: '[반품영수증] 또는 취소/환불 영수증이면 true, 일반 영수증이면 false',
    },
    ocr_confidence: {
      type: Type.STRING,
      description: 'HIGH, MEDIUM, LOW 중 하나',
    },
    warning: {
      type: Type.STRING,
      description: '반품 영수증 안내, 합계 불일치, 흐림 등 주의사항이 있으면 한국어 설명, 없으면 빈 문자열',
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          menu_name: {
            type: Type.STRING,
            description: '상품명/메뉴명 (상품코드 000032 같은 숫자 코드는 제외)',
          },
          quantity: {
            type: Type.INTEGER,
            description: '수량 (반품 영수증이면 음수, 예: -1)',
          },
          unit_price: {
            type: Type.INTEGER,
            description: '개당 단가 (양수 정수)',
          },
          subtotal_amount: {
            type: Type.INTEGER,
            description: '항목 금액 소계 (반품이면 음수, 예: -4100)',
          },
        },
        required: ['menu_name', 'quantity', 'unit_price', 'subtotal_amount'],
      },
    },
  },
  required: [
    'transacted_at',
    'total_amount',
    'merchant_name',
    'receipt_no',
    'is_return',
    'ocr_confidence',
    'items',
  ],
};

function buildDemoOcrResult(imagePath: string | null): OcrParseResult {
  const nowInput = toKstDateTimeInput(new Date().toISOString());
  const randomNo = `POS-${nowInput.slice(0, 10).replace(/-/g, '')}-${String(
    Math.floor(100 + Math.random() * 899)
  )}`;
  return {
    transacted_at: nowInput,
    total_amount: 23500,
    merchant_name: '사내 라운지 카페',
    receipt_no: randomNo,
    items: [
      {
        menu_name: '아이스 아메리카노',
        quantity: 3,
        unit_price: 4500,
        subtotal_amount: 13500,
      },
      {
        menu_name: '카페라떼 (HOT)',
        quantity: 2,
        unit_price: 5000,
        subtotal_amount: 10000,
      },
    ],
    ocr_confidence: 'HIGH',
    warning: null,
    is_demo_fallback: true,
    image_path: imagePath,
  };
}

export async function parseReceiptImageWithOcr(params: {
  buffer: Buffer;
  mimeType: string;
  imagePath: string | null;
}): Promise<OcrParseResult> {
  if (!isGeminiConfigured()) {
    return buildDemoOcrResult(params.imagePath);
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const base64 = params.buffer.toString('base64');

    const response = await ai.models.generateContent({
      model: DEFAULT_OCR_MODEL,
      contents: [
        {
          inlineData: {
            data: base64,
            mimeType: params.mimeType || 'image/jpeg',
          },
        },
        {
          text: [
            '당신은 한국 카페 POS 영수증/주문서 OCR 전문가입니다.',
            '이미지가 90도·180도 회전되어 있더라도 방향을 감안해 정확히 판독하세요.',
            '추출 규칙:',
            '1) 거래일시(매출일)를 YYYY-MM-DDTHH:mm 형식(KST)으로 반환하세요. 초(:ss)는 제외하고 분까지만 포함합니다.',
            '2) 매장명([매장명])에서 라벨을 제외한 상호만 추출하세요 (예: "[매장명] 루멘" -> "루멘").',
            '3) 영수증 번호([영수증])를 정확히 추출하세요.',
            '4) 상품명 아래에 적힌 6자리 상품코드(예: 000032)는 메뉴명에서 제외하고 순수 메뉴명만 추출하세요.',
            '5) 하단의 적립포인트/가용포인트/이전포인트 숫자를 결제 금액과 혼동하지 마세요. 반드시 "합계 금액"을 total_amount로 추출하세요.',
            '6) 상단에 [반품영수증] 또는 취소/환불 표기가 있고 금액·수량이 마이너스(-)인 경우, is_return=true로 설정하고 total_amount, quantity, subtotal_amount에 음수 부호(-)를 그대로 유지하세요.',
            '7) 금액은 콤마 없는 정수로 반환하고, 반품 영수증이거나 품목 합계와 총금액이 다르면 warning에 안내 문구를 작성하세요.',
          ].join('\n'),
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: RECEIPT_SCHEMA,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error('Empty OCR response');
    }

    const parsed = JSON.parse(text) as {
      transacted_at?: string;
      total_amount?: number;
      merchant_name?: string;
      receipt_no?: string;
      is_return?: boolean;
      ocr_confidence?: string;
      warning?: string;
      items?: Array<{
        menu_name?: string;
        quantity?: number;
        unit_price?: number;
        subtotal_amount?: number;
      }>;
    };

    const isReturn = Boolean(parsed.is_return);
    const items = (parsed.items ?? []).map((item) => {
      const rawQty = Math.round(Number(item.quantity || (isReturn ? -1 : 1)));
      const qty = rawQty === 0 ? (isReturn ? -1 : 1) : rawQty;
      const unit = Math.max(0, Math.round(Number(item.unit_price || 0)));
      const rawSub =
        item.subtotal_amount !== undefined
          ? Math.round(Number(item.subtotal_amount))
          : qty * unit;
      return {
        menu_name: (item.menu_name || '음료').trim(),
        quantity: qty,
        unit_price: unit,
        subtotal_amount: rawSub,
      };
    });

    const itemsSum = items.reduce((s, i) => s + i.subtotal_amount, 0);
    let totalAmount = Math.round(Number(parsed.total_amount ?? itemsSum));
    if (isReturn && totalAmount > 0) {
      totalAmount = -totalAmount;
    }

    let warning = parsed.warning?.trim() || null;
    if (isReturn && !warning) {
      warning = '반품(취소) 영수증으로 인식되어 음수(-) 금액이 반영되었습니다.';
    } else if (items.length > 0 && itemsSum !== totalAmount && !warning) {
      warning = `품목 합계(${itemsSum.toLocaleString('ko-KR')}원)와 총금액(${totalAmount.toLocaleString('ko-KR')}원)이 일치하지 않습니다. 확인해 주세요.`;
    }

    const confidence =
      parsed.ocr_confidence === 'HIGH' ||
      parsed.ocr_confidence === 'MEDIUM' ||
      parsed.ocr_confidence === 'LOW'
        ? parsed.ocr_confidence
        : 'MEDIUM';

    return {
      transacted_at: parsed.transacted_at?.trim()
        ? parsed.transacted_at.trim().slice(0, 16)
        : toKstDateTimeInput(new Date().toISOString()),
      total_amount: totalAmount,
      merchant_name: parsed.merchant_name?.trim() || '사내 라운지 카페',
      receipt_no: parsed.receipt_no?.trim() || '',
      items,
      ocr_confidence: confidence,
      warning,
      is_demo_fallback: false,
      image_path: params.imagePath,
    };
  } catch (err) {
    console.error('[OCR] Gemini parse failed, falling back to manual/demo:', err);
    const fallback = buildDemoOcrResult(params.imagePath);
    fallback.ocr_confidence = 'LOW';
    fallback.warning = '자동 인식 중 오류가 발생했습니다. 금액과 일시를 확인 후 수정해 주세요.';
    return fallback;
  }
}
