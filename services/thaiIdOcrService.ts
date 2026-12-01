import { createWorker, PSM } from 'tesseract.js';
import { loadThaiAddressData, matchThaiAddress } from '../components/ThaiAddressSelector';

export type BwFilterMode = 'adaptive' | 'threshold' | 'grayscale';

export interface OcrEnhanceOptions {
  bwMode?: BwFilterMode;
  thresholdLevel?: number; // 70 - 200 (used when bwMode === 'threshold')
  isTightCardCrop?: boolean; // true when captured from the card guide box
}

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
  processedPreviewUrl?: string;
  rawText?: string;
}

export type OcrProgressCallback = (progressPct: number, statusText: string) => void;

interface CropRectNorm {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

interface TextLineBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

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

// Strict Thai-only cleaning for names (no English letters, digits, or symbols)
function sanitizeThaiNameToken(token: string): string {
  return token
    .replace(/[^\u0E01-\u0E2E\u0E30-\u0E3A\u0E40-\u0E4C]/g, '')
    .replace(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4C]+/, '')
    .trim();
}

// Strict Thai + house-number cleaning for Thai addresses (no Latin letters or odd symbols)
function sanitizeThaiAddressText(raw: string): string {
  const normalized = normalizeThaiDigits(raw);
  const allowedOnly = normalized
    .replace(/[^\u0E01-\u0E2E\u0E30-\u0E3A\u0E40-\u0E4C0-9/\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = allowedOnly.split(' ').filter(Boolean);
  const cleanedTokens: string[] = [];

  for (const tok of tokens) {
    const t = tok
      .replace(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4C]+/, '')
      .replace(/^[-/]+|[-/]+$/g, '');
    if (!t) continue;

    // Never allow address-label remnants into the house address
    if (/^(?:ที่|อยู่|ที่อยู่|ทีอยู่|ที่อยุ่|ที่อย่|ท่อยู่|ท่อยุ่|ที่อปู่|ที่อย|ท่อย)$/.test(t)) {
      continue;
    }

    const hasThai = /[\u0E01-\u0E2E]/.test(t);
    const isPlausibleNumber = /^\d{1,5}(?:[/-]\d{1,4})*$/.test(t);

    if (hasThai) {
      if (t.length === 1 && !/^[มซถตอจ]$/.test(t)) continue;
      cleanedTokens.push(t);
    } else if (isPlausibleNumber) {
      cleanedTokens.push(t);
    }
  }

  return cleanedTokens.join(' ').trim();
}

export function isValidThaiCitizenId(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  if (digits[0] === '0' || digits[0] === '9') return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits[i]) * (13 - i);
  }
  const check = (11 - (sum % 11)) % 10;
  return check === Number(digits[12]);
}

function extractCitizenIdFromText(text: string): string {
  const normalized = normalizeThaiDigits(text);
  const lines = normalized.split(/\r?\n/);

  const groupedCandidates: string[] = [];
  const exact13Candidates: string[] = [];

  for (const line of lines) {
    // Pattern 1: Standard Thai ID 1-4-5-2-1 grouping: "1 4401 00123 45 6"
    const groupedMatches = line.match(/\b\d[\s-]+\d{4}[\s-]+\d{5}[\s-]+\d{2}[\s-]+\d\b/g);
    if (groupedMatches) {
      for (const m of groupedMatches) {
        const d = m.replace(/\D/g, '');
        if (d.length === 13) groupedCandidates.push(d);
      }
    }

    // Pattern 2: Contiguous or space-separated 13 digits ONLY (no letters allowed between digits!)
    const looseGroupMatches = line.match(/(?:^|\s)(\d[\s-]?\d{4}[\s-]?\d{5}[\s-]?\d{2}[\s-]?\d)(?:\s|$)/g);
    if (looseGroupMatches) {
      for (const m of looseGroupMatches) {
        const d = m.replace(/\D/g, '');
        if (d.length === 13) groupedCandidates.push(d);
      }
    }

    const contiguousMatches = line.match(/\b\d{13}\b/g);
    if (contiguousMatches) {
      exact13Candidates.push(...contiguousMatches);
    }
  }

  // Strictly prioritize Modulo-11 valid grouped IDs, then any Modulo-11 valid IDs
  const validGrouped = groupedCandidates.find((c) => isValidThaiCitizenId(c));
  if (validGrouped) return validGrouped;

  const validExact = exact13Candidates.find((c) => isValidThaiCitizenId(c));
  if (validExact) return validExact;

  // Fallback: single best 13-digit group ONLY (never stitch random numbers across words!)
  return groupedCandidates[0] || exact13Candidates[0] || '';
}

