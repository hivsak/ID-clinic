import { createWorker, PSM } from 'tesseract.js';
import { loadThaiAddressData, matchThaiAddress } from '../components/ThaiAddressSelector';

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
  if (cleaned === 'นาง' || cleaned === 'มาง') {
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
  return { title: cleaned ? 'อื่นๆ' : '', sex: '' };
}

function detectEnglishTitleHint(text: string): { title: string; sex: string } {
  if (/\b(?:Miss|Ms\.?)\b/i.test(text)) return { title: 'นางสาว', sex: 'หญิง' };
  if (/\bMrs\.?\b/i.test(text)) return { title: 'นาง', sex: 'หญิง' };
  if (/\bMr\.?\b/i.test(text)) return { title: 'นาย', sex: 'ชาย' };
  if (/\bMaster\b/i.test(text)) return { title: 'อื่นๆ', sex: 'ชาย' };
  return { title: '', sex: '' };
}

function cleanThaiWord(token: string): string {
  return token.replace(/[^\u0E01-\u0E3A\u0E40-\u0E4E]/g, '').trim();
}

function isHeaderNoiseToken(word: string): boolean {
  return /^(?:บัตร|ประจำ|ตัว|ประชาชน|ชื่อ|ชื่อตัว|ชื่อสกุล|และ|สกุล|เกิด|วัน|วันที่|ที่อยู่|ศาสนา|พุทธ|อิสลาม|คริสต์|เจ้าพนักงาน|ออกบัตร|หมดอายุ|ตลอดชีพ|แห่ง|ประเทศ|ไทย|Identification|Card)$/i.test(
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
    if (m && cleanThaiWord(m[2]).length >= 2) {
      return { title: p.title, sex: p.sex, remainder: cleanThaiWord(m[2]) };
    }
  }
  return null;
}

