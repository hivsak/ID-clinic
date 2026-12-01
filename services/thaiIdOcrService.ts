import { createWorker } from 'tesseract.js';
import { matchThaiAddress } from '../components/ThaiAddressSelector';

export interface ThaiIdOcrResult {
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
  rawText?: string;
}

export type OcrProgressCallback = (progressPct: number, statusText: string) => void;

const THAI_MONTH_MAP: Record<string, number> = {
  'ม.ค.': 1, 'มค': 1, 'มกราคม': 1, 'jan': 1, 'january': 1,
  'ก.พ.': 2, 'กพ': 2, 'กุมภาพันธ์': 2, 'feb': 2, 'february': 2,
  'มี.ค.': 3, 'มีค': 3, 'มีนาคม': 3, 'mar': 3, 'march': 3,
  'เม.ย.': 4, 'เมย': 4, 'เมษายน': 4, 'apr': 4, 'april': 4,
  'พ.ค.': 5, 'พค': 5, 'พฤษภาคม': 5, 'may': 5,
  'มิ.ย.': 6, 'มิย': 6, 'มิถุนายน': 6, 'jun': 6, 'june': 6,
  'ก.ค.': 7, 'กค': 7, 'กรกฎาคม': 7, 'jul': 7, 'july': 7,
  'ส.ค.': 8, 'สค': 8, 'สิงหาคม': 8, 'aug': 8, 'august': 8,
  'ก.ย.': 9, 'กย': 9, 'กันยายน': 9, 'sep': 9, 'sept': 9, 'september': 9,
  'ต.ค.': 10, 'ตค': 10, 'ตุลาคม': 10, 'oct': 10, 'october': 10,
  'พ.ย.': 11, 'พย': 11, 'พฤศจิกายน': 11, 'nov': 11, 'november': 11,
  'ธ.ค.': 12, 'ธค': 12, 'ธันวาคม': 12, 'dec': 12, 'december': 12,
};

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

function normalizeThaiDigits(input: string): string {
  return input.replace(/[๐-๙]/g, (ch) => {
    const idx = THAI_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function isValidThaiCitizenId(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits[i]) * (13 - i);
  }
  const check = (11 - (sum % 11)) % 10;
  return check === Number(digits[12]);
}

function extractCitizenId(text: string): string {
  const normalized = normalizeThaiDigits(text);
  const candidates: string[] = [];

  // Look for formatted or spaced 13-digit sequences on each line
  const lines = normalized.split(/\r?\n/);
  for (const line of lines) {
    const matches = line.match(/(?:\d[\s\-./]*){13}/g);
    if (matches) {
      for (const m of matches) {
        const digits = m.replace(/\D/g, '');
        if (digits.length === 13) {
          candidates.push(digits);
        }
      }
    }
  }

  // Fallback: any 13 consecutive digits across normalized text
  const flatMatches = normalized.replace(/[^\d\n]/g, '').match(/\d{13}/g);
  if (flatMatches) {
    candidates.push(...flatMatches);
  }

  const valid = candidates.find((c) => isValidThaiCitizenId(c));
  if (valid) return valid;
  return candidates[0] || '';
}

function normalizeTitleAndSex(rawTitle: string): { title: string; sex: string } {
  const cleaned = rawTitle.replace(/\s+/g, '').trim();
  if (/^(?:นางสาว|น\.ส\.?|นส\.?)$/.test(cleaned)) {
    return { title: 'นางสาว', sex: 'หญิง' };
  }
  if (cleaned === 'นาง') {
    return { title: 'นาง', sex: 'หญิง' };
  }
  if (cleaned === 'นาย') {
    return { title: 'นาย', sex: 'ชาย' };
  }
  if (/^(?:เด็กชาย|ด\.ช\.?|ดช\.?)$/.test(cleaned)) {
    return { title: 'อื่นๆ', sex: 'ชาย' };
  }
  if (/^(?:เด็กหญิง|ด\.ญ\.?|ดญ\.?)$/.test(cleaned)) {
    return { title: 'อื่นๆ', sex: 'หญิง' };
  }
  return { title: cleaned ? 'อื่นๆ' : '', sex: '' };
}

function extractNameAndSex(text: string): { title: string; firstName: string; lastName: string; sex: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const titlePattern = /(นางสาว|น\.ส\.|นาง|นาย|เด็กชาย|ด\.ช\.|เด็กหญิง|ด\.ญ\.)\s*([ก-ฮะ-์]+)(?:\s+([ก-ฮะ-์]+))?/;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // Skip noise lines that describe headers rather than actual name if no Thai name follows
    const strippedLine = line
      .replace(/ชื่อตัวและชื่อสกุล/g, '')
      .replace(/ชื่อตัว/g, '')
      .replace(/ชื่อสกุล/g, '')
      .trim();

    const match = strippedLine.match(titlePattern);
    if (match) {
      const { title, sex } = normalizeTitleAndSex(match[1]);
      const firstName = (match[2] || '').replace(/[^\u0E00-\u0E7F]/g, '');
      let lastName = (match[3] || '').replace(/[^\u0E00-\u0E7F]/g, '');

      // Occasionally surname wraps onto the next line
      if (!lastName && i + 1 < lines.length) {
        const nextThaiOnly = lines[i + 1].match(/^([ก-ฮะ-์]{2,})$/);
        if (nextThaiOnly && !/^(?:เกิด|ที่อยู่|วัน|ตลอดชีพ|Name)/.test(nextThaiOnly[1])) {
          lastName = nextThaiOnly[1];
        }
      }

      if (firstName.length >= 2) {
        return { title, firstName, lastName, sex };
      }
    }
  }

  return { title: '', firstName: '', lastName: '', sex: '' };
}

