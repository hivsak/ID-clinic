export type LabTextFieldKey =
  | 'cd4'
  | 'cd4Percent'
  | 'hivVl'
  | 'hbsag'
  | 'antiHcv'
  | 'hcvAb'
  | 'hcvPreVl'
  | 'hcvPostVl'
  | 'hbvVl'
  | 'vdrl'
  | 'tpha'
  | 'cryptoAg'
  | 'tst'
  | 'cr'
  | 'antiHbs'
  | 'hba1c'
  | 'fbs'
  | 'alt'
  | 'chol'
  | 'tg'
  | 'hdl'
  | 'ldl'
  | 'cbc'
  | 'cxr';

export interface ParsedLabEntry {
  key: LabTextFieldKey;
  label: string;
  value: string;
  sourceLine: string;
  /** ISO date YYYY-MM-DD detected on this lab's line or its section header */
  detectedDate?: string;
  /** True when HCV VL did not explicitly state pre/post treatment */
  ambiguousHcvVlTiming?: boolean;
  /** Optional short note shown in preview */
  note?: string;
}

export interface ParsedLabTextResult {
  entries: ParsedLabEntry[];
  values: Partial<Record<LabTextFieldKey, string>>;
  cbcItems: Record<string, string>;
  /** First valid ISO date YYYY-MM-DD found from the top of the pasted text */
  firstDetectedDate?: string;
  ignoredLines: string[];
}

const THAI_MONTH_MAP: Array<{ re: RegExp; month: number }> = [
  { re: /^(?:ม\.ค\.?|มกราคม)$/, month: 1 },
  { re: /^(?:ก\.พ\.?|กุมภาพันธ์)$/, month: 2 },
  { re: /^(?:มี\.ค\.?|มีนาคม)$/, month: 3 },
  { re: /^(?:เม\.ย\.?|เมษายน)$/, month: 4 },
  { re: /^(?:พ\.ค\.?|พฤษภาคม)$/, month: 5 },
  { re: /^(?:มิ\.ย\.?|มิถุนายน)$/, month: 6 },
  { re: /^(?:ก\.ค\.?|กรกฎาคม)$/, month: 7 },
  { re: /^(?:ส\.ค\.?|สิงหาคม)$/, month: 8 },
  { re: /^(?:ก\.ย\.?|กันยายน)$/, month: 9 },
  { re: /^(?:ต\.ค\.?|ตุลาคม)$/, month: 10 },
  { re: /^(?:พ\.ย\.?|พฤศจิกายน)$/, month: 11 },
  { re: /^(?:ธ\.ค\.?|ธันวาคม)$/, month: 12 },
];

const THAI_MONTHS_PATTERN =
  '(?:ม\\.ค\\.?|ก\\.พ\\.?|มี\\.ค\\.?|เม\\.ย\\.?|พ\\.ค\\.?|มิ\\.ย\\.?|ก\\.ค\\.?|ส\\.ค\\.?|ก\\.ย\\.?|ต\\.ค\\.?|พ\\.ย\\.?|ธ\\.ค\\.?|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)';

const normalizeCalendarYear = (rawYear: number): number => {
  if (rawYear >= 2400) return rawYear - 543;
  if (rawYear < 100) return rawYear >= 40 ? 2500 + rawYear - 543 : 2000 + rawYear;
  return rawYear;
};

const toValidIsoDate = (rawYear: number, month: number, day: number): string | null => {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const year = normalizeCalendarYear(rawYear);
  if (year < 1900 || year > 2200) return null;
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export const extractDateIsoFromLine = (rawLine: string): string | null => {
  if (!rawLine) return null;
  const s = rawLine.replace(/[\u00A0\u200B\uFEFF]/g, ' ');

  // 1. Thai date: e.g. "17 มี.ค 2568", "17 มี.ค. 2568", "6 สิงหาคม 2563", "17 มี.ค 68"
  const thaiRe = new RegExp(
    `(?:^|\\D)(\\d{1,2})\\s+(${THAI_MONTHS_PATTERN})\\s*(\\d{2,4})(?!\\d)`,
    'i'
  );
  const thaiMatch = s.match(thaiRe);
  if (thaiMatch) {
    const day = Number(thaiMatch[1]);
    const monthToken = thaiMatch[2].trim();
    const year = Number(thaiMatch[3]);
    const foundMonth = THAI_MONTH_MAP.find((m) => m.re.test(monthToken))?.month;
    if (foundMonth) {
      const iso = toValidIsoDate(year, foundMonth, day);
      if (iso) return iso;
    }
  }

  // 2. ISO / YMD date: e.g. "2025-03-17", "2568/03/17"
  const ymdMatch = s.match(/(?:^|\D)(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/);
  if (ymdMatch) {
    const iso = toValidIsoDate(
      Number(ymdMatch[1]),
      Number(ymdMatch[2]),
      Number(ymdMatch[3])
    );
    if (iso) return iso;
  }

  // 3. DMY date: e.g. "17-03-2568 09:44", "31/05/2564", "17/3/68"
  const dmyMatch = s.match(/(?:^|\D)(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?!\d)/);
  if (dmyMatch) {
    const iso = toValidIsoDate(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]),
      Number(dmyMatch[1])
    );
    if (iso) return iso;
  }

  return null;
};

const CBC_FIELD_ORDER: Array<{ key: string; display: string }> = [
  { key: 'Hb', display: 'Hb' },
  { key: 'Hct', display: 'Hct' },
  { key: 'WBC', display: 'WBC' },
  { key: 'Plt', display: 'Plt' },
  { key: 'NEU', display: 'NEU' },
  { key: 'EO', display: 'EO' },
  { key: 'BA', display: 'BA' },
  { key: 'LYM', display: 'LYM' },
  { key: 'MONO', display: 'MONO' },
  { key: 'MCV', display: 'MCV' },
  { key: 'RDW', display: 'RDW' },
];