function normalizeTitleAndSex(rawTitle: string): { title: string; sex: string } {
  const cleaned = rawTitle.replace(/[\s.]+/g, '').trim();
  if (/^(?:นางสาว|นส)$/.test(cleaned)) {
    return { title: 'นางสาว', sex: 'หญิง' };
  }
  if (/^(?:นาง|มาง)$/.test(cleaned)) {
    return { title: 'นาง', sex: 'หญิง' };
  }
  if (/^(?:นาย|นาบ|นาข|น1ย)$/.test(cleaned)) {
    return { title: 'นาย', sex: 'ชาย' };
  }
  if (/^(?:เด็กชาย|ดช)$/.test(cleaned)) {
    return { title: 'อื่นๆ', sex: 'ชาย' };
  }
  if (/^(?:เด็กหญิง|ดญ)$/.test(cleaned)) {
    return { title: 'อื่นๆ', sex: 'หญิง' };
  }
  return { title: '', sex: '' };
}

function detectEnglishTitleHint(text: string): { title: string; sex: string } {
  if (/\b(?:Miss|Ms\.?)\b/i.test(text)) return { title: 'นางสาว', sex: 'หญิง' };
  if (/\bMrs\.?\b/i.test(text)) return { title: 'นาง', sex: 'หญิง' };
  if (/\bMr\.?\b/i.test(text)) return { title: 'นาย', sex: 'ชาย' };
  if (/\bMaster\b/i.test(text)) return { title: 'อื่นๆ', sex: 'ชาย' };
  return { title: '', sex: '' };
}

function isTitleOrHeaderNoise(word: string): boolean {
  return /^(?:นาย|นาง|นางสาว|นส|เด็กชาย|ดช|เด็กหญิง|ดญ|บัตร|ประจำ|ตัว|ประชาชน|บัตรประจำตัวประชาชน|ชื่อ|ชื่อตัว|ชื่อสกุล|ชื่อตัวและชื่อสกุล|ซื่อ|ชือ|และ|สกุล|สกล|ตัว|ต้ว|เกิด|เกิดวันที่|วัน|วันที่|ที่อยู่|ศาสนา|พุทธ|อิสลาม|คริสต์|เจ้าพนักงาน|ออกบัตร|วันออกบัตร|หมดอายุ|วันบัตรหมดอายุ|ตลอดชีพ|แห่ง|ประเทศ|ไทย|ประเทศไทย|เลขประจำตัว|เลขประจำตัวประชาชน)$/.test(
    word
  );
}

