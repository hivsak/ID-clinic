import { createWorker, PSM } from 'tesseract.js';
import { loadThaiAddressData, matchThaiAddress } from '../components/ThaiAddressSelector';

export type BwFilterMode = 'adaptive' | 'threshold' | 'grayscale';

export interface OcrEnhanceOptions {
  bwMode?: BwFilterMode;
  thresholdLevel?: number; // 80 - 200 (used when bwMode === 'threshold')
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
  // Keep only Thai letters/marks, ASCII digits 0-9, '/', '-', and spaces
  const allowedOnly = normalized
    .replace(/[^\u0E01-\u0E2E\u0E30-\u0E3A\u0E40-\u0E4C0-9/\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = allowedOnly.split(' ').filter(Boolean);
  const cleanedTokens: string[] = [];

  for (const tok of tokens) {
    // Clean orphaned leading vowels on Thai tokens
    const t = tok
      .replace(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4C]+/, '')
      .replace(/^[-/]+|[-/]+$/g, '');
    if (!t) continue;

    const hasThai = /[\u0E01-\u0E2E]/.test(t);
    const isPlausibleNumber = /^\d{1,5}(?:[/-]\d{1,4})*$/.test(t);

    if (hasThai) {
      // Drop single-character isolated consonant artifacts unless valid marker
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
  // First digit on Thai ID cards is 1-8
  if (digits[0] === '0' || digits[0] === '9') return false;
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

  const flatMatches = normalized.replace(/[^\d\n]/g, '').match(/\d{13}/g);
  if (flatMatches) {
    candidates.push(...flatMatches);
  }

  const valid = candidates.find((c) => isValidThaiCitizenId(c));
  if (valid) return valid;
  return candidates[0] || '';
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

function isHeaderNoiseToken(word: string): boolean {
  return /^(?:บัตร|ประจำ|ตัว|ประชาชน|บัตรประจำตัวประชาชน|ชื่อ|ชื่อตัว|ชื่อสกุล|ชื่อตัวและชื่อสกุล|และ|สกุล|เกิด|เกิดวันที่|วัน|วันที่|ที่อยู่|ศาสนา|พุทธ|อิสลาม|คริสต์|เจ้าพนักงาน|ออกบัตร|วันออกบัตร|หมดอายุ|วันบัตรหมดอายุ|ตลอดชีพ|แห่ง|ประเทศ|ไทย|ประเทศไทย|เลขประจำตัว|เลขประจำตัวประชาชน)$/.test(
    word
  );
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
      if (rem.length >= 2) {
        return { title: p.title, sex: p.sex, remainder: rem };
      }
    }
  }
  return null;
}

function extractNameAndSex(
  thaiText: string,
  mixedTextForEnglishHint: string
): {
  title: string;
  firstName: string;
  lastName: string;
  sex: string;
} {
  const lines = thaiText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const enHint = detectEnglishTitleHint(mixedTextForEnglishHint);

  // Strategy 1: Explicit Thai title anywhere in line
  const explicitTitleRegex =
    /(นางสาว|น\s*\.?\s*ส\s*\.?|นาง|นาย|เด็กชาย|ด\s*\.?\s*ช\s*\.?|เด็กหญิง|ด\s*\.?\s*ญ\s*\.?)\s*([\u0E01-\u0E4C]+)(?:\s+([\u0E01-\u0E4C]+))?/;

  for (let i = 0; i < lines.length; i += 1) {
    const cleanedLine = lines[i]
      .replace(/ชื่อ\s*ตัว\s*และ\s*ชื่อ\s*สกุล/g, ' ')
      .replace(/ชื่อ\s*ตัว/g, ' ')
      .replace(/ชื่อ\s*สกุล/g, ' ')
      .replace(/บัตรประจำตัวประชาชน/g, ' ')
      .trim();

    const match = cleanedLine.match(explicitTitleRegex);
    if (match) {
      const { title, sex } = normalizeTitleAndSex(match[1]);
      const firstName = sanitizeThaiNameToken(match[2] || '');
      let lastName = sanitizeThaiNameToken(match[3] || '');

      if (!lastName && i + 1 < lines.length) {
        const nextTokens = lines[i + 1]
          .split(/\s+/)
          .map(sanitizeThaiNameToken)
          .filter((w) => w.length >= 2 && !isHeaderNoiseToken(w));
        if (nextTokens.length === 1 && !/^(?:เกิด|ที่อยู่|ศาสนา)/.test(nextTokens[0])) {
          lastName = nextTokens[0];
        }
      }

      if (firstName.length >= 2 && !isHeaderNoiseToken(firstName)) {
        return {
          title: title || enHint.title,
          firstName,
          lastName,
          sex: sex || enHint.sex,
        };
      }
    }
  }

  // Strategy 2: Anchor around "ชื่อตัว" / "ชื่อสกุล" lines
  const candidateLines: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/(?:ชื่อ|ซื่อ|ชือ|สกุล|สกล)/.test(lines[i]) && !/บัตร/.test(lines[i])) {
      candidateLines.push(lines[i]);
      if (i + 1 < lines.length) candidateLines.push(`${lines[i]} ${lines[i + 1]}`);
    }
  }