function extractNameAndSex(text: string): {
  title: string;
  firstName: string;
  lastName: string;
  sex: string;
} {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const enHint = detectEnglishTitleHint(text);

  // Strategy 1: Explicit Thai title anywhere in a line (handles both "นาย สมชาย ใจดี" and "นายสมชาย ใจดี")
  const explicitTitleRegex =
    /(นางสาว|น\s*\.?\s*ส\s*\.?|นาง|นาย|เด็กชาย|ด\s*\.?\s*ช\s*\.?|เด็กหญิง|ด\s*\.?\s*ญ\s*\.?)\s*([ก-ฮะ-์]+)(?:\s+([ก-ฮะ-์]+))?/;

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
      const firstName = cleanThaiWord(match[2] || '');
      let lastName = cleanThaiWord(match[3] || '');

      if (!lastName && i + 1 < lines.length) {
        const nextWords = lines[i + 1]
          .split(/\s+/)
          .map(cleanThaiWord)
          .filter((w) => w.length >= 2 && !isHeaderNoiseToken(w));
        if (nextWords.length === 1 && !/^(?:Name|Last|Date|เกิด|ที่อยู่)/i.test(lines[i + 1])) {
          lastName = nextWords[0];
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

  // Strategy 2: Anchor around "ชื่อตัว" / "ชื่อสกุล" or line immediately above "Name Mr./Mrs./Miss"
  const candidateLines: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/(?:ชื่อ|ซื่อ|ชือ|สกุล|สกล)/.test(lines[i]) && !/บัตร/.test(lines[i])) {
      candidateLines.push(lines[i]);
      if (i + 1 < lines.length) candidateLines.push(`${lines[i]} ${lines[i + 1]}`);
    }
    if (/^\s*Name\b/i.test(lines[i]) && i > 0) {
      candidateLines.push(lines[i - 1]);
      if (i > 1) candidateLines.push(`${lines[i - 2]} ${lines[i - 1]}`);
    }
  }

  for (const rawCandidate of candidateLines) {
    const cleaned = rawCandidate
      .replace(/ชื่อ\s*ตัว\s*และ\s*ชื่อ\s*สกุล/g, ' ')
      .replace(/(?:ซื่อ|ชื่อ|ชือ)\s*(?:ตัว|ต้ว)?\s*(?:และ)?\s*(?:ซื่อ|ชื่อ|ชือ)?\s*(?:สกุล|สกล)?/g, ' ')
      .trim();

    const rawWords = cleaned
      .split(/\s+/)
      .map((w) => w.trim())
      .filter(Boolean);

    const thaiTokens: string[] = [];
    for (const w of rawWords) {
      const cw = cleanThaiWord(w);
      if (cw.length >= 2 && !isHeaderNoiseToken(cw)) {
        thaiTokens.push(cw);
      }
    }

    if (thaiTokens.length >= 2) {
      // Check if token 0 is title or merged title+firstName
      const firstNorm = normalizeTitleAndSex(thaiTokens[0]);
      if (['นาย', 'นาง', 'นางสาว', 'อื่นๆ'].includes(firstNorm.title) && thaiTokens[0].length <= 8) {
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
    if (score >= 0.7 && score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

async function extractAddress(text: string): Promise<{
  address: string;
  subdistrict: string;
  district: string;
  province: string;
}> {
  const normalized = normalizeThaiDigits(text);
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
      // Include 1-2 lines BEFORE ต./อ./จ. so house number & moo are not missed!
      startIdx = adminIdx;
      for (let back = 1; back <= 2; back += 1) {
        const prevIdx = adminIdx - back;
        if (prevIdx < 0) break;
        const prevLine = lines[prevIdx];
        if (
          /(?:เกิด|วัน|ศาสนา|พุทธ|อิสลาม|คริสต์|Name|Last|Date|Birth|Religion|นาย|นาง|นางสาว)/i.test(
            prevLine
          )
        ) {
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
      /(?:วันออกบัตร|วันบัตรหมดอายุ|date\s*of\s*issue|expiry|เจ้าพนักงาน|ตลอดชีพ)/i.test(l)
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
    const provMatch = joined.match(/(?:จ\.|จังหวัด)\s*([ก-ฮะ-์]{2,})/);
    if (provMatch) {
      province = cleanThaiWord(provMatch[1]);
      joined = joined.replace(provMatch[0], ' ');
    }
  }

  const distMatch = joined.match(/(?:อ\.|อำเภอ|เขต)\s*([ก-ฮะ-์]{2,})/);
  if (distMatch) {
    district = cleanThaiWord(distMatch[1]);
    joined = joined.replace(distMatch[0], ' ');
  }

  const subMatch = joined.match(/(?:ต\.|ตำบล|แขวง)\s*([ก-ฮะ-์]{2,})/);
  if (subMatch) {
    subdistrict = cleanThaiWord(subMatch[1]);
    joined = joined.replace(subMatch[0], ' ');
  }

  // Database-backed fuzzy fallback if any admin part wasn't matched via prefixes
  try {
    const dataset = await loadThaiAddressData();
    const thaiTokens = joined
      .split(/\s+/)
      .map(cleanThaiWord)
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
    // Ignore dataset network errors
  }

  const matchedAddr = await matchThaiAddress({
    province,
    district,
    subdistrict,
  });

  // Clean leftover trailing prefix markers (e.g. stray "ต.", "อ.", "จ.")
  const address = joined
    .replace(/(?:^|\s)(?:ต|อ|จ)\.(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[.,-]+$/g, '')
    .trim();

  return {
    address,
    subdistrict: matchedAddr.subdistrict || subdistrict,
    district: matchedAddr.district || district,
    province: matchedAddr.province || province,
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

function createContrastGrayscaleCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const targetWidth = Math.max(1400, Math.min(1900, img.naturalWidth || img.width));
  const scale = targetWidth / Math.max(1, img.naturalWidth || img.width);
  const targetHeight = Math.round((img.naturalHeight || img.height) * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถประมวลผลภาพได้');

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const data = imageData.data;

  const contrast = 1.45;
  const intercept = 128 * (1 - contrast);
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const boosted = Math.max(0, Math.min(255, gray * contrast + intercept));
    data[i] = boosted;
    data[i + 1] = boosted;
    data[i + 2] = boosted;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function createAdaptiveBinaryCanvas(
  img: HTMLImageElement,
  rotateRadians = 0
): HTMLCanvasElement {
  const baseW = Math.max(1400, Math.min(1900, img.naturalWidth || img.width));
  const scale = baseW / Math.max(1, img.naturalWidth || img.width);
  const baseH = Math.round((img.naturalHeight || img.height) * scale);

  // Rotate if Pass 1 detected upside-down or tilted card
  const absCos = Math.abs(Math.cos(rotateRadians));
  const absSin = Math.abs(Math.sin(rotateRadians));
  const outW = Math.round(baseW * absCos + baseH * absSin);
  const outH = Math.round(baseW * absSin + baseH * absCos);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถประมวลผลภาพได้');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rotateRadians);
  ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
  ctx.restore();

  const imageData = ctx.getImageData(0, 0, outW, outH);
  const data = imageData.data;
  const totalPixels = outW * outH;
  const gray = new Uint8Array(totalPixels);

  for (let p = 0, i = 0; p < totalPixels; p += 1, i += 4) {
    gray[p] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }

  // Integral image for O(W*H) local adaptive thresholding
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

  const radius = 16; // 33x33 local neighborhood
  const delta = 16; // Sensitivity for dark printed ink on hologram background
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

export async function parseThaiIdOcrText(rawText: string): Promise<ThaiIdOcrResult> {
  const cid = extractCitizenId(rawText);
  const { title, firstName, lastName, sex } = extractNameAndSex(rawText);
  const dob = extractDob(rawText);
  const addr = await extractAddress(rawText);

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
    rawText,
  };
}

function scoreParsedResult(r: ThaiIdOcrResult): number {
  let score = 0;
  if (r.cid && isValidThaiCitizenId(r.cid)) score += 3;
  else if (r.cid) score += 1;
  if (r.firstName) score += 2;
  if (r.lastName) score += 2;
  if (r.title) score += 1;
  if (r.dob) score += 2;
  if (r.province) score += 2;
  if (r.district) score += 1;
  if (r.subdistrict) score += 1;
  if (r.address) score += 2;
  return score;
}

export async function extractThaiIdWithOfflineOcr(
  dataUrl: string,
  onProgress?: OcrProgressCallback
): Promise<ThaiIdOcrResult> {
  onProgress?.(5, 'กำลังเตรียมภาพสำหรับอ่านข้อความ...');
  const img = await loadImageElement(dataUrl);
  const pass1Canvas = createContrastGrayscaleCanvas(img);

  onProgress?.(12, 'กำลังโหลดชุดภาษาไทย-อังกฤษ (Tesseract OCR)...');
  let activePass = 1;

  const worker = await createWorker(['tha', 'eng'], undefined, {
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        const base = activePass === 1 ? 20 : 62;
        const span = 35;
        const pct = Math.min(95, Math.max(base, Math.round(base + (msg.progress || 0) * span)));
        onProgress?.(
          pct,
          activePass === 1
            ? `กำลังอ่านข้อความ รอบที่ 1 (${Math.round((msg.progress || 0) * 100)}%)...`
            : `กำลังอ่านชื่อและที่อยู่ รอบที่ 2 (${Math.round((msg.progress || 0) * 100)}%)...`
        );
      } else if (msg.status === 'loading language traineddata') {
        onProgress?.(15, 'กำลังโหลดชุดข้อมูลภาษาไทย-อังกฤษ...');
      }
    },
  });

  try {
    // Pass 1: Contrast grayscale full card with auto-rotation
    await worker.setParameters({
      preserve_interword_spaces: '1',
    });
    const res1 = await worker.recognize(pass1Canvas, { rotateAuto: true });
    const raw1 = res1?.data?.text || '';
    const parsed1 = await parseThaiIdOcrText(raw1);

    // Check if Pass 2 (adaptive threshold + sparse/block pass) is needed to fill Name or Address
    const needsPass2 =
      !parsed1.firstName || !parsed1.lastName || !parsed1.address || !parsed1.province;

    if (!needsPass2) {
      onProgress?.(100, 'อ่านข้อมูลสำเร็จ');
      return parsed1;
    }

    activePass = 2;
    onProgress?.(60, 'กำลังปรับความคมชัดเฉพาะจุดเพื่ออ่านชื่อและที่อยู่...');
    const detectedAngle = res1?.data?.rotateRadians || 0;
    const pass2Canvas = createAdaptiveBinaryCanvas(img, detectedAngle);

    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: '1',
    });
    const res2 = await worker.recognize(pass2Canvas, { rotateAuto: false });
    const raw2 = res2?.data?.text || '';
    const parsed2 = await parseThaiIdOcrText(raw2);
    const parsedCombined = await parseThaiIdOcrText(`${raw1}\n${raw2}`);

    const candidates = [parsed1, parsed2, parsedCombined].sort(
      (a, b) => scoreParsedResult(b) - scoreParsedResult(a)
    );
    const best = candidates[0];

    const merged: ThaiIdOcrResult = {
      cid: parsed1.cid && isValidThaiCitizenId(parsed1.cid)
        ? parsed1.cid
        : parsed2.cid && isValidThaiCitizenId(parsed2.cid)
        ? parsed2.cid
        : best.cid || parsed1.cid || parsed2.cid,
      title: best.title || parsed1.title || parsed2.title,
      firstName: best.firstName || parsed1.firstName || parsed2.firstName,
      lastName: best.lastName || parsed1.lastName || parsed2.lastName,
      dob: best.dob || parsed1.dob || parsed2.dob,
      sex: best.sex || parsed1.sex || parsed2.sex,
      province: best.province || parsed1.province || parsed2.province,
      district: best.district || parsed1.district || parsed2.district,
      subdistrict: best.subdistrict || parsed1.subdistrict || parsed2.subdistrict,
      address: best.address || parsed1.address || parsed2.address,
      rawText: [raw1, raw2].filter(Boolean).join('\n--- รอบที่ 2 ---\n'),
    };

    onProgress?.(100, 'อ่านข้อมูลสำเร็จ');
    return merged;
  } finally {
    await worker.terminate();
  }
}