const FIELD_LABELS: Record<LabTextFieldKey, string> = {
  cd4: 'CD4',
  cd4Percent: 'CD4 %',
  hivVl: 'HIV VL',
  hbsag: 'HBsAg',
  antiHcv: 'Anti-HCV',
  hcvAb: 'HCV-Ab',
  hcvPreVl: 'HCV VL ก่อนการรักษา',
  hcvPostVl: 'HCV VL หลังการรักษา',
  hbvVl: 'HBV Viral Load',
  vdrl: 'VDRL',
  tpha: 'TPHA',
  cryptoAg: 'CryptoAg',
  tst: 'TST',
  cr: 'Cr',
  antiHbs: 'Anti-HBs',
  hba1c: 'HbA1c (%)',
  fbs: 'FBS (mg/dL)',
  alt: 'ALT (U/L)',
  chol: 'Cholesterol (mg/dL)',
  tg: 'TG (mg/dL)',
  hdl: 'HDL (mg/dL)',
  ldl: 'LDL (mg/dL)',
  cbc: 'CBC',
  cxr: 'CXR',
};

const FIELD_ORDER: LabTextFieldKey[] = [
  'cd4',
  'cd4Percent',
  'hivVl',
  'hbsag',
  'antiHcv',
  'hcvAb',
  'hcvPreVl',
  'hcvPostVl',
  'hbvVl',
  'vdrl',
  'tpha',
  'cryptoAg',
  'tst',
  'cr',
  'antiHbs',
  'hba1c',
  'fbs',
  'alt',
  'chol',
  'tg',
  'hdl',
  'ldl',
  'cbc',
  'cxr',
];

