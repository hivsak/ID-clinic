import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 8_000_000;

interface ThaiIdOcrResult {
  cid: string;
  title: string;
  firstName: string;
  lastName: string;
  dob: string;
  sex: string;
  province: string;
  district: string;
  subdistrict: string;
  address: string;
}

const THAI_MONTH_MAP: Record<string, number> = {
  'ม.ค.': 1, 'มกราคม': 1, 'jan': 1, 'january': 1,
  'ก.พ.': 2, 'กุมภาพันธ์': 2, 'feb': 2, 'february': 2,
  'มี.ค.': 3, 'มีนาคม': 3, 'mar': 3, 'march': 3,
  'เม.ย.': 4, 'เมษายน': 4, 'apr': 4, 'april': 4,
  'พ.ค.': 5, 'พฤษภาคม': 5, 'may': 5,
  'มิ.ย.': 6, 'มิถุนายน': 6, 'jun': 6, 'june': 6,
  'ก.ค.': 7, 'กรกฎาคม': 7, 'jul': 7, 'july': 7,
  'ส.ค.': 8, 'สิงหาคม': 8, 'aug': 8, 'august': 8,
  'ก.ย.': 9, 'กันยายน': 9, 'sep': 9, 'sept': 9, 'september': 9,
  'ต.ค.': 10, 'ตุลาคม': 10, 'oct': 10, 'october': 10,
  'พ.ย.': 11, 'พฤศจิกายน': 11, 'nov': 11, 'november': 11,
  'ธ.ค.': 12, 'ธันวาคม': 12, 'dec': 12, 'december': 12,
};

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function normalizeCid(raw: unknown): string {
  const digits = cleanText(raw).replace(/\D/g, '');
  return digits.slice(0, 13);
}

function normalizeTitleAndSex(rawTitle: unknown, rawSex: unknown): { title: string; sex: string } {
  const t = cleanText(rawTitle).replace(/\s+/g, '');
  const s = cleanText(rawSex).toLowerCase();

  let title = '';
  let sex = '';

  if (t === 'นาย' || /^mr\.?$/i.test(t)) {
    title = 'นาย';
    sex = 'ชาย';
  } else if (t === 'นางสาว' || t === 'น.ส.' || t === 'นส.' || t === 'น.ส' || /^miss$/i.test(t) || /^ms\.?$/i.test(t)) {
    title = 'นางสาว';
    sex = 'หญิง';
  } else if (t === 'นาง' || /^mrs\.?$/i.test(t)) {
    title = 'นาง';
    sex = 'หญิง';
  } else if (t === 'เด็กชาย' || t === 'ด.ช.' || t === 'ดช.' || t === 'ด.ช') {
    title = 'อื่นๆ';
    sex = 'ชาย';
  } else if (t === 'เด็กหญิง' || t === 'ด.ญ.' || t === 'ดญ.' || t === 'ด.ญ') {
    title = 'อื่นๆ';
    sex = 'หญิง';
  } else if (t) {
    title = 'อื่นๆ';
  }

  if (!sex && s) {
    if (s.includes('ชาย') || s === 'male' || s === 'm') {
      sex = 'ชาย';
    } else if (s.includes('หญิง') || s === 'female' || s === 'f') {
      sex = 'หญิง';
    }
  }

  return { title, sex };
}

function formatValidIsoDate(yearInput: number, month: number, day: number): string {
  const year = yearInput >= 2400 ? yearInput - 543 : yearInput;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) {
    return '';
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeDob(rawDob: unknown): string {
  const str = cleanText(rawDob);
  if (!str) return '';

  // ISO format YYYY-MM-DD (handles accidental BE year too)
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return formatValidIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    return formatValidIsoDate(Number(dmyMatch[3]), Number(dmyMatch[2]), Number(dmyMatch[1]));
  }

  // Thai/English text format e.g. "15 พ.ค. 2535" or "15 May 1992"
  const textMatch = str.match(/^(\d{1,2})\s+([^\s\d]+)\s+(\d{4})$/);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monthToken = textMatch[2].toLowerCase();
    const year = Number(textMatch[3]);
    const month = THAI_MONTH_MAP[textMatch[2]] || THAI_MONTH_MAP[monthToken];
    if (month) {
      return formatValidIsoDate(year, month, day);
    }
  }

  return '';
}

function stripAddressPrefix(value: string, prefixes: RegExp): string {
  return cleanText(value).replace(prefixes, '').trim();
}