  for (const rawCandidate of candidateLines) {
    const cleaned = rawCandidate
      .replace(/ชื่อ\s*ตัว\s*และ\s*ชื่อ\s*สกุล/g, ' ')
      .replace(/(?:ซื่อ|ชื่อ|ชือ)\s*(?:ตัว|ต้ว)?\s*(?:และ)?\s*(?:ซื่อ|ชื่อ|ชือ)?\s*(?:สกุล|สกล)?/g, ' ')
      .trim();

    const thaiTokens = cleaned
      .split(/\s+/)
      .map(sanitizeThaiNameToken)
      .filter((cw) => cw.length >= 2 && !isHeaderNoiseToken(cw));

    if (thaiTokens.length >= 2) {
      const firstNorm = normalizeTitleAndSex(thaiTokens[0]);
      if (firstNorm.title && thaiTokens[0].length <= 8) {
        return {
          title: firstNorm.title,
          firstName: thaiTokens[1] || '',
          lastName: thaiTokens[2] || '',
          sex: firstNorm.sex || enHint.sex,
        };
      }

      const splitPref = splitTitlePrefixFromWord(thaiTokens[0]);
      if (splitPref) {
        return {
          title: splitPref.title,
          firstName: splitPref.remainder,
          lastName: thaiTokens[1] || '',
          sex: splitPref.sex || enHint.sex,
        };
      }

      return {
        title: enHint.title,
        firstName: thaiTokens[0],
        lastName: thaiTokens[1] || '',
        sex: enHint.sex,
      };
    }
  }

  return { title: enHint.title, firstName: '', lastName: '', sex: enHint.sex };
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

async function extractAddress(thaiText: string): Promise<{
  address: string;
  subdistrict: string;
  district: string;
  province: string;
}> {
  const normalized = normalizeThaiDigits(thaiText);
  const lines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const addrHeaderRegex = /(?:ที่อยู่|ทีอยู่|ที่อยุ่|ที่อย่|ท่อยู่|ท่อยุ่|ที่อปู่)/;
  const adminPrefixRegex = /(?:ต\.|ตำบล|แขวง|อ\.|อำเภอ|เขต|จ\.|จังหวัด|กรุงเทพ)/;
  const housePrefixRegex = /^\d{1,4}(?:\/\d{1,4})?\s*(?:หมู่|ม\.|ซ\.|ซอย|ถ\.|ถนน|ตรอก)/;

  let startIdx = lines.findIndex((l) => addrHeaderRegex.test(l));
  if (startIdx < 0) {
    const houseIdx = lines.findIndex((l) => housePrefixRegex.test(l));
    const adminIdx = lines.findIndex((l) => adminPrefixRegex.test(l));
    if (houseIdx >= 0) {
      startIdx = houseIdx;
    } else if (adminIdx >= 0) {
      startIdx = adminIdx;
      for (let back = 1; back <= 2; back += 1) {
        const prevIdx = adminIdx - back;
        if (prevIdx < 0) break;
        const prevLine = lines[prevIdx];
        if (/(?:เกิด|วัน|ศาสนา|พุทธ|อิสลาม|คริสต์|นาย|นาง|นางสาว)/.test(prevLine)) {
          break;
        }
        if (/\d/.test(prevLine) || /(?:หมู่|ซอย|ถนน|ตรอก|บ้าน)/.test(prevLine)) {
          startIdx = prevIdx;
        }
      }
    }
  }

  if (startIdx < 0) {
    return { address: '', subdistrict: '', district: '', province: '' };
  }

  const addressChunks: string[] = [];
  for (let i = startIdx; i < Math.min(lines.length, startIdx + 5); i += 1) {
    const l = lines[i];
    if (
      i > startIdx &&
      /(?:วันออกบัตร|วันบัตรหมดอายุ|เจ้าพนักงาน|ตลอดชีพ)/.test(l)
    ) {
      break;
    }
    addressChunks.push(l);
  }

  let joined = addressChunks
    .join(' ')
    .replace(/^.*?(?:ที่อยู่|ทีอยู่|ที่อยุ่|ที่อย่|ท่อยู่|ท่อยุ่|ที่อปู่)\s*/g, '')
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
      .filter((t) => t.length >= 2 && !/^(?:หมู่|หมู่ที่|ซอย|ถนน|ตรอก|บ้าน)$/.test(t));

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
    // Ignore dataset fetch issues
  }