function stripNameHeaderNoise(line: string): string {
  return line
    .replace(/ชื่อ\s*ตัว\s*และ\s*ชื่อ\s*สกุล/g, ' ')
    .replace(/(?:ซื่อ|ชื่อ|ชือ)\s*(?:ตัว|ต้ว)?\s*(?:และ)?\s*(?:ซื่อ|ชื่อ|ชือ)?\s*(?:สกุล|สกล|สกลุ)?/g, ' ')
    .replace(/บัตรประจำตัวประชาชน/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTitlePrefixFromWord(word: string): { title: string; sex: string; remainder: string } | null {
  const prefixes: Array<{ regex: RegExp; title: string; sex: string }> = [
    { regex: /^(นางสาว|น\.ส\.?|นส\.?)(.+)$/, title: 'นางสาว', sex: 'หญิง' },
    { regex: /^(เด็กหญิง|ด\.ญ\.?|ดญ\.?)(.+)$/, title: 'อื่นๆ', sex: 'หญิง' },
    { regex: /^(เด็กชาย|ด\.ช\.?|ดช\.?)(.+)$/, title: 'อื่นๆ', sex: 'ชาย' },
    { regex: /^(นาง)(.+)$/, title: 'นาง', sex: 'หญิง' },
    { regex: /^(นาย)(.+)$/, title: 'นาย', sex: 'ชาย' },
  ];
  for (const p of prefixes) {
    const m = word.match(p.regex);
    if (m) {
      const rem = sanitizeThaiNameToken(m[2]);
      if (rem.length >= 2 && !isTitleOrHeaderNoise(rem)) {
        return { title: p.title, sex: p.sex, remainder: rem };
      }
    }
  }
  return null;
}

function extractNameFromZoneText(
  nameZoneText: string,
  englishHintText: string
): { title: string; firstName: string; lastName: string; sex: string } {
  const enHint = detectEnglishTitleHint(englishHintText);
  const lines = nameZoneText
    .split(/\r?\n/)
    .map((l) => stripNameHeaderNoise(l))
    .filter(Boolean);

  // Build ordered clean Thai tokens from the Name zone
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Check explicit Thai title first
    const titleMatch = line.match(
      /(นางสาว|น\s*\.?\s*ส\s*\.?|นาง|นาย|เด็กชาย|ด\s*\.?\s*ช\s*\.?|เด็กหญิง|ด\s*\.?\s*ญ\s*\.?)\s*([\u0E01-\u0E4C]+)(?:\s+([\u0E01-\u0E4C]+))?/
    );
    if (titleMatch) {
      const { title, sex } = normalizeTitleAndSex(titleMatch[1]);
      let firstName = sanitizeThaiNameToken(titleMatch[2] || '');
      let lastName = sanitizeThaiNameToken(titleMatch[3] || '');

      if (isTitleOrHeaderNoise(firstName)) firstName = '';
      if (isTitleOrHeaderNoise(lastName)) lastName = '';

      if (firstName && !lastName && i + 1 < lines.length) {
        const nextClean = lines[i + 1]
          .split(/\s+/)
          .map(sanitizeThaiNameToken)
          .filter((w) => w.length >= 2 && !isTitleOrHeaderNoise(w));
        if (nextClean.length === 1) {
          lastName = nextClean[0];
        }
      }

      if (firstName.length >= 2) {
        return {
          title: title || enHint.title,
          firstName,
          lastName,
          sex: sex || enHint.sex,
        };
      }
    }
  }

  // Fallback within Name Zone: collect pure Thai tokens excluding title/header words
  const allTokens: string[] = [];
  let detectedTitle = enHint.title;
  let detectedSex = enHint.sex;

  for (const line of lines) {
    for (const rawWord of line.split(/\s+/)) {
      const cw = sanitizeThaiNameToken(rawWord);
      if (!cw) continue;

      const titleCheck = normalizeTitleAndSex(cw);
      if (titleCheck.title && cw.length <= 8) {
        if (!detectedTitle) detectedTitle = titleCheck.title;
        if (!detectedSex) detectedSex = titleCheck.sex;
        continue;
      }

      const splitPref = splitTitlePrefixFromWord(cw);
      if (splitPref) {
        if (!detectedTitle) detectedTitle = splitPref.title;
        if (!detectedSex) detectedSex = splitPref.sex;
        allTokens.push(splitPref.remainder);
        continue;
      }

      if (cw.length >= 2 && !isTitleOrHeaderNoise(cw)) {
        allTokens.push(cw);
      }
    }
  }

  return {
    title: detectedTitle,
    firstName: allTokens[0] || '',
    lastName: allTokens[1] || '',
    sex: detectedSex,
  };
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

  for (const line of lines) {
    if (/(?:เกิดวันที่|เกิด|date\s*of\s*birth|birth)/i.test(line)) {
      const parsed = parseDateFromLine(line);
      if (parsed) return parsed;
    }
  }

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

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function findFuzzyMatchInPool(pool: string[], token: string): string {
  if (!token || token.length < 2 || pool.length === 0) return '';
  const exact = pool.find((p) => p === token);
  if (exact) return exact;

  const contained = pool.find((p) => token.includes(p) || p.includes(token));
  if (contained) return contained;

  let best = '';
  let bestScore = 0;
  for (const candidate of pool) {
    const maxLen = Math.max(candidate.length, token.length);
    const dist = levenshtein(candidate, token);
    const score = 1 - dist / maxLen;
    if (score >= 0.72 && score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

async function parseAddressBlockText(rawAddrText: string): Promise<{
  address: string;
  subdistrict: string;
  district: string;
  province: string;
}> {
  const normalized = normalizeThaiDigits(rawAddrText);
  const rawLines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Strictly drop any issue/expiry date lines that might bleed into the bottom edge
  const filteredLines = rawLines.filter(
    (l) => !/(?:วันออกบัตร|วันบัตรหมดอายุ|ออกบัตร|หมดอายุ|ตลอดชีพ|เจ้าพนักงาน)/.test(l)
  );

  // Strip the label "ที่อยู่" (including common OCR variations) so only content AFTER it remains
  let joined = filteredLines
    .join(' ')
    .replace(/^.*?(?:ที่อยู่|ทีอยู่|ที่อยุ่|ที่อย่|ท่อยู่|ท่อยุ่|ที่อปู่|ท่อยุ|ที่อย|ท่อย)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  let subdistrict = '';
  let district = '';
  let province = '';

  const bkkMatch = joined.match(/(กรุงเทพมหานคร|กรุงเทพฯ|กทม\.?)/);
  if (bkkMatch) {
    province = 'กรุงเทพมหานคร';
    joined = joined.replace(bkkMatch[0], ' ');
  } else {
    const provMatch = joined.match(/(?:จ\.|จังหวัด)\s*([\u0E01-\u0E4C]{2,})/);
    if (provMatch) {
      province = sanitizeThaiNameToken(provMatch[1]);
      joined = joined.replace(provMatch[0], ' ');
    }
  }

  const distMatch = joined.match(/(?:อ\.|อำเภอ|เขต)\s*([\u0E01-\u0E4C]{2,})/);
  if (distMatch) {
    district = sanitizeThaiNameToken(distMatch[1]);
    joined = joined.replace(distMatch[0], ' ');
  }

  const subMatch = joined.match(/(?:ต\.|ตำบล|แขวง)\s*([\u0E01-\u0E4C]{2,})/);
  if (subMatch) {
    subdistrict = sanitizeThaiNameToken(subMatch[1]);
    joined = joined.replace(subMatch[0], ' ');
  }

  try {
    const dataset = await loadThaiAddressData();
    const thaiTokens = joined
      .split(/\s+/)
      .map(sanitizeThaiNameToken)
      .filter((t) => t.length >= 2 && !/^(?:หมู่|หมู่ที่|ซอย|ถนน|ตรอก|บ้าน|ที่อยู่)$/.test(t));

    if (!province) {
      const provinces = Array.from(new Set(dataset.map((d) => d.province)));
      for (const t of [...thaiTokens].reverse()) {
        const hit = findFuzzyMatchInPool(provinces, t);
        if (hit) {
          province = hit;
          joined = joined.replace(t, ' ');
          break;
        }
      }
    }

    if (province && !district) {
      const amphoePool = Array.from(
        new Set(dataset.filter((d) => d.province === province).map((d) => d.amphoe))
      );
      for (const t of [...thaiTokens].reverse()) {
        const hit = findFuzzyMatchInPool(amphoePool, t);
        if (hit) {
          district = hit;
          joined = joined.replace(t, ' ');
          break;
        }
      }
    }

    if (province && district && !subdistrict) {
      const tambonPool = Array.from(
        new Set(
          dataset
            .filter((d) => d.province === province && d.amphoe === district)
            .map((d) => d.district)
        )
      );
      for (const t of [...thaiTokens].reverse()) {
        const hit = findFuzzyMatchInPool(tambonPool, t);
        if (hit) {
          subdistrict = hit;
          joined = joined.replace(t, ' ');
          break;
        }
      }
    }
  } catch {
    // Ignore address dataset fetch errors
  }

  const matchedAddr = await matchThaiAddress({
    province,
    district,
    subdistrict,
  });

  const preClean = joined.replace(/(?:^|\s)(?:ต|อ|จ|ตำบล|อำเภอ|จังหวัด|แขวง|เขต)\.?(?=\s|$)/g, ' ');
  const address = sanitizeThaiAddressText(preClean);

  return {
    address,
    subdistrict: sanitizeThaiNameToken(matchedAddr.subdistrict || subdistrict),
    district: sanitizeThaiNameToken(matchedAddr.district || district),
    province: sanitizeThaiNameToken(matchedAddr.province || province),
  };
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไม่สามารถอ่านรูปภาพที่เลือกได้'));
    img.src = dataUrl;
  });
}

function createRotatedImageCanvas(img: HTMLImageElement, rotateRadians = 0): HTMLCanvasElement {
  const baseW = Math.max(1500, Math.min(2000, img.naturalWidth || img.width));
  const scale = baseW / Math.max(1, img.naturalWidth || img.width);
  const baseH = Math.round((img.naturalHeight || img.height) * scale);

  const absCos = Math.abs(Math.cos(rotateRadians));
  const absSin = Math.abs(Math.sin(rotateRadians));
  const rotW = Math.round(baseW * absCos + baseH * absSin);
  const rotH = Math.round(baseW * absSin + baseH * absCos);

  const canvas = document.createElement('canvas');
  canvas.width = rotW;
  canvas.height = rotH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถประมวลผลภาพได้');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, rotW, rotH);
  ctx.save();
  ctx.translate(rotW / 2, rotH / 2);
  ctx.rotate(rotateRadians);
  ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
  ctx.restore();
  return canvas;
}

function processCanvasBw(
  sourceCanvas: HTMLCanvasElement,
  mode: BwFilterMode = 'adaptive',
  thresholdLevel = 135,
  cropNorm?: CropRectNorm
): HTMLCanvasElement {
  const sx = cropNorm ? Math.max(0, Math.floor(sourceCanvas.width * cropNorm.x)) : 0;
  const sy = cropNorm ? Math.max(0, Math.floor(sourceCanvas.height * cropNorm.y)) : 0;
  const sw = cropNorm
    ? Math.max(1, Math.min(sourceCanvas.width - sx, Math.ceil(sourceCanvas.width * cropNorm.w)))
    : sourceCanvas.width;
  const sh = cropNorm
    ? Math.max(1, Math.min(sourceCanvas.height - sy, Math.ceil(sourceCanvas.height * cropNorm.h)))
    : sourceCanvas.height;

  // Upscale small zone crops so Tesseract reads 6pt/7pt Thai vowels sharply
  const upscale = cropNorm && sw < 1100 ? Math.min(2.2, 1200 / sw) : 1;
  const outW = Math.round(sw * upscale);
  const outH = Math.round(sh * upscale);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถประมวลผลภาพได้');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

  const imageData = ctx.getImageData(0, 0, outW, outH);
  const data = imageData.data;
  const totalPixels = outW * outH;
  const gray = new Uint8Array(totalPixels);

  for (let p = 0, i = 0; p < totalPixels; p += 1, i += 4) {
    gray[p] = Math.round(0.25 * data[i] + 0.62 * data[i + 1] + 0.13 * data[i + 2]);
  }

  if (mode === 'grayscale') {
    const contrast = 1.45;
    const intercept = 128 * (1 - contrast);
    for (let p = 0; p < totalPixels; p += 1) {
      const val = Math.max(0, Math.min(255, Math.round(gray[p] * contrast + intercept)));
      const p4 = p * 4;
      data[p4] = val;
      data[p4 + 1] = val;
      data[p4 + 2] = val;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  if (mode === 'threshold') {
    for (let p = 0; p < totalPixels; p += 1) {
      const val = gray[p] < thresholdLevel ? 0 : 255;
      const p4 = p * 4;
      data[p4] = val;
      data[p4 + 1] = val;
      data[p4 + 2] = val;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  const integral = new Int32Array((outW + 1) * (outH + 1));
  const stride = outW + 1;
  for (let y = 1; y <= outH; y += 1) {
    let rowSum = 0;
    const gRowOffset = (y - 1) * outW;
    const iRowOffset = y * stride;
    const prevRowOffset = (y - 1) * stride;
    for (let x = 1; x <= outW; x += 1) {
      rowSum += gray[gRowOffset + (x - 1)];
      integral[iRowOffset + x] = integral[prevRowOffset + x] + rowSum;
    }
  }

  const radius = cropNorm ? 24 : 18;
  const delta = 14;
  for (let y = 0; y < outH; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(outH - 1, y + radius);
    for (let x = 0; x < outW; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(outW - 1, x + radius);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const localMean = sum / count;
      const idx = y * outW + x;
      const val = gray[idx] < localMean - delta ? 0 : 255;
      const p4 = idx * 4;
      data[p4] = val;
      data[p4 + 1] = val;
      data[p4 + 2] = val;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function collectLineBoxes(data: any): TextLineBox[] {
  const lines: TextLineBox[] = [];
  if (!data?.blocks) return lines;
  for (const block of data.blocks) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const txt = String(line.text || '').trim();
        if (txt && line.bbox) {
          lines.push({
            text: txt,
            x0: line.bbox.x0,
            y0: line.bbox.y0,
            x1: line.bbox.x1,
            y1: line.bbox.y1,
          });
        }
      }
    }
  }
  return lines;
}

/**
 * Estimates normalized card bounding box (0..1) inside an arbitrary uploaded photo
 * using known Thai ID card anchor lines, or returns full frame when card is already cropped.
 */
function estimateCardBoxFromAnchors(
  lines: TextLineBox[],
  imgW: number,
  imgH: number
): CropRectNorm | null {
  if (lines.length === 0 || imgW <= 0 || imgH <= 0) return null;

  const cidLine = lines.find((l) => /\d[\s-]+\d{4}[\s-]+\d{5}[\s-]+\d{2}[\s-]+\d/.test(normalizeThaiDigits(l.text)));
  const birthLine = lines.find((l) => /(?:เกิด|Birth)/i.test(l.text));
  const issueLine = lines.find((l) => /(?:วันออกบัตร|Issue|หมดอายุ|Expiry)/i.test(l.text));

  if (cidLine && (birthLine || issueLine)) {
    // On Thai ID card: CID center Y is ~0.20, Birth Y is ~0.50, Issue Y is ~0.88
    const cidCenterY = (cidLine.y0 + cidLine.y1) / 2;
    let cardTop = cidCenterY - imgH * 0.2;
    let cardH = imgH;

    if (issueLine) {
      const issueCenterY = (issueLine.y0 + issueLine.y1) / 2;
      cardH = (issueCenterY - cidCenterY) / 0.68;
      cardTop = cidCenterY - cardH * 0.2;
    } else if (birthLine) {
      const birthCenterY = (birthLine.y0 + birthLine.y1) / 2;
      cardH = (birthCenterY - cidCenterY) / 0.3;
      cardTop = cidCenterY - cardH * 0.2;
    }

    if (cardH > imgH * 0.25 && cardH <= imgH * 1.15) {
      // CID spans roughly x=0.35..0.85
      const cidW = cidLine.x1 - cidLine.x0;
      const cardW = Math.max(cardH * 1.586, cidW / 0.48);
      const cardLeft = cidLine.x0 - cardW * 0.36;

      return {
        x: Math.max(0, cardLeft / imgW),
        y: Math.max(0, cardTop / imgH),
        w: Math.min(1 - Math.max(0, cardLeft / imgW), cardW / imgW),
        h: Math.min(1 - Math.max(0, cardTop / imgH), cardH / imgH),
      };
    }
  }

  return null;
}

function subCrop(parent: CropRectNorm, child: CropRectNorm): CropRectNorm {
  return {
    x: parent.x + parent.w * child.x,
    y: parent.y + parent.h * child.y,
    w: parent.w * child.w,
    h: parent.h * child.h,
  };
}

export async function renderBlackAndWhitePreview(
  dataUrl: string,
  mode: BwFilterMode = 'adaptive',
  thresholdLevel = 135
): Promise<string> {
  const img = await loadImageElement(dataUrl);
  const rotated = createRotatedImageCanvas(img, 0);
  const canvas = processCanvasBw(rotated, mode, thresholdLevel);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export async function extractThaiIdWithOfflineOcr(
  dataUrl: string,
  onProgress?: OcrProgressCallback,
  options?: OcrEnhanceOptions
): Promise<ThaiIdOcrResult> {
  const bwMode = options?.bwMode || 'adaptive';
  const thresholdLevel = options?.thresholdLevel ?? 135;

  onProgress?.(5, 'กำลังแปลงภาพเป็นขาวดำลดแสงสะท้อน...');
  const img = await loadImageElement(dataUrl);
  const baseCanvas = createRotatedImageCanvas(img, 0);

  const previewBwCanvas = processCanvasBw(baseCanvas, bwMode, thresholdLevel);
  const processedPreviewUrl = previewBwCanvas.toDataURL('image/jpeg', 0.9);

  const aspect = baseCanvas.width / Math.max(1, baseCanvas.height);
  const looksLikeCroppedCard = Boolean(options?.isTightCardCrop) || (aspect >= 1.4 && aspect <= 1.78);

  onProgress?.(12, 'กำลังโหลดระบบอ่านภาษาไทย-อังกฤษ...');
  let stagePct = 15;
  let stageLabel = 'กำลังสแกนตำแหน่งข้อมูลบนบัตร...';

  const worker = await createWorker(['tha', 'eng'], undefined, {
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        const pct = Math.min(96, Math.max(stagePct, Math.round(stagePct + (msg.progress || 0) * 14)));
        onProgress?.(pct, stageLabel);
      }
    },
  });

  try {
    // Pass 1: Orientation & anchor lines (with blocks enabled!)
    stagePct = 15;
    stageLabel = 'กำลังตรวจตำแหน่งข้อมูลบนบัตร (รอบที่ 1)...';
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    });
    const fullScanCanvas =
      bwMode === 'grayscale'
        ? processCanvasBw(baseCanvas, 'grayscale', thresholdLevel)
        : previewBwCanvas;
    const res1 = await worker.recognize(fullScanCanvas, { rotateAuto: true }, { text: true, blocks: true });
    const rawFull1 = res1?.data?.text || '';
    const detectedAngle = res1?.data?.rotateRadians || 0;

    const rotatedCanvas =
      Math.abs(detectedAngle) > 0.05 ? createRotatedImageCanvas(img, detectedAngle) : baseCanvas;

    // Determine card bounds
    let cardBox: CropRectNorm = { x: 0, y: 0, w: 1, h: 1 };
    if (!looksLikeCroppedCard) {
      const lines1 = collectLineBoxes(res1?.data);
      const estimated = estimateCardBoxFromAnchors(lines1, fullScanCanvas.width, fullScanCanvas.height);
      if (estimated) {
        cardBox = estimated;
      }
    }

    const activeBwMode: BwFilterMode = bwMode === 'grayscale' ? 'adaptive' : bwMode;

    // Zone crops matching standard Thai National ID Card geometry
    // 1) CID strip (top-center-right): x 32%..90%, y 11%..30%
    const cidZone = subCrop(cardBox, { x: 0.32, y: 0.11, w: 0.58, h: 0.19 });
    // 2) Thai Name strip: x 20%..76%, y 24%..42%
    const nameZone = subCrop(cardBox, { x: 0.2, y: 0.24, w: 0.56, h: 0.18 });
    // 3) DOB strip: x 32%..74%, y 43%..59%
    const dobZone = subCrop(cardBox, { x: 0.32, y: 0.43, w: 0.42, h: 0.16 });
    // 4) Address strip (strictly above Issue/Expiry date row at y >= 83%): x 5%..71%, y 62%..82.5%
    const addrZone = subCrop(cardBox, { x: 0.05, y: 0.62, w: 0.66, h: 0.205 });

    // --- Pass 2: Strict Digit-Only CID Zone ---
    stagePct = 34;
    stageLabel = 'กำลังอ่านเลขบัตรประชาชน 13 หลัก...';
    await worker.reinitialize('eng');
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
      tessedit_char_whitelist: '0123456789 ',
    });

    const cidBwCanvas = processCanvasBw(rotatedCanvas, activeBwMode, thresholdLevel, cidZone);
    const resCidBw = await worker.recognize(cidBwCanvas, { rotateAuto: false });
    let cid = extractCitizenIdFromText(resCidBw?.data?.text || '');

    if (!isValidThaiCitizenId(cid)) {
      const cidGrayCanvas = processCanvasBw(rotatedCanvas, 'grayscale', thresholdLevel, cidZone);
      const resCidGray = await worker.recognize(cidGrayCanvas, { rotateAuto: false });
      const grayCid = extractCitizenIdFromText(resCidGray?.data?.text || '');
      if (isValidThaiCitizenId(grayCid) || !cid) {
        cid = grayCid || cid;
      }
    }

    if (!isValidThaiCitizenId(cid)) {
      const fallbackCid = extractCitizenIdFromText(rawFull1);
      if (isValidThaiCitizenId(fallbackCid) || !cid) {
        cid = fallbackCid || cid;
      }
    }

    // --- Pass 3: Thai-Only Name Zone & Address Zone ---
    stagePct = 52;
    stageLabel = 'กำลังอ่านชื่อ-นามสกุล (เฉพาะภาษาไทย)...';
    await worker.reinitialize('tha');
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: '1',
    });

    const nameBwCanvas = processCanvasBw(rotatedCanvas, activeBwMode, thresholdLevel, nameZone);
    const resNameBw = await worker.recognize(nameBwCanvas, { rotateAuto: false });
    let rawNameText = resNameBw?.data?.text || '';
    let nameParsed = extractNameFromZoneText(rawNameText, rawFull1);

    if (!nameParsed.firstName || !nameParsed.lastName) {
      const nameGrayCanvas = processCanvasBw(rotatedCanvas, 'grayscale', thresholdLevel, nameZone);
      const resNameGray = await worker.recognize(nameGrayCanvas, { rotateAuto: false });
      const rawNameGray = resNameGray?.data?.text || '';
      const grayNameParsed = extractNameFromZoneText(rawNameGray, rawFull1);
      if (
        (grayNameParsed.firstName && !nameParsed.firstName) ||
        (grayNameParsed.lastName && !nameParsed.lastName)
      ) {
        nameParsed = {
          title: grayNameParsed.title || nameParsed.title,
          firstName: grayNameParsed.firstName || nameParsed.firstName,
          lastName: grayNameParsed.lastName || nameParsed.lastName,
          sex: grayNameParsed.sex || nameParsed.sex,
        };
        rawNameText = `${rawNameText}\n${rawNameGray}`.trim();
      }
    }

    // Fallback: if uploaded full image had odd margins and name still missing, try full text
    if (!nameParsed.firstName) {
      const fullFallbackName = extractNameFromZoneText(rawFull1, rawFull1);
      if (fullFallbackName.firstName) {
        nameParsed = fullFallbackName;
      }
    }

    stagePct = 70;
    stageLabel = 'กำลังอ่านที่อยู่ (เฉพาะภาษาไทย)...';
    const addrBwCanvas = processCanvasBw(rotatedCanvas, activeBwMode, thresholdLevel, addrZone);
    const resAddrBw = await worker.recognize(addrBwCanvas, { rotateAuto: false });
    let rawAddrText = resAddrBw?.data?.text || '';
    let addrParsed = await parseAddressBlockText(rawAddrText);

    if (!addrParsed.address || !addrParsed.province) {
      const addrGrayCanvas = processCanvasBw(rotatedCanvas, 'grayscale', thresholdLevel, addrZone);
      const resAddrGray = await worker.recognize(addrGrayCanvas, { rotateAuto: false });
      const rawAddrGray = resAddrGray?.data?.text || '';
      const grayAddrParsed = await parseAddressBlockText(rawAddrGray);

      addrParsed = {
        address: addrParsed.address || grayAddrParsed.address,
        subdistrict: addrParsed.subdistrict || grayAddrParsed.subdistrict,
        district: addrParsed.district || grayAddrParsed.district,
        province: addrParsed.province || grayAddrParsed.province,
      };
      rawAddrText = `${rawAddrText}\n${rawAddrGray}`.trim();
    }

    // --- Pass 4: DOB Zone (tha+eng) ---
    stagePct = 86;
    stageLabel = 'กำลังตรวจสอบวันเกิด...';
    let dob = extractDob(rawFull1);
    if (!dob) {
      await worker.reinitialize('tha+eng');
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      });
      const dobBwCanvas = processCanvasBw(rotatedCanvas, activeBwMode, thresholdLevel, dobZone);
      const resDob = await worker.recognize(dobBwCanvas, { rotateAuto: false });
      dob = extractDob(resDob?.data?.text || '');
    }

    onProgress?.(100, 'อ่านข้อมูลสำเร็จ');

    const rawSummary = [
      `[CID Zone]: ${cid || '-'}`,
      `[Name Zone]:\n${rawNameText || '-'}`,
      `[Address Zone]:\n${rawAddrText || '-'}`,
      `[Full Pass]:\n${rawFull1 || '-'}`,
    ].join('\n\n');

    return {
      cid,
      title: nameParsed.title,
      firstName: sanitizeThaiNameToken(nameParsed.firstName),
      lastName: sanitizeThaiNameToken(nameParsed.lastName),
      dob,
      sex: nameParsed.sex,
      province: sanitizeThaiNameToken(addrParsed.province),
      district: sanitizeThaiNameToken(addrParsed.district),
      subdistrict: sanitizeThaiNameToken(addrParsed.subdistrict),
      address: sanitizeThaiAddressText(addrParsed.address),
      processedPreviewUrl,
      rawText: rawSummary,
    };
  } finally {
    await worker.terminate();
  }
}
