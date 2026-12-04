import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { parseReceiptImageWithOcr } from '@/lib/domain/ocr';
import { getRepository } from '@/lib/store';
import { getKstMonth } from '@/lib/utils';

export const maxDuration = 30;

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('image');
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: '영수증 이미지 파일이 필요합니다.' }, { status: 400 });
    }

    if (file.size > 8 * 1024 * 1024) {
      return NextResponse.json(
        { error: '이미지 용량은 8MB 이하만 업로드할 수 있습니다.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const ext = file.type.includes('png')
      ? 'png'
      : file.type.includes('webp')
      ? 'webp'
      : 'jpg';
    const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

    const repo = getRepository();
    const imagePath = await repo.saveImage({
      departmentId: user.department_id,
      targetMonth: getKstMonth(),
      fileName,
      buffer,
      contentType: file.type || 'image/jpeg',
    });

    const result = await parseReceiptImageWithOcr({
      buffer,
      mimeType: file.type || 'image/jpeg',
      imagePath,
    });

    return NextResponse.json({ ocr: result });
  } catch (err) {
    console.error('[ocr/parse]', err);
    return NextResponse.json(
      { error: '영수증 이미지 분석 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