  const matchedAddr = await matchThaiAddress({
    province,
    district,
    subdistrict,
  });

  // Clean leftover prefix labels then strictly sanitize to Thai + numbers only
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

/**
 * Generates an enhanced B&W / anti-glare canvas from an image.
 * - 'adaptive': Local illumination normalization (divides out lamp glare/gradients) + adaptive B&W threshold
 * - 'threshold': High-contrast grayscale + controllable global B&W threshold (thresholdLevel 80..200)
 * - 'grayscale': Soft high-contrast grayscale preserving fine tone marks
 */
function buildProcessedCanvas(
  img: HTMLImageElement,
  mode: BwFilterMode = 'adaptive',
  thresholdLevel = 135,
  rotateRadians = 0,
  cropLeftRatio = 1.0
): HTMLCanvasElement {
  const baseW = Math.max(1400, Math.min(1900, img.naturalWidth || img.width));
  const scale = baseW / Math.max(1, img.naturalWidth || img.width);
  const baseH = Math.round((img.naturalHeight || img.height) * scale);

  const absCos = Math.abs(Math.cos(rotateRadians));
  const absSin = Math.abs(Math.sin(rotateRadians));
  const rotW = Math.round(baseW * absCos + baseH * absSin);
  const rotH = Math.round(baseW * absSin + baseH * absCos);

  const outW = Math.max(1, Math.round(rotW * cropLeftRatio));
  const outH = rotH;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถประมวลผลภาพได้');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.save();
  ctx.translate(rotW / 2, rotH / 2);
  ctx.rotate(rotateRadians);
  ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
  ctx.restore();

  const imageData = ctx.getImageData(0, 0, outW, outH);
  const data = imageData.data;
  const totalPixels = outW * outH;
  const gray = new Uint8Array(totalPixels);

  for (let p = 0, i = 0; p < totalPixels; p += 1, i += 4) {
    // Weight green slightly higher (green channel has cleanest contrast on Thai blue/pink ID card)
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

  // Adaptive Anti-glare B&W using Integral Image (smoothly cancels uneven lighting & reflections)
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

  const radius = 18;
  const delta = 15;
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

export async function renderBlackAndWhitePreview(
  dataUrl: string,
  mode: BwFilterMode = 'adaptive',
  thresholdLevel = 135
): Promise<string> {
  const img = await loadImageElement(dataUrl);
  const canvas = buildProcessedCanvas(img, mode, thresholdLevel, 0, 1.0);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export async function parseThaiIdOcrText(
  thaiText: string,
  mixedText?: string
): Promise<ThaiIdOcrResult> {
  const mixed = mixedText || thaiText;
  const cid = extractCitizenId(mixed);
  const { title, firstName, lastName, sex } = extractNameAndSex(thaiText, mixed);
  const dob = extractDob(mixed);
  const addr = await extractAddress(thaiText);

  return {
    cid,
    title,
    firstName,
    lastName,
    dob,
    sex,
    province: addr.province,
    district: addr.district,
    subdistrict: addr.subdistrict,
    address: addr.address,
    rawText: thaiText,
  };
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

  // Build B&W canvas for preview & OCR
  const bwPreviewCanvas = buildProcessedCanvas(img, bwMode, thresholdLevel, 0, 1.0);
  const processedPreviewUrl = bwPreviewCanvas.toDataURL('image/jpeg', 0.9);

  // Also prepare a grayscale version for orientation detection + fallback
  const grayCanvas = buildProcessedCanvas(img, 'grayscale', thresholdLevel, 0, 1.0);

  onProgress?.(12, 'กำลังโหลดชุดภาษาไทย-อังกฤษ...');
  let activePass = 1;

  const worker = await createWorker(['tha', 'eng'], undefined, {
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        const base = activePass === 1 ? 18 : activePass === 2 ? 52 : 84;
        const span = activePass === 3 ? 12 : 30;
        const pct = Math.min(96, Math.max(base, Math.round(base + (msg.progress || 0) * span)));
        onProgress?.(
          pct,
          activePass === 1
            ? `กำลังอ่านข้อมูลหลัก (รอบที่ 1: ${Math.round((msg.progress || 0) * 100)}%)...`
            : activePass === 2
            ? `กำลังอ่านชื่อ-สกุลและที่อยู่ภาษาไทย (รอบที่ 2: ${Math.round((msg.progress || 0) * 100)}%)...`
            : 'กำลังตรวจสอบเลขบัตรประชาชน 13 หลัก...'
        );
      } else if (msg.status === 'loading language traineddata') {
        onProgress?.(15, 'กำลังโหลดชุดข้อมูลภาษา...');
      }
    },
  });

  try {
    // Pass 1: Full card with tha+eng to detect orientation, CID, DOB, and English title hint
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    });
    const res1 = await worker.recognize(bwMode === 'grayscale' ? grayCanvas : bwPreviewCanvas, {
      rotateAuto: true,
    });
    const rawMixed1 = res1?.data?.text || '';
    const detectedAngle = res1?.data?.rotateRadians || 0;

    // Pass 2: Switch worker to THAI ONLY ('tha') on rotated left-75% card B&W canvas
    // This prevents English/Latin characters from contaminating Thai Name & Address!
    activePass = 2;
    onProgress?.(50, 'กำลังอ่านชื่อ นามสกุล และที่อยู่ (เฉพาะภาษาไทย)...');

    await worker.reinitialize('tha');
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: '1',
    });

    const thaiRegionBw = buildProcessedCanvas(
      img,
      bwMode === 'grayscale' ? 'adaptive' : bwMode,
      thresholdLevel,
      detectedAngle,
      0.76
    );
    const resThaiBw = await worker.recognize(thaiRegionBw, { rotateAuto: false });
    const rawThaiBw = resThaiBw?.data?.text || '';

    // Parse Thai Name & Address strictly from Thai-only pass + check grayscale pass if needed
    const parsedPrimary = await parseThaiIdOcrText(rawThaiBw, rawMixed1);

    let finalCid = parsedPrimary.cid;
    let finalTitle = parsedPrimary.title;
    let finalFirstName = parsedPrimary.firstName;
    let finalLastName = parsedPrimary.lastName;
    let finalSex = parsedPrimary.sex;
    let finalDob = parsedPrimary.dob;
    let finalProvince = parsedPrimary.province;
    let finalDistrict = parsedPrimary.district;
    let finalSubdistrict = parsedPrimary.subdistrict;
    let finalAddress = parsedPrimary.address;

    const rawParts = [rawThaiBw];

    // If Name or Address still missing, try Thai-only on full rotated grayscale canvas
    if (!finalFirstName || !finalLastName || !finalAddress || !finalProvince) {
      const thaiGray = buildProcessedCanvas(img, 'grayscale', thresholdLevel, detectedAngle, 0.76);
      const resThaiGray = await worker.recognize(thaiGray, { rotateAuto: false });
      const rawThaiGray = resThaiGray?.data?.text || '';
      rawParts.push(rawThaiGray);
      const parsedGray = await parseThaiIdOcrText(rawThaiGray, `${rawMixed1}\n${rawThaiGray}`);

      if (!finalTitle && parsedGray.title) finalTitle = parsedGray.title;
      if (!finalSex && parsedGray.sex) finalSex = parsedGray.sex;
      if (!finalFirstName && parsedGray.firstName) finalFirstName = parsedGray.firstName;
      if (!finalLastName && parsedGray.lastName) finalLastName = parsedGray.lastName;
      if (!finalDob && parsedGray.dob) finalDob = parsedGray.dob;
      if (!finalProvince && parsedGray.province) finalProvince = parsedGray.province;
      if (!finalDistrict && parsedGray.district) finalDistrict = parsedGray.district;
      if (!finalSubdistrict && parsedGray.subdistrict) finalSubdistrict = parsedGray.subdistrict;
      if (!finalAddress && parsedGray.address) finalAddress = parsedGray.address;
    }

    // Pass 3: If CID didn't pass Thai ID Modulo-11 checksum, re-read digits with whitelist 0-9
    if (!isValidThaiCitizenId(finalCid)) {
      activePass = 3;
      onProgress?.(85, 'กำลังตรวจยืนยันเลขบัตรประชาชน 13 หลัก...');
      await worker.reinitialize('eng');
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: '0123456789 ',
      });

      const cidCanvas = buildProcessedCanvas(img, 'adaptive', thresholdLevel, detectedAngle, 0.85);
      const resCid = await worker.recognize(cidCanvas, { rotateAuto: false });
      const strictCid = extractCitizenId(resCid?.data?.text || '');
      if (isValidThaiCitizenId(strictCid) || (!finalCid && strictCid)) {
        finalCid = strictCid;
      }
    }

    onProgress?.(100, 'อ่านข้อมูลสำเร็จ');

    return {
      cid: finalCid,
      title: finalTitle,
      firstName: sanitizeThaiNameToken(finalFirstName),
      lastName: sanitizeThaiNameToken(finalLastName),
      dob: finalDob,
      sex: finalSex,
      province: sanitizeThaiNameToken(finalProvince),
      district: sanitizeThaiNameToken(finalDistrict),
      subdistrict: sanitizeThaiNameToken(finalSubdistrict),
      address: sanitizeThaiAddressText(finalAddress),
      processedPreviewUrl,
      rawText: rawParts.filter(Boolean).join('\n--- ภาพเทาคอนทราสต์ ---\n'),
    };
  } finally {
    await worker.terminate();
  }
}