function formatIsoDate(yearAd: number, month: number, day: number): string {
  if (yearAd < 1900 || yearAd > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  const dt = new Date(Date.UTC(yearAd, month - 1, day));
  if (dt.getUTCFullYear() !== yearAd || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return '';
  }
  return `${yearAd}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractDob(text: string): string {
  const normalized = normalizeThaiDigits(text);
  const lines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const monthKeys = Object.keys(THAI_MONTH_MAP).sort((a, b) => b.length - a.length);
  const escapedMonths = monthKeys.map((k) => k.replace(/\./g, '\\.?')).join('|');
  const dateRegex = new RegExp(`(\\d{1,2})\\s*(${escapedMonths})\\.?\\s*(\\d{4})`, 'i');

  const parseDateFromLine = (line: string): string => {
    const match = line.match(dateRegex);
    if (!match) return '';
    const day = parseInt(match[1], 10);
    const rawMonth = match[2].toLowerCase().replace(/\s+/g, '');
    const month =
      THAI_MONTH_MAP[rawMonth] ||
      THAI_MONTH_MAP[`${rawMonth}.`] ||
      THAI_MONTH_MAP[rawMonth.replace(/\./g, '')];
    let year = parseInt(match[3], 10);
    if (!month) return '';
    if (year > 2400) year -= 543;
    return formatIsoDate(year, month, day);
  };

  // 1. Prefer lines explicitly mentioning birth date
  for (const line of lines) {
    if (/(?:เกิดวันที่|เกิด|date\s*of\s*birth|birth)/i.test(line)) {
      const parsed = parseDateFromLine(line);
      if (parsed) return parsed;
    }
  }

  // 2. Fallback: find all dates excluding issue/expiry lines and pick plausible DOB (not recent issue/future expiry)
  const currentYear = new Date().getFullYear();
  const candidates: string[] = [];
  for (const line of lines) {
    if (/(?:ออกบัตร|หมดอายุ|issue|expiry)/i.test(line)) continue;
    const parsed = parseDateFromLine(line);
    if (parsed) {
      const y = parseInt(parsed.slice(0, 4), 10);
      if (y >= 1910 && y <= currentYear) {
        candidates.push(parsed);
      }
    }
  }

  if (candidates.length > 0) {
    candidates.sort();
    return candidates[0];
  }

  return '';
}

function extractAddress(text: string): {
  address: string;
  subdistrict: string;
  district: string;
  province: string;
} {
  const normalized = normalizeThaiDigits(text);
  const lines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let startIdx = lines.findIndex((l) => /ที่อยู่/.test(l));
  if (startIdx < 0) {
    startIdx = lines.findIndex((l) => /(?:ต\.|ตำบล|แขวง|อ\.|อำเภอ|เขต|จ\.|จังหวัด)/.test(l));
  }
  if (startIdx < 0) {
    return { address: '', subdistrict: '', district: '', province: '' };
  }

  const addressChunks: string[] = [];
  for (let i = startIdx; i < Math.min(lines.length, startIdx + 4); i += 1) {
    const l = lines[i];
    if (i > startIdx && /(?:วันออกบัตร|วันบัตรหมดอายุ|date\s*of\s*issue|expiry|เจ้าพนักงาน)/i.test(l)) {
      break;
    }
    addressChunks.push(l);
  }

  let joined = addressChunks
    .join(' ')
    .replace(/^.*?ที่อยู่\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  let subdistrict = '';
  let district = '';
  let province = '';

  // Province
  const bkkMatch = joined.match(/(กรุงเทพมหานคร|กรุงเทพฯ|กทม\.?)/);
  if (bkkMatch) {
    province = 'กรุงเทพมหานคร';
    joined = joined.replace(bkkMatch[0], ' ');
  } else {
    const provMatch = joined.match(/(?:จ\.|จังหวัด)\s*([ก-ฮะ-์]+)/);
    if (provMatch) {
      province = provMatch[1];
      joined = joined.replace(provMatch[0], ' ');
    }
  }

  // District
  const distMatch = joined.match(/(?:อ\.|อำเภอ|เขต)\s*([ก-ฮะ-์]+)/);
  if (distMatch) {
    district = distMatch[1];
    joined = joined.replace(distMatch[0], ' ');
  }

  // Subdistrict
  const subMatch = joined.match(/(?:ต\.|ตำบล|แขวง)\s*([ก-ฮะ-์]+)/);
  if (subMatch) {
    subdistrict = subMatch[1];
    joined = joined.replace(subMatch[0], ' ');
  }

  const address = joined
    .replace(/\s+/g, ' ')
    .replace(/[.,-]+$/g, '')
    .trim();

  return { address, subdistrict, district, province };
}

function loadPreprocessedCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const targetWidth = Math.max(1200, Math.min(1800, img.naturalWidth || img.width));
      const scale = targetWidth / Math.max(1, img.naturalWidth || img.width);
      const targetHeight = Math.round((img.naturalHeight || img.height) * scale);

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('ไม่สามารถประมวลผลภาพได้'));
        return;
      }

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const data = imageData.data;

      // Grayscale + gentle contrast boost to preserve thin Thai tone marks
      const contrast = 1.35;
      const intercept = 128 * (1 - contrast);
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const boosted = Math.max(0, Math.min(255, gray * contrast + intercept));
        data[i] = boosted;
        data[i + 1] = boosted;
        data[i + 2] = boosted;
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('ไม่สามารถอ่านรูปภาพที่เลือกได้'));
    img.src = dataUrl;
  });
}

export async function parseThaiIdOcrText(rawText: string): Promise<ThaiIdOcrResult> {
  const cid = extractCitizenId(rawText);
  const { title, firstName, lastName, sex } = extractNameAndSex(rawText);
  const dob = extractDob(rawText);
  const parsedAddr = extractAddress(rawText);

  const matchedAddr = await matchThaiAddress({
    province: parsedAddr.province,
    district: parsedAddr.district,
    subdistrict: parsedAddr.subdistrict,
  });

  return {
    cid,
    title,
    firstName,
    lastName,
    dob,
    sex,
    province: matchedAddr.province || parsedAddr.province,
    district: matchedAddr.district || parsedAddr.district,
    subdistrict: matchedAddr.subdistrict || parsedAddr.subdistrict,
    address: parsedAddr.address,
    rawText,
  };
}

export async function extractThaiIdWithOfflineOcr(
  dataUrl: string,
  onProgress?: OcrProgressCallback
): Promise<ThaiIdOcrResult> {
  onProgress?.(5, 'กำลังเตรียมภาพสำหรับอ่านข้อความ...');
  const canvas = await loadPreprocessedCanvas(dataUrl);

  onProgress?.(15, 'กำลังโหลดชุดภาษาไทย-อังกฤษ (Tesseract OCR)...');
  const worker = await createWorker(['tha', 'eng'], undefined, {
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        const pct = Math.min(95, Math.max(25, Math.round(25 + (msg.progress || 0) * 70)));
        onProgress?.(pct, `กำลังอ่านข้อความจากบัตร (${Math.round((msg.progress || 0) * 100)}%)...`);
      } else if (msg.status === 'loading language traineddata') {
        const pct = Math.min(24, Math.max(15, Math.round(15 + (msg.progress || 0) * 9)));
        onProgress?.(pct, 'กำลังโหลดชุดข้อมูลภาษาไทย...');
      }
    },
  });

  try {
    const result = await worker.recognize(canvas, { rotateAuto: true });
    onProgress?.(98, 'กำลังจัดรูปแบบข้อมูลบัตรประชาชน...');
    const rawText = result?.data?.text || '';
    const parsed = await parseThaiIdOcrText(rawText);
    onProgress?.(100, 'อ่านข้อมูลสำเร็จ');
    return parsed;
  } finally {
    await worker.terminate();
  }
}