/** Remove quotes, dates, timestamps, reference ranges, and high/low flags while preserving values */
const stripNoiseTokens = (raw: string): string => {
  let s = raw
    // Normalize weird unicode spaces, quotes, and fullwidth commas
    .replace(/[\u00A0\u200B\uFEFF]/g, ' ')
    .replace(/[，﹐]/g, ',')
    .replace(/[“”"'`]/g, ' ')
    // Remove Thai date + optional time
    .replace(
      new RegExp(
        `\\b\\d{1,2}\\s+${THAI_MONTHS_PATTERN}\\s*\\d{2,4}(?:\\s+(?:เวลา\\s*)?\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*น\\.?)?)?`,
        'gi'
      ),
      ' '
    )
    // Remove numeric dates (dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd) + optional time
    .replace(
      /\b(?:\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?/g,
      ' '
    )
    // Remove standalone timestamps (preserve VDRL titers like 1:16, 1:32, 1:64)
    .replace(/(?:เวลา\s*)?\b(\d{1,2}):(\d{2})(?::\d{2})?(\s*น\.?)?\b/g, (full, h, m, unit) => {
      if (!unit && !full.includes('เวลา') && h === '1' && ['16', '32', '64'].includes(m)) {
        return full;
      }
      return ' ';
    })
    // Remove parenthesized flags like ( High ), (Low), (H), (L), (Abnormal), (Critical), (N)
    .replace(/\(\s*(?:high|low|normal|abnormal|critical|panic|borderline|h|l|n|hh|ll|\*+)\s*\)/gi, ' ')
    // Remove parenthesized reference ranges like (13.0 - 16.7), (0 - 9999), (<200), (>= 90 ...)
    // Preserve standalone percentage like (18%) used in inline CD4 notation e.g. "CD4: 412 (18%)"
    .replace(/\(\s*(?:ref(?:erence)?\.?\s*(?:range)?\s*)?(?:[<>]=?\s*)?\d[\d.,]*\s*(?:[-–~]\s*\d[\d.,]+|[-–~]\s*\d[\d.,]*)(?:\s*[a-zA-Z%/^0-9]+)?\s*\)/gi, ' ')
    .replace(/\(\s*(?:ref(?:erence)?\.?\s*(?:range)?\s*)?(?:[<>]=?\s*\d[\d.,]*|\d[\d.,]*\s*(?:mg\/dL|U\/L|g\/dL|gm\/dL|fl|fL|pg|mL\/min[^\)]*|copies?\/mL|IU\/mL|Cell[^\)]*))\s*\)/gi, ' ')
    // Remove bracketed flags [H], [L]
    .replace(/\[\s*(?:high|low|h|l|\*+)\s*\]/gi, ' ')
    .replace(/[↑↓]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return s;
};

const isSkippableLine = (rawLine: string): boolean => {
  const line = rawLine.trim();
  if (!line) return true;
  // Separator lines: ---, ===, ***, ___
  if (/^[-=_*.\s/|]+$/.test(line)) return true;
  // Bullet notes like "- eGFR 75.7873" or "- CrCl 54.01"
  if (/^[-*•]\s*/.test(line)) return true;
  // Explicit comment/remark lines e.g. "CBC:หมายเหตุ Automate", "Creatinine:หมายเหตุ eGFR ..."
  if (/(?::\s*หมายเหตุ|^หมายเหตุ|\bหมายเหตุ\b|^note\s*:|^remark\s*:|^comment\s*:)/i.test(line)) {
    return true;
  }
  // Report header / status lines
  if (/(?:ตรวจเสร็จ|วันที่รายงาน|วันที่ตรวจ|วันที่สั่ง|วันที่พิมพ์|เวลาที่รับ|รับสิ่งส่งตรวจ|เก็บสิ่งส่งตรวจ|รายงานผล|ผู้รายงาน|ผู้ตรวจ|ผู้ตรวจสอบ)/i.test(line)) {
    return true;
  }
  if (/^(?:specimen|collected|received|reported|ordered|patient|name|hn|cid|age|sex|gender|ward|doctor|lab\s*no|req\s*no)\b\s*[:=\-]/i.test(line)) {
    return true;
  }
  return false;
};

/** Remove thousands-separator commas between digits (e.g. "5,910,000" -> "5910000", "5, 910, 000" -> "5910000") */
export const stripNumericCommas = (raw: string): string =>
  raw
    .replace(/(\d)(?:[,，﹐]\s+(?=\d{3}(?!\d))|[,，﹐]+(?=\d))/g, '$1');

const UNSIGNED_NUMBER_PATTERN =
  '(?:\\d+(?:,\\d{3})+|\\d{1,3}(?:,\\s+\\d{3})+|\\d+(?:,\\d+)+|\\d+)(?:\\.\\d+)?';

const normalizeNumberString = (raw: string): string => {
  const cleaned = raw.replace(/[,，﹐]/g, '').replace(/\s+/g, '').trim();
  const match = cleaned.match(/^([<>]=?)?(-?\d+(?:\.\d+)?)$/);
  if (!match) return cleaned;
  const comp = match[1] || '';
  const numPart = match[2];
  // Remove insignificant trailing decimal zeros (e.g. 14.30 -> 14.3, 0.00 -> 0)
  let formatted = numPart;
  if (formatted.includes('.')) {
    formatted = formatted.replace(/0+$/, '').replace(/\.$/, '');
  }
  // Normalize "-0" to "0"
  if (formatted === '-0') formatted = '0';
  return `${comp}${formatted}`;
};

const extractFirstNumeric = (rest: string): string | null => {
  const match = rest.match(
    new RegExp(`([<>]=?\\s*)?(-?${UNSIGNED_NUMBER_PATTERN})`)
  );
  if (!match) return null;
  const comp = match[1] ? match[1].replace(/\s+/g, '') : '';
  return normalizeNumberString(`${comp}${match[2]}`);
};

const NO_LAB_RESULT_PATTERN =
  /(?:ไม่พบผล(?:\s*lab|\s*ตรวจ|\s*การตรวจ)?|ไม่มีผล(?:\s*lab|\s*ตรวจ)?|ยังไม่ออก(?:ผล)?|ผลยังไม่ออก|รอผล\s*lab|อยู่ระหว่าง(?:การ)?ตรวจ|no\s*lab\s*result|result\s*not\s*found|no\s*result)/i;

const extractViralLoadValue = (rest: string): string | null => {
  const cleaned = rest.trim();
  if (!cleaned) return null;

  // Pending / no result released yet (e.g. "ไม่พบผล Lab") -> skip completely
  if (NO_LAB_RESULT_PATTERN.test(cleaned)) {
    return null;
  }

  // Target not detected / Undetected / TND -> 0
  if (
    /(?:\btnd\b|target\s*not\s*detected|not\s*detected|undetect(?:ed|able)?|negative|\bneg\b|ตรวจไม่พบ|ไม่พบเชื้อ|ไม่พบ|\bnd\b)/i.test(
      cleaned
    )
  ) {
    return '0';
  }

  // Comparator numeric value e.g. < 20, <13.2, > 10,000,000
  const compMatch = cleaned.match(
    new RegExp(`([<>]=?)\\s*(${UNSIGNED_NUMBER_PATTERN})`)
  );
  if (compMatch) {
    return normalizeNumberString(`${compMatch[1]}${compMatch[2]}`);
  }

  // Plain numeric value e.g. "0.00", 12,500, 5,910,000, 1180000
  const numMatch = cleaned.match(new RegExp(`(${UNSIGNED_NUMBER_PATTERN})`));
  if (numMatch) {
    return normalizeNumberString(numMatch[1]);
  }

  return null;
};

const extractSerologyResult = (rest: string): 'Positive' | 'Negative' | 'Inconclusive' | null => {
  const text = rest.trim();
  if (!text) return null;
  if (NO_LAB_RESULT_PATTERN.test(text)) {
    return null;
  }
  if (/(?:inconclusive|indeterminate|equivocal|borderline|grey\s*zone|gray\s*zone|weak(?:ly)?\s*(?:reactive|positive)|รอผล|สรุปไม่ได้)/i.test(text)) {
    return 'Inconclusive';
  }
  if (/(?:non[\s\-]*reactive|\bnr\b|negative|\bneg\b|not\s*detected|\bไม่พบ\b|\bลบ\b|\(\s*-\s*\))/i.test(text)) {
    return 'Negative';
  }
  if (/(?:reactive|positive|\bpos\b|detected|\bพบ\b|\bบวก\b|\(\s*\+\s*\))/i.test(text)) {
    return 'Positive';
  }
  return null;
};

const extractVdrlResult = (rest: string): string | null => {
  const text = rest.trim();
  if (!text) return null;
  if (NO_LAB_RESULT_PATTERN.test(text)) {
    return null;
  }
  // Titer format e.g. 1:2, 1 : 16, Reactive 1:8, Reactive1:2
  const titerMatch = text.match(/(?:^|\D)(\d+)\s*:\s*(\d+)(?!\d)/);
  if (titerMatch) {
    return `${titerMatch[1]}:${titerMatch[2]}`;
  }
  if (/(?:non[\s\-]*reactive|\bnr\b|negative|\bneg\b|not\s*detected|\bไม่พบ\b|\bลบ\b)/i.test(text)) {
    return 'NR';
  }
  if (/weak(?:ly)?\s*reactive/i.test(text)) {
    return 'Weakly reactive';
  }
  if (/(?:reactive|positive|\bpos\b|\bบวก\b)/i.test(text)) {
    return 'Reactive';
  }
  return null;
};

/**
 * Split compact multi-item summary lines such as:
 * "Hb 14.3, Hct 41.4, WBC 9,570, Plt 264,000, Cr 1.08"
 * without splitting commas inside numbers like "9,570".
 */
const splitCompactSegments = (rawLine: string): string[] => {
  // Replace comma separating two lab entries (comma followed by space or letter)
  // while keeping numeric thousands separators like 9,570 intact.
  const commaParts = rawLine
    .split(/(?:;\s*|,\s+(?=[a-zA-Zก-ฮ%])|\s{2,}(?=(?:hb\s*a1c|hba1c|a1c|hb|hct|wbc|plt|neu|pmn|eos|eo|bas|ba|lym|mono|mcv|rdw|cd4|hiv|hbsag|anti[\s\-]*hcv|hcv|vdrl|rpr|tpha|cr|creatinine|fbs|fpg|alt|sgpt|chol|tc|tg|hdl|ldl)\b))/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (commaParts.length > 1) return commaParts;

  // Also check space-separated inline pairs like "Hb 14.3 Hct 41.4 WBC 9,570 Plt 264,000"
  const inlineKeys =
    /(?:^|\s+)(?=(?:hba1c|a1c|hb|hgb|hemoglobin|hct|hematocrit|wbc|plt|platelet|neut|neu|pmn|eos|eo|baso|bas|ba|lymph|lym|mono|mcv|rdw|cd4|vl|cr|creatinine|fbs|fpg|alt|sgpt|chol|tc|tg|trig|hdl|ldl)\s*[:=\-]?\s*[<>]?\d)/gi;
  const matches = Array.from(rawLine.matchAll(inlineKeys));
  if (matches.length >= 2) {
    // Only split if line doesn't look like a single "WBC Differential Neutrophil 76 %" or "Blood Sugar 86 mg/dL"
    if (!/(?:differential|count|rapid\s+test|viral\s+load|percent)/i.test(rawLine)) {
      const segments: string[] = [];
      for (let i = 0; i < matches.length; i += 1) {
        const start = matches[i].index ?? 0;
        const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawLine.length) : rawLine.length;
        const seg = rawLine.slice(start, end).trim();
        if (seg) segments.push(seg);
      }
      if (segments.length >= 2) return segments;
    }
  }

  return [rawLine.trim()];
};

const formatCbcSummary = (cbcItems: Record<string, string>): string => {
  const lines: string[] = [];
  for (const item of CBC_FIELD_ORDER) {
    const val = cbcItems[item.key];
    if (val !== undefined && val !== '') {
      lines.push(`${item.display} = ${val}`);
    }
  }
  return lines.join('\n');
};

export const parseLabText = (rawText: string): ParsedLabTextResult => {
  const rawLines = rawText.split(/\r?\n/);
  const values: Partial<Record<LabTextFieldKey, string>> = {};
  const sourceLines: Partial<Record<LabTextFieldKey, string>> = {};
  const fieldDates: Partial<Record<LabTextFieldKey, string>> = {};
  const notes: Partial<Record<LabTextFieldKey, string>> = {};
  const cbcItems: Record<string, string> = {};
  const cbcItemsByDate: Record<string, Record<string, string>> = {};
  const cbcSourceLinesByDate: Record<string, string[]> = {};
  const cbcSourceLines: string[] = [];
  const ignoredLines: string[] = [];

  let firstDetectedDate: string | undefined;
  let currentCbcSectionDate: string | undefined;
  let currentLineDate: string | undefined;

  let hivVlFromLogFallback: { value: string; source: string; date?: string } | null = null;
  let hivVlIsTnd = false;
  let hivVlNoResult = false;
  let hivVlLodFromRemark: { value: string; source: string } | null = null;
  let tphaFromRemark: { value: string; source: string; date?: string } | null = null;
  let hbvVlFromLogFallback: { value: string; source: string; date?: string } | null = null;
  let hcvVlAmbiguous = false;

  const setField = (
    key: LabTextFieldKey,
    value: string,
    sourceLine: string,
    note?: string,
    explicitDate?: string
  ) => {
    if (!value) return;
    values[key] = value;
    sourceLines[key] = sourceLine;
    const resolvedDate = explicitDate ?? currentLineDate;
    if (resolvedDate) {
      fieldDates[key] = resolvedDate;
    }
    if (note) notes[key] = note;
  };

  const setCbc = (cbcKey: string, value: string, sourceLine: string) => {
    if (!value) return;
    cbcItems[cbcKey] = value;
    if (!cbcSourceLines.includes(sourceLine)) {
      cbcSourceLines.push(sourceLine);
    }
    const bucketKey = currentLineDate || currentCbcSectionDate || '__NO_DATE__';
    if (!cbcItemsByDate[bucketKey]) {
      cbcItemsByDate[bucketKey] = {};
      cbcSourceLinesByDate[bucketKey] = [];
    }
    cbcItemsByDate[bucketKey][cbcKey] = value;
    if (!cbcSourceLinesByDate[bucketKey].includes(sourceLine)) {
      cbcSourceLinesByDate[bucketKey].push(sourceLine);
    }
  };

  for (const originalLine of rawLines) {
    const trimmedOriginal = originalLine.trim();
    if (!trimmedOriginal) continue;

    // Extract date from every line before skipping headers/remarks
    const lineDate = extractDateIsoFromLine(trimmedOriginal) || undefined;
    if (!firstDetectedDate && lineDate) {
      firstDetectedDate = lineDate;
    }
    if (lineDate && /\bcbc\b|complete\s+blood\s+count/i.test(trimmedOriginal)) {
      currentCbcSectionDate = lineDate;
    }
    currentLineDate = lineDate;

    if (isSkippableLine(trimmedOriginal)) {
      // Check HIV Viral Load remark for LOD threshold e.g.:
      // "HIV Viral Load copy:หมายเหตุ Target not detected หรือน้อยกว่า Limit of detection (LOD) <13.2 copies/mL (<1.12 Log10 copies/mL)"
      if (
        /^hiv[\s\-]*(?:1\s*)?(?:viral\s*load|vl|rna)\b.*(?::\s*หมายเหตุ|หมายเหตุ|remark|comment|note)/i.test(
          trimmedOriginal
        ) &&
        !/\blog\b(?!\s*10)/i.test(trimmedOriginal.split(/หมายเหตุ|remark|comment|note/i)[0])
      ) {
        const lodSource = trimmedOriginal.replace(/[，﹐]/g, ',');
        const lodMatch =
          lodSource.match(
            /(?:limit\s*of\s*detection|\blod\b|น้อยกว่า)\s*(?:\(\s*lod\s*\))?\s*([<>]=?\s*\d+(?:,\d{3})*(?:\.\d+)?|\d+(?:,\d{3})*(?:\.\d+)?)\s*cop(?:y|ies)\s*\/\s*ml/i
          ) ||
          lodSource.match(
            /(<\s*\d+(?:,\d{3})*(?:\.\d+)?)\s*cop(?:y|ies)\s*\/\s*ml/i
          );
        if (lodMatch) {
          const rawLod = normalizeNumberString(lodMatch[1]);
          const formattedLod = rawLod.startsWith('<') ? rawLod : `<${rawLod}`;
          hivVlLodFromRemark = { value: formattedLod, source: trimmedOriginal };
        }
      }
      // Check VDRL/RPR remark line for TPHA result e.g.:
      // "VDRL (RPR):หมายเหตุ TPHA = Reactive"
      const remarkSplitMatch = trimmedOriginal.match(
        /(?::\s*หมายเหตุ|หมายเหตุ|remark|comment|note)\s*[:\-]?\s*(.+)/i
      );
      if (remarkSplitMatch) {
        const remarkBody = remarkSplitMatch[1].trim();
        const tphaRemarkMatch = remarkBody.match(
          /\b(?:tpha|tp[\s\-]*ha|tppa|fta[\s\-]*abs|syphilis\s*(?:ab|antibody|igg|igm|igg\/igm|rapid|test))\b\s*(?:\([^)]*\))?\s*[:=\-]?\s*(.+)/i
        );
        if (tphaRemarkMatch) {
          const tphaRest = tphaRemarkMatch[1]
            .split(/[,;\n]|(?:\s+(?:หมายเหตุ|remark|note|comment)\b)/i)[0]
            .trim();
          const tphaRes = extractSerologyResult(tphaRest);
          if (tphaRes) {
            tphaFromRemark = { value: tphaRes, source: trimmedOriginal, date: lineDate };
            continue;
          }
        }
      }
      ignoredLines.push(trimmedOriginal);
      continue;
    }

    // Handle tab-separated or multi-space noise lines
    const cleanedFullLine = stripNoiseTokens(trimmedOriginal);
    if (!cleanedFullLine) {
      ignoredLines.push(trimmedOriginal);
      continue;
    }

    // Check if line starts with "CBC:" prefix before compact splitting (e.g. "CBC: Hb 12.5 Hct 38 ...")
    const cbcPrefixCleaned = cleanedFullLine.replace(/^cbc\s*[:=\-]\s*/i, '');
    const segments = splitCompactSegments(cbcPrefixCleaned);

    let matchedAnyInLine = false;

    for (const segRaw of segments) {
      const seg = segRaw.trim();
      if (!seg) continue;

      const lower = seg.toLowerCase();

      // Skip standalone unstored header/summary words like "CBC", "Lipid profile", "LFT", "Renal function"
      if (/^(?:cbc|complete\s+blood\s+count|lipid\s+profile|lft|liver\s+function(?:\s+test)?|renal\s+function|electrolyte|ua|urinalysis|bun\/cr|stool\s+exam)$/i.test(seg)) {
        continue;
      }

      // 1. HIV Viral Load (must handle Log vs Copy properly)
      if (/^(?:hiv[\s\-]*(?:1\s*)?(?:viral\s*load|vl|rna)|viral\s*load\s*hiv)\b/i.test(seg)) {
        const isLogLine = /\blog\b/i.test(seg) && !/\bcop(?:y|ies)\b/i.test(seg);
        const rest = seg.replace(
          /^(?:hiv[\s\-]*(?:1\s*)?(?:viral\s*load|vl|rna)|viral\s*load\s*hiv)(?:\s+(?:copy|copies|log|quant(?:itative)?|pcr|test|assay|count|10))*\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        if (NO_LAB_RESULT_PATTERN.test(rest)) {
          if (!values.hivVl) {
            hivVlNoResult = true;
          }
          matchedAnyInLine = false;
          continue;
        }
        const vl = extractViralLoadValue(rest);
        if (isLogLine) {
          if (vl === '0') {
            hivVlFromLogFallback = { value: '0', source: trimmedOriginal, date: currentLineDate };
          }
          // Skip log numeric values since LabTab stores copies/mL
          matchedAnyInLine = false;
          continue;
        }
        if (vl) {
          hivVlNoResult = false;
          if (
            /(?:\btnd\b|target\s*not\s*detected|not\s*detected|undetect(?:ed|able)?|ไม่พบเชื้อ|ตรวจไม่พบ|ไม่พบ)/i.test(
              rest
            )
          ) {
            hivVlIsTnd = true;
          } else {
            hivVlIsTnd = false;
          }
          setField('hivVl', vl, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 2. HBV Viral Load
      if (/^(?:hbv[\s\-]*(?:viral\s*load|vl|dna)|hepatitis\s*b\s*(?:viral\s*load|dna))\b/i.test(seg)) {
        const isLogLine = /\blog\b/i.test(seg) && !/\b(?:iu|cop(?:y|ies))\b/i.test(seg);
        const rest = seg.replace(
          /^(?:hbv[\s\-]*(?:viral\s*load|vl|dna)|hepatitis\s*b\s*(?:viral\s*load|dna))(?:\s+(?:iu|copy|copies|log|quant(?:itative)?|pcr))*\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const vl = extractViralLoadValue(rest);
        if (isLogLine) {
          if (vl === '0') {
            hbvVlFromLogFallback = { value: '0', source: trimmedOriginal, date: currentLineDate };
          }
          continue;
        }
        if (vl) {
          setField('hbvVl', vl, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 3. HCV Viral Load
      if (/^(?:hcv[\s\-]*(?:viral\s*load|vl|rna)|hepatitis\s*c\s*(?:viral\s*load|rna))\b/i.test(seg)) {
        const isLogLine = /\blog\b/i.test(seg) && !/\b(?:iu|cop(?:y|ies))\b/i.test(seg);
        if (isLogLine) continue;
        const isPost = /(?:หลัง(?:การ)?รักษา|post[\s\-]*(?:tx|treatment)|svr)/i.test(seg);
        const isPre = /(?:ก่อน(?:การ)?รักษา|pre[\s\-]*(?:tx|treatment)|baseline)/i.test(seg);
        const rest = seg.replace(
          /^(?:hcv[\s\-]*(?:viral\s*load|vl|rna)|hepatitis\s*c\s*(?:viral\s*load|rna))(?:\s+(?:iu|copy|copies|log|quant(?:itative)?|pcr|pre|post|treatment|tx|baseline|svr|ก่อน(?:การ)?รักษา|หลัง(?:การ)?รักษา))*\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const vl = extractViralLoadValue(rest);
        if (vl) {
          if (isPost) {
            setField('hcvPostVl', vl, trimmedOriginal);
          } else if (isPre) {
            setField('hcvPreVl', vl, trimmedOriginal);
          } else {
            hcvVlAmbiguous = true;
            setField(
              'hcvPreVl',
              vl,
              trimmedOriginal,
              'ไม่ระบุก่อน/หลังรักษา (วางไว้ที่ก่อนการรักษา สามารถสลับได้)'
            );
          }
          matchedAnyInLine = true;
          continue;
        }
      }

      // 4. CD4 Percent (check BEFORE CD4 count!)
      if (
        /^(?:cd\s*4\s*(?:percent|%|pct|\(%\))|%\s*cd\s*4|percent\s*cd\s*4)\b/i.test(seg) ||
        /^cd4\s*%/i.test(seg)
      ) {
        const rest = seg.replace(
          /^(?:cd\s*4\s*(?:percent|%|pct|\(%\))|%\s*cd\s*4|percent\s*cd\s*4)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('cd4Percent', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 5. CD4 Count (skip CD4/CD8 ratio & CD8)
      if (
        /^(?:absolute\s+)?(?:cd\s*4(?:\s*(?:count|cell|cells|t[\s\-]*cell|abs|absolute))?|t[\s\-]*helper\s*\(?cd\s*4\)?)\b/i.test(
          seg
        ) &&
        !/cd\s*4\s*\/\s*cd\s*8|ratio/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:absolute\s+)?(?:cd\s*4(?:\s*(?:count|cell|cells|t[\s\-]*cell|abs|absolute))?|t[\s\-]*helper\s*\(?cd\s*4\)?)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('cd4', val, trimmedOriginal);
          matchedAnyInLine = true;
          // Also check inline percentage like "CD4 531 (22%)"
          const inlinePct = rest.match(/\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/);
          if (inlinePct && !values.cd4Percent) {
            setField('cd4Percent', normalizeNumberString(inlinePct[1]), trimmedOriginal);
          }
          continue;
        }
      }

      // 6. HBsAg (check NOT Anti-HBs, HBsAb, HBeAg, HBc)
      if (
        /^(?:hbs\s*ag|hepatitis\s*b\s*surface\s*ag|hepatitis\s*b\s*surface\s*antigen)\b/i.test(seg) &&
        !/anti|hbe|hbc/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:hbs\s*ag|hepatitis\s*b\s*surface\s*(?:ag|antigen))(?:\s+rapid(?:\s+test)?)?(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res) {
          setField('hbsag', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 7. Anti-HBs / HBsAb
      if (/^(?:anti[\s\-]*hbs|hbs\s*ab|hepatitis\s*b\s*surface\s*ab)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:anti[\s\-]*hbs|hbs\s*ab|hepatitis\s*b\s*surface\s*ab)(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res === 'Positive' || res === 'Negative') {
          setField('antiHbs', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
        // Quantitative Anti-HBs >= 10 mIU/mL = Positive (immune), < 10 = Negative
        const quant = extractFirstNumeric(rest);
        if (quant) {
          const isLt = quant.startsWith('<');
          const numVal = parseFloat(quant.replace(/^[<>]=?/, ''));
          if (!Number.isNaN(numVal)) {
            const immune = isLt ? numVal > 10 : numVal >= 10;
            setField(
              'antiHbs',
              immune ? 'Positive' : 'Negative',
              trimmedOriginal,
              `แปลจากค่าตัวเลข ${quant} mIU/mL`
            );
            matchedAnyInLine = true;
            continue;
          }
        }
      }

      // 8. Anti-HCV (must check before HCV-Ab)
      if (/^anti[\s\-]*hcv\b/i.test(seg)) {
        const rest = seg.replace(
          /^anti[\s\-]*hcv(?:\s+rapid(?:\s+test)?)?(?:\s+test)?(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res) {
          setField('antiHcv', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 9. HCV-Ab (including "HCV Ab Rapid Test (เฉพาะโครงการ) Negative")
      if (/^(?:hcv[\s\-]*ab|hcv\s+antibody|hepatitis\s*c\s*ab)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:hcv[\s\-]*ab|hcv\s+antibody|hepatitis\s*c\s*ab)(?:\s+rapid(?:\s+test)?)?(?:\s+test)?(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res) {
          setField('hcvAb', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 10. VDRL / RPR
      if (/^(?:vdrl|rpr)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:vdrl|rpr)(?:\s*\([^)]*\))?(?:\s+titer|\s+quantitative|\s+qualitative)?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractVdrlResult(rest);
        if (res) {
          setField('vdrl', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 11. TPHA / TPPA / FTA-ABS / Syphilis Ab
      if (/^(?:tpha|tp[\s\-]*ha|tppa|fta[\s\-]*abs|syphilis\s*(?:ab|antibody|igg|igm|igg\/igm|rapid|test)|treponema)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:tpha|tp[\s\-]*ha|tppa|fta[\s\-]*abs|syphilis\s*(?:ab|antibody|igg|igm|igg\/igm|rapid|test)|treponema(?:\s+pallidum)?(?:\s+ab)?)(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res) {
          setField('tpha', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 12. CryptoAg / CrAg
      if (/^(?:crypto[\s\-]*ag|cryptococc(?:al|us)\s*(?:ag|antigen)|crag)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:crypto[\s\-]*ag|cryptococc(?:al|us)\s*(?:ag|antigen)|crag)(?:\s*\([^)]*\))?(?:\s+serum|\s+lateral\s+flow|\s+lfa)?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res) {
          setField('cryptoAg', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 13. TST / PPD / Mantoux
      if (/^(?:tst|tuberculin\s*skin\s*test|ppd|mantoux)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:tst|tuberculin\s*skin\s*test|ppd|mantoux)(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const res = extractSerologyResult(rest);
        if (res === 'Positive' || res === 'Negative') {
          setField('tst', res, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 14. Creatinine (exclude eGFR, CrCl, Urine, Ratios, clearance)
      if (
        /^(?:serum\s+)?(?:creatinine|cr|scr)\b/i.test(seg) &&
        !/(?:egfr|crcl|clearance|urine|ratio|bun\/|protein\/|albumin\/|microalbumin|ckd[\s\-]*epi|mdrd|upcr|uacr|cr\s*ag)/i.test(
          lower
        )
      ) {
        const rest = seg.replace(
          /^(?:serum\s+)?(?:creatinine|cr|scr)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('cr', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 14.5 HbA1c (check BEFORE FBS & CBC Hb! Handles "Hb A1c 6.7 % (4.8 - 5.9) ( High )")
      if (
        /^(?:h(?:a)?emoglobin\s*a1c|hb\s*a1c|glycated\s*h(?:a)?emoglobin|glycohemoglobin|a1c)\b/i.test(
          seg
        ) &&
        !/(?:eag|estimated\s+average)/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:h(?:a)?emoglobin\s*a1c|hb\s*a1c|glycated\s*h(?:a)?emoglobin|glycohemoglobin|a1c)(?:\s*\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('hba1c', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 15. FBS / Blood Sugar / Fasting Glucose
      if (
        /^(?:fasting\s+blood\s+(?:sugar|glucose)|blood\s+(?:sugar|glucose)|fasting\s+plasma\s+glucose|fasting\s+glucose|fbs|fpg|glucose|bs|น้ำตาลในเลือด|น้ำตาล)\b/i.test(
          seg
        ) &&
        !/(?:hba1c|a1c|urine|urinalysis|csf|pleural|fluid|ogtt|2\s*hr|2[\s\-]*hour|dtx)/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:fasting\s+blood\s+(?:sugar|glucose)|blood\s+(?:sugar|glucose)|fasting\s+plasma\s+glucose|fasting\s+glucose|fbs|fpg|glucose|bs|น้ำตาลในเลือด|น้ำตาล)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('fbs', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 16. ALT / SGPT (handles "SGPT2 (ALT) 14 U/L")
      if (/^(?:sgpt\d*|alt|alanine\s*aminotransferase)\b/i.test(seg) && !/ratio|ast\s*\//i.test(lower)) {
        const rest = seg.replace(
          /^(?:sgpt\d*|alt|alanine\s*aminotransferase)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('alt', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 17. HDL (check BEFORE Cholesterol!)
      if (
        /^(?:direct\s+)?hdl(?:\s*[- ]\s*(?:c|chol(?:esterol)?))?\b/i.test(seg) &&
        !/(?:ratio|non[\s\-]*hdl|chol(?:esterol)?\s*\/\s*hdl|ldl\s*\/\s*hdl|hdl\s*\/\s*ldl)/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:direct\s+)?hdl(?:\s*[- ]\s*(?:c|chol(?:esterol)?))?\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('hdl', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 18. LDL (check BEFORE Cholesterol!)
      if (
        /^(?:direct\s+|calc(?:ulated)?\s+)?ldl(?:\s*[- ]\s*(?:c|chol(?:esterol)?))?\b/i.test(seg) &&
        !/(?:ratio|vldl|ldl\s*\/\s*hdl|hdl\s*\/\s*ldl|chol(?:esterol)?\s*\/\s*ldl)/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:direct\s+|calc(?:ulated)?\s+)?ldl(?:\s*[- ]\s*(?:c|chol(?:esterol)?))?\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('ldl', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 19. Total Cholesterol
      if (
        /^(?:total\s+cholesterol|cholesterol|t[\s\-]*chol|chol|tc|คอเลสเตอรอล|คลอเรสเตอรอล)\b/i.test(
          seg
        ) &&
        !/(?:hdl|ldl|vldl|ratio|urine|chol(?:esterol)?\s*\/\s*hdl)/i.test(lower)
      ) {
        const rest = seg.replace(
          /^(?:total\s+cholesterol|cholesterol|t[\s\-]*chol|chol|tc|คอเลสเตอรอล|คลอเรสเตอรอล)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('chol', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 20. Triglyceride / TG
      if (/^(?:triglycerides?|trig|tg|ไตรกลีเซอไรด์)\b/i.test(seg)) {
        const rest = seg.replace(
          /^(?:triglycerides?|trig|tg|ไตรกลีเซอไรด์)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i,
          ''
        );
        const val = extractFirstNumeric(rest);
        if (val) {
          setField('tg', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 21. CXR
      if (/^(?:cxr|chest\s*x[\s\-]*ray|chest\s*radiograph)\b/i.test(seg)) {
        const rest = seg
          .replace(/^(?:cxr|chest\s*x[\s\-]*ray|chest\s*radiograph)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '')
          .trim();
        if (rest) {
          setField('cxr', rest, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }

      // 22. CBC Differential (check BEFORE WBC Count!)
      const diffStripped = seg.replace(/^(?:wbc\s+)?(?:manual\s+|auto(?:mate[d]?)?\s+)?diff(?:erential)?\s*[:=\-]?\s*/i, '');

      // Skip absolute counts like "Absolute Neutrophil" / "ANC" / "ALC"
      if (!/(?:^absolute\b|\banc\b|\balc\b|\babs\b)/i.test(diffStripped)) {
        if (/^(?:neutrophils?|neut|neu|pmn|seg(?:mented)?|band)\b/i.test(diffStripped)) {
          const rest = diffStripped.replace(/^(?:neutrophils?|neut|neu|pmn|seg(?:mented)?|band)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
          const val = extractFirstNumeric(rest);
          if (val) {
            setCbc('NEU', val, trimmedOriginal);
            matchedAnyInLine = true;
            continue;
          }
        }
        if (/^(?:eosinophils?|eos|eo)\b/i.test(diffStripped)) {
          const rest = diffStripped.replace(/^(?:eosinophils?|eos|eo)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
          const val = extractFirstNumeric(rest);
          if (val) {
            setCbc('EO', val, trimmedOriginal);
            matchedAnyInLine = true;
            continue;
          }
        }
        if (/^(?:basophils?|baso|bas|ba)\b/i.test(diffStripped)) {
          const rest = diffStripped.replace(/^(?:basophils?|baso|bas|ba)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
          const val = extractFirstNumeric(rest);
          if (val) {
            setCbc('BA', val, trimmedOriginal);
            matchedAnyInLine = true;
            continue;
          }
        }
        if (/^(?:lymphocytes?|lymph|lym)\b/i.test(diffStripped)) {
          const rest = diffStripped.replace(/^(?:lymphocytes?|lymph|lym)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
          const val = extractFirstNumeric(rest);
          if (val) {
            setCbc('LYM', val, trimmedOriginal);
            matchedAnyInLine = true;
            continue;
          }
        }
        if (/^(?:monocytes?|mono|mon)\b/i.test(diffStripped)) {
          const rest = diffStripped.replace(/^(?:monocytes?|mono|mon)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
          const val = extractFirstNumeric(rest);
          if (val) {
            setCbc('MONO', val, trimmedOriginal);
            matchedAnyInLine = true;
            continue;
          }
        }
        // Single-letter short forms only when followed by = or : or clear number in compact mode (e.g. "N 76", "L 14")
        if (segments.length >= 2) {
          const shortDiff = diffStripped.match(/^(N|E|B|L|M)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*%?$/);
          if (shortDiff) {
            const map: Record<string, string> = { N: 'NEU', E: 'EO', B: 'BA', L: 'LYM', M: 'MONO' };
            setCbc(map[shortDiff[1]], normalizeNumberString(shortDiff[2]), trimmedOriginal);
            matchedAnyInLine = true;
            continue;
          }
        }
      }

      // 23. CBC Core (Hb, Hct, WBC, Plt, MCV, RDW)
      if (/^(?:hemoglobin|haemoglobin|hgb|hb)\b/i.test(seg) && !/(?:a1c|hba1c|urine|fetal|hbf|hba2)/i.test(lower)) {
        const rest = seg.replace(/^(?:hemoglobin|haemoglobin|hgb|hb)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
        const val = extractFirstNumeric(rest);
        if (val) {
          setCbc('Hb', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }
      if (/^(?:hematocrit|haematocrit|hct)\b/i.test(seg)) {
        const rest = seg.replace(/^(?:hematocrit|haematocrit|hct)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
        const val = extractFirstNumeric(rest);
        if (val) {
          setCbc('Hct', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }
      if (
        /^(?:wbc(?:\s*count)?|white\s*blood\s*cell(?:\s*count)?|total\s*wbc|leukocytes?)\b/i.test(seg) &&
        !/(?:diff|urine|stool|csf|body|pleural|ascit)/i.test(lower)
      ) {
        const rest = seg.replace(/^(?:wbc(?:\s*count)?|white\s*blood\s*cell(?:\s*count)?|total\s*wbc|leukocytes?)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
        const val = extractFirstNumeric(rest);
        if (val) {
          setCbc('WBC', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }
      if (/^(?:platelet(?:\s*count)?|plt(?:\s*count)?)\b/i.test(seg) && !/(?:smear|morph|mpv|pct|pdw)/i.test(lower)) {
        const rest = seg.replace(/^(?:platelet(?:\s*count)?|plt(?:\s*count)?)\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
        const val = extractFirstNumeric(rest);
        if (val) {
          setCbc('Plt', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }
      if (/^mcv\b/i.test(seg)) {
        const rest = seg.replace(/^mcv\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
        const val = extractFirstNumeric(rest);
        if (val) {
          setCbc('MCV', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }
      if (/^rdw(?:\s*[- ]\s*cv)?\b/i.test(seg) && !/rdw\s*[- ]\s*sd/i.test(lower)) {
        const rest = seg.replace(/^rdw(?:\s*[- ]\s*cv)?\s*(?:\([^)]*\))?\s*[:=\-]?\s*/i, '');
        const val = extractFirstNumeric(rest);
        if (val) {
          setCbc('RDW', val, trimmedOriginal);
          matchedAnyInLine = true;
          continue;
        }
      }
    }

    if (!matchedAnyInLine) {
      ignoredLines.push(trimmedOriginal);
    }
  }

  // Fallback for HIV / HBV VL if only a Log TND line existed
  if (!values.hivVl && !hivVlNoResult && hivVlFromLogFallback) {
    hivVlIsTnd = true;
    setField(
      'hivVl',
      hivVlFromLogFallback.value,
      hivVlFromLogFallback.source,
      'แปลจากผล HIV VL Log (TND)',
      hivVlFromLogFallback.date
    );
  }
  if (!values.hbvVl && hbvVlFromLogFallback) {
    setField(
      'hbvVl',
      hbvVlFromLogFallback.value,
      hbvVlFromLogFallback.source,
      'แปลจากผล HBV VL Log (TND)',
      hbvVlFromLogFallback.date
    );
  }

  // Prefer LOD threshold from HIV Viral Load remark when result is TND / not detected
  if (hivVlLodFromRemark && (hivVlIsTnd || (!values.hivVl && !hivVlNoResult))) {
    const prevSource = sourceLines.hivVl
      ? `${sourceLines.hivVl}\n${hivVlLodFromRemark.source}`
      : hivVlLodFromRemark.source;
    const prevDate = fieldDates.hivVl;
    setField(
      'hivVl',
      hivVlLodFromRemark.value,
      prevSource,
      'อ้างอิง LOD จากหมายเหตุ TND',
      prevDate
    );
  }

  // Use TPHA result extracted from remark line (e.g. "VDRL (RPR):หมายเหตุ TPHA = Reactive")
  if (tphaFromRemark && !values.tpha) {
    setField(
      'tpha',
      tphaFromRemark.value,
      tphaFromRemark.source,
      'ดึงจากหมายเหตุ VDRL',
      tphaFromRemark.date ?? fieldDates.vdrl
    );
  }

  // Assemble CBC formatted string if any CBC sub-field was captured
  const cbcBucketKeys = Object.keys(cbcItemsByDate);
  const realCbcDates = cbcBucketKeys.filter((k) => k !== '__NO_DATE__');
  const cbcSummary = formatCbcSummary(cbcItems);
  if (cbcSummary) {
    values.cbc = cbcSummary;
    sourceLines.cbc = cbcSourceLines.join('\n');
    if (realCbcDates.length === 1) {
      fieldDates.cbc = realCbcDates[0];
    } else if (currentCbcSectionDate) {
      fieldDates.cbc = currentCbcSectionDate;
    }
  }

  const entries: ParsedLabEntry[] = [];
  for (const key of FIELD_ORDER) {
    if (key === 'cbc' && realCbcDates.length > 1) {
      // Multiple distinct CBC dates -> emit one entry per date
      for (const d of realCbcDates.sort((a, b) => b.localeCompare(a))) {
        const summaryForDate = formatCbcSummary(cbcItemsByDate[d]);
        if (summaryForDate) {
          entries.push({
            key: 'cbc',
            label: FIELD_LABELS.cbc,
            value: summaryForDate,
            sourceLine: (cbcSourceLinesByDate[d] || []).join('\n'),
            detectedDate: d,
          });
        }
      }
      if (cbcItemsByDate.__NO_DATE__) {
        const summaryUndated = formatCbcSummary(cbcItemsByDate.__NO_DATE__);
        if (summaryUndated) {
          entries.push({
            key: 'cbc',
            label: FIELD_LABELS.cbc,
            value: summaryUndated,
            sourceLine: (cbcSourceLinesByDate.__NO_DATE__ || []).join('\n'),
            detectedDate: currentCbcSectionDate,
          });
        }
      }
      continue;
    }

    const val = values[key];
    if (val !== undefined && val !== '') {
      entries.push({
        key,
        label: FIELD_LABELS[key],
        value: val,
        sourceLine: sourceLines[key] || '',
        detectedDate: fieldDates[key],
        ambiguousHcvVlTiming: key === 'hcvPreVl' && hcvVlAmbiguous ? true : undefined,
        note: notes[key],
      });
    }
  }

  return {
    entries,
    values,
    cbcItems,
    firstDetectedDate,
    ignoredLines,
  };
};