function normalizeProvince(raw: unknown): string {
  const cleaned = stripAddressPrefix(cleanText(raw), /^(?:จังหวัด|จ\.)\s*/i);
  if (/^(?:กรุงเทพฯ?|กทม\.?)$/i.test(cleaned)) {
    return 'กรุงเทพมหานคร';
  }
  return cleaned;
}

function normalizeDistrict(raw: unknown): string {
  return stripAddressPrefix(cleanText(raw), /^(?:อำเภอ|อ\.|เขต)\s*/i);
}

function normalizeSubdistrict(raw: unknown): string {
  return stripAddressPrefix(cleanText(raw), /^(?:ตำบล|ต\.|แขวง)\s*/i);
}

function normalizeAddressDetail(raw: unknown): string {
  let addr = cleanText(raw);
  // Strip any accidental administrative suffix if the model included subdistrict/district/province
  addr = addr.replace(/\s+(?:ต\.|ตำบล|แขวง|อ\.|อำเภอ|เขต|จ\.|จังหวัด)\s*.*$/u, '').trim();
  return addr;
}

function stripMarkdownCodeFence(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface ParsedApiError {
  httpStatus: number;
  clientMessage: string;
  isRetryable: boolean;
}

function classifyGeminiError(error: unknown): ParsedApiError {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    status?: number;
    message?: string;
  };
  const status = typeof errObj.status === 'number' ? errObj.status : 500;
  const rawMessage = typeof errObj.message === 'string' ? errObj.message : '';
  const upperMessage = rawMessage.toUpperCase();

  if (status === 403 || upperMessage.includes('PERMISSION_DENIED')) {
    return {
      httpStatus: 403,
      clientMessage:
        'API Key ปัจจุบันยังไม่สามารถเรียกใช้ Gemini API ได้ (โปรเจกต์ยังไม่ได้เปิดใช้งาน Billing หรือไม่มีสิทธิ์) กรุณาตรวจสอบหรือเลือก API Key ใน Settings > Secrets',
      isRetryable: false,
    };
  }

  if (status === 400 || upperMessage.includes('API_KEY_INVALID')) {
    return {
      httpStatus: 400,
      clientMessage:
        'API Key ไม่ถูกต้อง กรุณาตรวจสอบ GEMINI_API_KEY ใน Settings > Secrets',
      isRetryable: false,
    };
  }

  if (status === 429 || upperMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      httpStatus: 429,
      clientMessage:
        'ใช้งานเกินโควตาที่กำหนดในขณะนี้ กรุณารอสักครู่แล้วลองใหม่ หรือตรวจสอบ API Key ใน Settings > Secrets',
      isRetryable: true,
    };
  }

  if (status === 404 || upperMessage.includes('NOT_FOUND')) {
    return {
      httpStatus: 404,
      clientMessage: 'ไม่พบรุ่นโมเดล AI ที่กำหนดบนเซิร์ฟเวอร์',
      isRetryable: false,
    };
  }

  return {
    httpStatus: status >= 400 && status < 600 ? status : 500,
    clientMessage: 'เกิดข้อผิดพลาดในการอ่านข้อมูลบัตรประชาชน กรุณาลองใหม่อีกครั้ง',
    isRetryable: status >= 500 || status === 429,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.post('/api/ocr/thai-id', async (req: Request, res: Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY กรุณาตั้งค่าใน Settings > Secrets',
        });
      }

      if (!req.body || typeof req.body !== 'object') {
        return res.status(400).json({ error: 'รูปแบบข้อมูลที่ส่งมาไม่ถูกต้อง' });
      }

      const rawBase64 = typeof req.body.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const rawMimeType = typeof req.body.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';

      if (!rawBase64) {
        return res.status(400).json({ error: 'ไม่พบข้อมูลรูปภาพสำหรับอ่านบัตรประชาชน' });
      }

      if (!ALLOWED_MIME_TYPES.has(rawMimeType)) {
        return res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปภาพ JPEG, PNG หรือ WEBP เท่านั้น' });
      }

      const base64Data = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s+/g, '');
      if (!base64Data || base64Data.length > MAX_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
        return res.status(400).json({ error: 'ขนาดหรือรูปแบบรูปภาพไม่ถูกต้อง' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = `อ่านข้อมูลจากรูปบัตรประจำตัวประชาชนไทย (Thai National ID Card) รองรับภาพที่อาจเอียงหรือกลับหัว ให้ครบถ้วนและแม่นยำตามหลักเกณฑ์ต่อไปนี้:
1. cid: เลขประจำตัวประชาชน 13 หลัก เฉพาะตัวเลขติดกันไม่มีขีดคั่น
2. title: คำนำหน้าชื่อภาษาไทย เช่น นาย, นาง, นางสาว, เด็กชาย, เด็กหญิง
3. firstName: ชื่อตัวภาษาไทย (ไม่ต้องใส่คำนำหน้า)
4. lastName: นามสกุลภาษาไทย
5. dob: วันเกิด แปลงจาก พ.ศ. เป็น ค.ศ. ในรูปแบบ YYYY-MM-DD (เช่น 15 พ.ค. 2535 -> 1992-05-15 หรือใช้วันเกิดภาษาอังกฤษบนบัตรช่วยยืนยันได้) หากอ่านไม่ได้ให้ใส่ค่าว่าง ""
6. sex: เพศ ให้ระบุเป็น "ชาย" หรือ "หญิง" ตามคำนำหน้า/ข้อมูลบนบัตร
7. address: เฉพาะส่วนรายละเอียดที่อยู่ เช่น บ้านเลขที่, หมู่ที่ (หมู่), ซอย, ตรอก, ถนน (ไม่ต้องใส่ ตำบล/แขวง, อำเภอ/เขต, จังหวัด)
8. subdistrict: ชื่อตำบล หรือ แขวง (ตัดคำว่า "ต.", "ตำบล", "แขวง" ออก)
9. district: ชื่ออำเภอ หรือ เขต (ตัดคำว่า "อ.", "อำเภอ", "เขต" ออก)
10. province: ชื่อจังหวัด (ตัดคำว่า "จ.", "จังหวัด" ออก และถ้าเป็นกรุงเทพฯ/กทม. ให้ใช้ "กรุงเทพมหานคร")

หากช่องใดไม่สามารถอ่านได้หรือไม่มีบนบัตร ให้คืนค่าเป็นสตริงว่าง "" ห้ามเดาข้อมูลที่ไม่มีอยู่จริงบนบัตร`;

      let responseText: string | undefined;
      const maxAttempts = 3;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: rawMimeType,
                    data: base64Data,
                  },
                },
                { text: prompt },
              ],
            },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  cid: { type: Type.STRING },
                  title: { type: Type.STRING },
                  firstName: { type: Type.STRING },
                  lastName: { type: Type.STRING },
                  dob: { type: Type.STRING },
                  sex: { type: Type.STRING },
                  address: { type: Type.STRING },
                  subdistrict: { type: Type.STRING },
                  district: { type: Type.STRING },
                  province: { type: Type.STRING },
                },
                required: [
                  'cid',
                  'title',
                  'firstName',
                  'lastName',
                  'dob',
                  'sex',
                  'address',
                  'subdistrict',
                  'district',
                  'province',
                ],
              },
            },
          });

          responseText = response.text;
          break;
        } catch (err) {
          const classified = classifyGeminiError(err);
          if (!classified.isRetryable || attempt === maxAttempts) {
            throw err;
          }
          await sleep(400 * Math.pow(2, attempt - 1));
        }
      }

      if (!responseText) {
        return res.status(422).json({
          error: 'ไม่สามารถอ่านข้อมูลจากรูปบัตรประชาชนได้ กรุณาลองถ่ายหรืออัปโหลดรูปที่ชัดเจนขึ้น',
        });
      }

      const parsed = JSON.parse(stripMarkdownCodeFence(responseText)) as Record<string, unknown>;
      const { title, sex } = normalizeTitleAndSex(parsed.title, parsed.sex);

      const normalized: ThaiIdOcrResult = {
        cid: normalizeCid(parsed.cid),
        title,
        firstName: cleanText(parsed.firstName),
        lastName: cleanText(parsed.lastName),
        dob: normalizeDob(parsed.dob),
        sex,
        province: normalizeProvince(parsed.province),
        district: normalizeDistrict(parsed.district),
        subdistrict: normalizeSubdistrict(parsed.subdistrict),
        address: normalizeAddressDetail(parsed.address),
      };

      return res.json({ data: normalized });
    } catch (error) {
      const classified = classifyGeminiError(error);
      console.error('Thai ID OCR error:', error instanceof Error ? error.message : 'Unknown error');
      return res.status(classified.httpStatus).json({
        error: classified.clientMessage,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

createApp();
