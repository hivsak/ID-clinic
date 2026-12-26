import { MedicalEventType } from '../../types';
import { extractDateIsoFromLine } from './labTextParser';

export const ARV_DRUGS: string[] = [
  'TDF',
  'TAF',
  'AZT',
  'ABC',
  '3TC',
  'FTC',
  'DTG',
  'DRV/r',
  'DRV/c',
  'RPV',
  'EFV',
  'NVP',
  'D4T',
  'BIC',
  'RAL',
  'LPV/r',
  'ATV/r',
];

export const ARV_SHORTCUTS: Array<{ label: string; drugs: string[] }> = [
  { label: 'TLD', drugs: ['TDF', '3TC', 'DTG'] },
  { label: 'Kocitaf', drugs: ['TAF', 'FTC', 'DTG'] },
  { label: 'GPOvir-T', drugs: ['TDF', 'FTC', 'EFV'] },
  { label: 'Zilavir', drugs: ['AZT', '3TC'] },
  { label: 'Teno-EM', drugs: ['TDF', 'FTC'] },
  { label: 'Alacovir', drugs: ['ABC', '3TC'] },
];

export const INFECTION_GROUPS: Record<string, string[]> = {
  'เชื้อรา (Fungal)': [
    'Oral and Esophageal Candidiasis',
    'Pneumocystis Pneumonia (PJP)',
    'Cryptococcosis',
    'Histoplasmosis',
    'Talaromycosis',
  ],
  'เชื้อแบคทีเรีย (Bacterial)': [
    'Tuberculosis',
    'Mycobacterium Avium Complex (MAC)',
    'Recurrent Salmonella Septicemia',
  ],
  'เชื้อไวรัส (Viral)': [
    'Cytomegalovirus',
    'Progressive Multifocal Leukoencephalopathy (PML)',
    'Chronic Herpes Simplex Virus (HSV)',
    'Varicella Zoster Virus (VZV)',
  ],
  'โปรโตซัว/ปรสิต (Protozoa/Parasite)': [
    'Toxoplasmosis',
    'Cryptosporidiosis',
    'Isosporiasis',
    'Cyclosporiasis',
  ],
  'มะเร็ง (Cancers)': [
    'Kaposi’s Sarcoma (KS)',
    'Non-Hodgkin’s Lymphoma (NHL)',
    'Invasive Cervical Cancer',
  ],
};

export const TB_TYPES: string[] = [
  'Disemminated TB',
  'TB lung',
  'TB larynx',
  'TB lymphadinitis',
  'TB pleuritis',
  'TB pericarditis',
  'TB peritonitis',
  'Tb colitis',
  'TB meningitis',
  'Tuberculoma',
  'TB spine',
  'TB arthritis',
  'TB endophthalmitis',
  'TB Liver abscess',
  'TB splenic abscess',
  'TB muscle abscess',
  'TB Nephritis',
];

export const EVENT_TYPE_LABEL_MAP: Record<MedicalEventType, string> = {
  [MedicalEventType.DIAGNOSIS]: 'ได้รับการวินิจฉัย',
  [MedicalEventType.ART_START]: 'เริ่มยา',
  [MedicalEventType.PROPHYLAXIS]: 'การป้องกัน',
  [MedicalEventType.MISSED_MEDS]: 'ประวัติขาดยา',
  [MedicalEventType.ART_CHANGE]: 'เปลี่ยนสูตรยา',
  [MedicalEventType.OPPORTUNISTIC_INFECTION]: 'การติดเชื้อ',
  [MedicalEventType.LAB_RESULT]: 'CD4, Viral load',
  [MedicalEventType.OTHER]: 'อื่นๆ',
};

export const TPT_REGIMENS = ['3HP', '1HP', '3HR', '6INH', '9INH', '4R'];

export interface ParsedHivEvent {
  tempId: string;
  selected: boolean;
  type: MedicalEventType;
  date: string; // YYYY-MM-DD or ''
  title: string;
  details: Record<string, any>;
  sourceText: string;
  warnings: string[];
  unknownDrugs: string[];
  isRestart?: boolean;
}

export interface ParsedHivTextResult {
  events: ParsedHivEvent[];
  ignoredLines: string[];
}

// Normalized lookup key (lowercase, remove spaces/hyphens/underscores)
const normalizeDrugKey = (token: string): string =>
  token
    .toLowerCase()
    .replace(/[\s\-_]+/g, '')
    .trim();

// Single-drug canonical lookup (also corrects common typo 3CT -> 3TC)
const SINGLE_DRUG_MAP: Record<string, string> = {
  tdf: 'TDF',
  taf: 'TAF',
  azt: 'AZT',
  zdv: 'AZT',
  abc: 'ABC',
  '3tc': '3TC',
  '3ct': '3TC',
  ftc: 'FTC',
  dtg: 'DTG',
  'drv/r': 'DRV/r',
  drvr: 'DRV/r',
  'drv/c': 'DRV/c',
  drvc: 'DRV/c',
  rpv: 'RPV',
  efv: 'EFV',
  nvp: 'NVP',
  d4t: 'D4T',
  bic: 'BIC',
  ral: 'RAL',
  'lpv/r': 'LPV/r',
  lpvr: 'LPV/r',
  'atv/r': 'ATV/r',
  atvr: 'ATV/r',
};

// Fixed-dose combination brand / shorthand lookup
const ARV_COMBO_MAP: Record<string, string[]> = {
  teevir: ['TDF', 'FTC', 'EFV'],
  gpovirt: ['TDF', 'FTC', 'EFV'],
  gpovirs30: ['D4T', '3TC', 'NVP'],
  gpovirz250: ['AZT', '3TC', 'NVP'],
  tld: ['TDF', '3TC', 'DTG'],
  kocitaf: ['TAF', 'FTC', 'DTG'],
  zilavir: ['AZT', '3TC'],
  tenoem: ['TDF', 'FTC'],
  alacovir: ['ABC', '3TC'],
};

// Exact canonical drug tokens that should be ignored as non-drug stop words inside a regimen phrase
const DRUG_STOP_WORDS = new Set([
  'po',
  'od',
  'bid',
  'tid',
  'qid',
  'hs',
  'pc',
  'ac',
  'tab',
  'tabs',
  'cap',
  'caps',
  'mg',
  'q',
  'hr',
  'hrs',
  'x',
  'for',
  'days',
  'day',
  'wk',
  'wks',
  'mo',
  'mos',
  'at',
  'in',
  'on',
  'with',
  'from',
  'to',
  'as',
  'and',
  'art',
  'arv',
  'haart',
  'regimen',
  'start',
  'started',
  'restart',
  'restarted',
  'switch',
  'switched',
  'change',
  'changed',
  'continue',
  'rm',
  'เริ่ม',
  'เริ่มยา',
  'เปลี่ยน',
  'เปลี่ยนยา',
  'เปลี่ยนสูตร',
  'เป็น',
  'จาก',
  'สูตร',
  'ที่',
  'ต่อ',
  'วัน',
  'เดือน',
  'สัปดาห์',
  'เม็ด',
  'กิน',
  'ทาน',
  'เดิม',
  'ใหม่',
  'โดย',
  'เหตุผล',
  'เนื่องจาก',
  'เพราะ',
]);

// Known hospital boost pattern when parsing slash combos like TDF/FTC/EFV vs DRV/r
const protectSlashBoosters = (raw: string): string =>
  raw
    .replace(/\b(DRV|LPV|ATV)\s*\/\s*(r|c)\b/gi, (_, a, b) => `${a.toUpperCase()}__SLASH__${b.toLowerCase()}`);

const restoreSlashBoosters = (tok: string): string =>
  tok.replace(/__SLASH__/g, '/');

export interface ParsedRegimenResult {
  regimen: string; // e.g. "TDF + 3TC + DTG"
  drugs: string[];
  unknownDrugs: string[];
  rawText: string;
}

export const parseArvRegimenText = (rawPhrase: string): ParsedRegimenResult => {
  const cleaned = rawPhrase
    .replace(/[\u00A0\u200B\uFEFF]/g, ' ')
    .replace(/[,;()[\]{}]+/g, ' ')
    .trim();

  if (!cleaned) {
    return { regimen: '', drugs: [], unknownDrugs: [], rawText: '' };
  }

  // Strip common dosing tails like "1 tab OD", "1x1 po pc", "ครั้งละ 1 เม็ด"
  let core = cleaned
    .replace(/\b\d+\s*(?:x\s*\d+|tab(?:s)?|cap(?:s)?|mg|ml|เม็ด)\b.*$/i, '')
    .replace(/\b(?:od|bid|tid|qid|po|hs|pc|ac)\b.*$/i, '')
    .replace(/\s+(?:with|ร่วมกับ|และเป็น|เพราะ|เนื่องจาก|เหตุผล|by|due\s+to|because|reason|s\/e|se|adr|ผลข้างเคียง)\b.*$/i, '')
    .trim();

  if (!core) core = cleaned;

  const protectedCore = protectSlashBoosters(core);

  // Split by '+', '/', '&', 'and', whitespace while keeping brand names like "GPOvir-T", "Teno-EM", "GPOvir-S30", "GPOvir-Z250" intact
  const rawTokens = protectedCore
    .split(/[\s+/&,]+/)
    .map((t) => restoreSlashBoosters(t.trim()))
    .filter(Boolean);

  const drugs: string[] = [];
  const unknownDrugs: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    const norm = normalizeDrugKey(tok);
    if (!norm) continue;

    // Handle 2-token brand names like "GPOvir T", "GPOvir S30", "GPOvir Z250", "Teno EM"
    if (i + 1 < rawTokens.length) {
      const nextNorm = normalizeDrugKey(rawTokens[i + 1]);
      const combined = norm + nextNorm;
      if (ARV_COMBO_MAP[combined]) {
        for (const d of ARV_COMBO_MAP[combined]) {
          if (!drugs.includes(d)) drugs.push(d);
        }
        i += 1;
        continue;
      }
    }

    if (ARV_COMBO_MAP[norm]) {
      for (const d of ARV_COMBO_MAP[norm]) {
        if (!drugs.includes(d)) drugs.push(d);
      }
      continue;
    }

    if (SINGLE_DRUG_MAP[norm]) {
      const canonical = SINGLE_DRUG_MAP[norm];
      if (!drugs.includes(canonical)) drugs.push(canonical);
      continue;
    }

    // Skip pure stop words, numbers, or punctuation tokens
    if (
      DRUG_STOP_WORDS.has(norm) ||
      DRUG_STOP_WORDS.has(tok.toLowerCase()) ||
      /^\d+(?:\.\d+)?$/.test(tok) ||
      /^[^\p{L}\p{N}]+$/u.test(tok)
    ) {
      continue;
    }

    // Skip pure Thai commentary tokens after we've already found drug(s)
    if (drugs.length > 0 && /^[\u0E00-\u0E7F]+$/.test(tok)) {
      break;
    }

    // Record unrecognized drug token (avoid capturing pure long Thai sentences as drug names)
    if (/[A-Za-z]/.test(tok) || drugs.length === 0) {
      if (!unknownDrugs.includes(tok)) {
        unknownDrugs.push(tok);
      }
    }
  }

  return {
    regimen: drugs.join(' + '),
    drugs,
    unknownDrugs,
    rawText: core,
  };
};

// Strip the first date token from a line so remaining text is clean
const stripDateFromLine = (line: string): string => {
  const thaiMonths =
    '(?:ม\\.ค\\.?|ก\\.พ\\.?|มี\\.ค\\.?|เม\\.ย\\.?|พ\\.ค\\.?|มิ\\.ย\\.?|ก\\.ค\\.?|ส\\.ค\\.?|ก\\.ย\\.?|ต\\.ค\\.?|พ\\.ย\\.?|ธ\\.ค\\.?|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)';
  return line
    .replace(new RegExp(`\\b\\d{1,2}\\s+${thaiMonths}\\s*\\d{2,4}\\b`, 'i'), '')
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/, '')
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/, '')
    .replace(/^[\s:,\-–—]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const startsWithDate = (line: string): boolean => {
  const thaiMonths =
    '(?:ม\\.ค\\.?|ก\\.พ\\.?|มี\\.ค\\.?|เม\\.ย\\.?|พ\\.ค\\.?|มิ\\.ย\\.?|ก\\.ค\\.?|ส\\.ค\\.?|ก\\.ย\\.?|ต\\.ค\\.?|พ\\.ย\\.?|ธ\\.ค\\.?|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)';
  const s = line.trim();
  return (
    /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}(?!\d)/.test(s) ||
    /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?!\d)/.test(s) ||
    new RegExp(`^\\d{1,2}\\s+${thaiMonths}\\s*\\d{2,4}(?!\\d)`, 'i').test(s)
  );
};

// Also support English month dates like "4 Jun 2025", "June 4, 2025"
const EN_MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const extractAnyDateIso = (line: string): string | null => {
  const thaiOrNumeric = extractDateIsoFromLine(line);
  if (thaiOrNumeric) return thaiOrNumeric;

  const s = line.replace(/[\u00A0\u200B\uFEFF]/g, ' ');
  const dmyEn = s.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\.?\s*,?\s*(\d{2,4})\b/i);
  if (dmyEn) {
    const day = Number(dmyEn[1]);
    const month = EN_MONTH_MAP[dmyEn[2].toLowerCase()];
    let year = Number(dmyEn[3]);
    if (year >= 2400) year -= 543;
    else if (year < 100) year = year >= 40 ? 2500 + year - 543 : 2000 + year;
    if (month && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
};

const stripAnyDateFromLine = (line: string): string => {
  const stripped = stripDateFromLine(line);
  return stripped
    .replace(/\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\.?\s*,?\s*\d{2,4}\b/i, '')
    .replace(/^[\s:,\-–—]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const isDiagnosisLine = (line: string): boolean => {
  const s = line.trim();
  return (
    /(?:case\s+hiv|hiv\s+infection|diagnosed?\s+(?:with\s+)?hiv|dx\s+hiv|ได้รับการวินิจฉัย|วินิจฉัย\s*hiv|ทราบผล\s*hiv|anti-?hiv\s*(?:positive|\+)|ตรวจพบ\s*hiv)/i.test(s) ||
    (/(?:\bdx\b)/i.test(s) && !isOnlyOiLine(s))
  );
};

// --- Opportunistic Infection Detection ---

interface InfectionMatchRule {
  canonical: string;
  patterns: RegExp[];
  parent?: string; // e.g., 'Tuberculosis' for TB subtypes
}

const TB_SUBTYPE_RULES: InfectionMatchRule[] = [
  { canonical: 'Disemminated TB', parent: 'Tuberculosis', patterns: [/\bdis+em+inated\s*tb\b/i, /\bmiliary\s*tb\b/i, /\bdtb\b/i, /tb\s*แพร่กระจาย/i, /วัณโรคแพร่กระจาย/i] },
  { canonical: 'TB lung', parent: 'Tuberculosis', patterns: [/\btb\s*lung\b/i, /\bpulmonary\s*tb\b/i, /\btb\s*pulmonary\b/i, /\bptb\b/i, /tb\s*ปอด/i, /วัณโรคปอด/i] },
  { canonical: 'TB larynx', parent: 'Tuberculosis', patterns: [/\btb\s*larynx\b/i, /\blaryngeal\s*tb\b/i] },
  { canonical: 'TB lymphadinitis', parent: 'Tuberculosis', patterns: [/\btb\s*lymphad[ei]nitis\b/i, /\btb\s*ln\b/i, /\bln\s*tb\b/i, /tb\s*ต่อมน้ำเหลือง/i, /วัณโรคต่อมน้ำเหลือง/i] },
  { canonical: 'TB pleuritis', parent: 'Tuberculosis', patterns: [/\btb\s*pleur(?:itis|al|a)\b/i, /\bpleural\s*tb\b/i, /tb\s*เยื่อหุ้มปอด/i, /วัณโรคเยื่อหุ้มปอด/i] },
  { canonical: 'TB pericarditis', parent: 'Tuberculosis', patterns: [/\btb\s*pericarditis\b/i, /\bpericardial\s*tb\b/i, /tb\s*เยื่อหุ้มหัวใจ/i] },
  { canonical: 'TB peritonitis', parent: 'Tuberculosis', patterns: [/\btb\s*peritonitis\b/i, /\bperitoneal\s*tb\b/i, /tb\s*เยื่อบุช่องท้อง/i] },
  { canonical: 'Tb colitis', parent: 'Tuberculosis', patterns: [/\btb\s*colitis\b/i, /\bintestinal\s*tb\b/i, /tb\s*ลำไส้/i, /วัณโรคลำไส้/i] },
  { canonical: 'TB meningitis', parent: 'Tuberculosis', patterns: [/\btb\s*meningitis\b/i, /\btbm\b/i, /tb\s*เยื่อหุ้มสมอง/i, /วัณโรคเยื่อหุ้มสมอง/i] },
  { canonical: 'Tuberculoma', parent: 'Tuberculosis', patterns: [/\btuberculoma\b/i] },
  { canonical: 'TB spine', parent: 'Tuberculosis', patterns: [/\btb\s*spine\b/i, /\bpott'?s?\s*disease\b/i, /tb\s*กระดูกสันหลัง/i, /วัณโรคกระดูกสันหลัง/i] },
  { canonical: 'TB arthritis', parent: 'Tuberculosis', patterns: [/\btb\s*arthritis\b/i, /tb\s*ข้อ/i] },
  { canonical: 'TB endophthalmitis', parent: 'Tuberculosis', patterns: [/\btb\s*endophthalmitis\b/i] },
  { canonical: 'TB Liver abscess', parent: 'Tuberculosis', patterns: [/\btb\s*liver\s*abscess\b/i] },
  { canonical: 'TB splenic abscess', parent: 'Tuberculosis', patterns: [/\btb\s*splenic\s*abscess\b/i] },
  { canonical: 'TB muscle abscess', parent: 'Tuberculosis', patterns: [/\btb\s*muscle\s*abscess\b/i] },
  { canonical: 'TB Nephritis', parent: 'Tuberculosis', patterns: [/\btb\s*nephritis\b/i] },
];

const MAIN_INFECTION_RULES: InfectionMatchRule[] = [
  { canonical: 'Oral and Esophageal Candidiasis', patterns: [/\b(?:oral|esophageal|oesophageal)?\s*candidiasis\b/i, /\boral\s*thrush\b/i, /\bcandida\b/i, /เชื้อราในปาก/i, /เชื้อราหลอดอาหาร/i, /ฝ้าขาวในปาก/i] },
  { canonical: 'Pneumocystis Pneumonia (PJP)', patterns: [/\bpjp\b/i, /\bpcp\b/i, /\bpneumocystis(?:\s+pneumonia|\s+jirovecii)?\b/i] },
  { canonical: 'Cryptococcosis', patterns: [/\bcryptococcosis\b/i, /\bcryptococcal\b/i, /\bcryptococcus\b/i, /\bcrypto(?:coccal)?\s*meningitis\b/i, /คริปโตค็อก/i] },
  { canonical: 'Histoplasmosis', patterns: [/\bhistoplasmosis\b/i, /\bhistoplasma\b/i] },
  { canonical: 'Talaromycosis', patterns: [/\btalaromycosis\b/i, /\btalaromyces\b/i, /\bpenicilliosis\b/i, /\bpenicillium\b/i, /\bmarneffei\b/i] },
  { canonical: 'Tuberculosis', patterns: [/\btuberculosis\b/i, /วัณโรค/i, /\btb\b/i] },
  { canonical: 'Mycobacterium Avium Complex (MAC)', patterns: [/\bmycobacterium\s+avium\b/i, /\bmac\b/i] },
  { canonical: 'Recurrent Salmonella Septicemia', patterns: [/\bsalmonella\b/i] },
  { canonical: 'Cytomegalovirus', patterns: [/\bcytomegalovirus\b/i, /\bcmv\b/i] },
  { canonical: 'Progressive Multifocal Leukoencephalopathy (PML)', patterns: [/\bpml\b/i, /\bmultifocal\s+leukoencephalopathy\b/i] },
  { canonical: 'Chronic Herpes Simplex Virus (HSV)', patterns: [/\bhsv\b/i, /\bherpes\s*simplex\b/i, /เริมเรื้อรัง/i] },
  { canonical: 'Varicella Zoster Virus (VZV)', patterns: [/\bvzv\b/i, /\bvaricella\s*zoster\b/i, /\bherpes\s*zoster\b/i, /\bshingles\b/i, /งูสวัด/i] },
  { canonical: 'Toxoplasmosis', patterns: [/\btoxoplasmosis\b/i, /\btoxo(?:plasma)?\b/i] },
  { canonical: 'Cryptosporidiosis', patterns: [/\bcryptosporidiosis\b/i, /\bcryptosporidium\b/i] },
  { canonical: 'Isosporiasis', patterns: [/\bisosporiasis\b/i, /\bisospora\b/i, /\bcystoisospora\b/i] },
  { canonical: 'Cyclosporiasis', patterns: [/\bcyclosporiasis\b/i, /\bcyclospora\b/i] },
  { canonical: 'Kaposi’s Sarcoma (KS)', patterns: [/\bkaposi/i, /\bks\b/i] },
  { canonical: 'Non-Hodgkin’s Lymphoma (NHL)', patterns: [/\bnon[-\s]?hodgkin/i, /\bnhl\b/i, /\blymphoma\b/i] },
  { canonical: 'Invasive Cervical Cancer', patterns: [/\bcervical\s+cancer\b/i, /มะเร็งปากมดลูก/i] },
];

const isNegatedMatch = (text: string, matchIndex: number): boolean => {
  const before = text.slice(Math.max(0, matchIndex - 20), matchIndex).toLowerCase();
  const after = text.slice(matchIndex, matchIndex + 30).toLowerCase();
  if (/(?:no|not|without|denies?|deny|neg(?:ative)?|r\/o|rule\s*out|exclude|ไม่มี|ไม่พบ|ไม่ใช่|ปราศจาก|ไม่ได้เป็น)\s*$/i.test(before)) {
    return true;
  }
  if (/^[^\n,;]{0,20}\b(?:negative|neg|nr|non[-\s]?reactive|not\s+found|normal)\b/i.test(after)) {
    return true;
  }
  return false;
};

export const detectOpportunisticInfections = (rawText: string): string[] => {
  // Ignore lab lines like "CryptoAg Negative" or TPT prophylaxis lines ("TPT", "prevent TB", "ป้องกัน TB")
  const sanitized = rawText
    .replace(/\bcrypto\s*ag\b[^\n,;]*/gi, '')
    .replace(/\b(?:tpt|3hp|1hp|3hr|6inh|9inh|4r)\b/gi, '')
    .replace(/ป้องกัน\s*(?:tb|วัณโรค|pjp|pcp)/gi, '')
    .replace(/(?:pjp|pcp)\s*prophylaxis/gi, '');

  const found = new Set<string>();

  for (const rule of TB_SUBTYPE_RULES) {
    for (const re of rule.patterns) {
      const m = sanitized.match(re);
      if (m && m.index !== undefined && !isNegatedMatch(sanitized, m.index)) {
        found.add(rule.canonical);
        if (rule.parent) found.add(rule.parent);
        break;
      }
    }
  }

  for (const rule of MAIN_INFECTION_RULES) {
    // Avoid matching generic "TB" in "anti-TB" unless already meaningful; actually "start anti-TB" indicates TB, so allow it
    for (const re of rule.patterns) {
      const m = sanitized.match(re);
      if (m && m.index !== undefined && !isNegatedMatch(sanitized, m.index)) {
        // Avoid matching "KS" inside unrelated contexts or "CM" alone
        if (rule.canonical === 'Kaposi’s Sarcoma (KS)' && /\bks\b/i.test(m[0]) && !/kaposi|sarcoma|dx|oi|infection|ติดเชื้อ|มะเร็ง/i.test(sanitized)) {
          continue;
        }
        // Avoid matching generic "TB" inside "TB screening" / "TB screen" / "CXR"
        if (rule.canonical === 'Tuberculosis' && /\btb\b/i.test(m[0]) && /\btb\s*(?:screen|test|tst|igra|skin)/i.test(sanitized.slice(m.index, m.index + 15))) {
          continue;
        }
        found.add(rule.canonical);
        break;
      }
    }
  }

  return Array.from(found);
};

const isOnlyOiLine = (line: string): boolean => {
  const ois = detectOpportunisticInfections(line);
  return ois.length > 0 && !/hiv\s+infection|case\s+hiv|วินิจฉัย\s*hiv|ตรวจพบ\s*hiv/i.test(line);
};

// Detect missed meds / Loss F/U while ignoring negations like "ไม่ขาดยา"
const isMissedMedsLine = (text: string): boolean => {
  const hasNegation = /(?:ไม่ขาดยา|ไม่ได้ขาดยา|ไม่เคยขาดยา|ไม่มีขาดยา|no\s+loss|not?\s+missed|no\s+ltfu)/i.test(text);
  if (hasNegation) {
    // Strip negated phrase and check if a positive missed-meds cue remains
    const stripped = text.replace(/(?:ไม่ขาดยา|ไม่ได้ขาดยา|ไม่เคยขาดยา|ไม่มีขาดยา|no\s+loss|not?\s+missed|no\s+ltfu)/gi, '');
    return /(?:loss\s*f\/?u|lost\s+to\s+follow|l\/?fu|\bltfu\b|ขาดยา|หยุดยาเอง|ไม่ได้กินยา|ไม่กินยา|off\s*ยาเอง)/i.test(stripped);
  }
  return /(?:loss\s*f\/?u|lost\s+to\s+follow|l\/?fu|\bltfu\b|ขาดยา|หยุดยาเอง|ไม่ได้กินยา|ไม่กินยา|off\s*ยาเอง)/i.test(text);
};

const isArtStartLine = (text: string): { matched: boolean; isRestart: boolean; drugPart: string } => {
  const m = text.match(/\b(re-?start(?:ed)?|start(?:ed)?)\b(?:\s+(?:art|arv|haart|ยา|ยาต้าน))?\s*[:\-]?\s*(.+)?/i);
  if (m) {
    // Skip TPT / prophylaxis / OI treatment starts
    const after = (m[2] || '').trim();
    if (/^(?:tpt|3hp|1hp|3hr|6inh|9inh|4r|bactrim|cotrimoxazole|pjp\s*prophylaxis|anti-?tb|tb\s*tx|tb\s*treatment|fluconazole|amphoter|ampho|acyclovir)\b/i.test(after)) {
      return { matched: false, isRestart: false, drugPart: '' };
    }
    return {
      matched: true,
      isRestart: /^re/i.test(m[1]),
      drugPart: after,
    };
  }
  const th = text.match(/(?:เริ่มใหม่|กลับมาเริ่มยา|เริ่มกินยา|เริ่มรับยา|เริ่มยา|เริ่ม\s*(?:art|arv))(?:\s*(?:art|arv|สูตร|ยา))?\s*[:\-]?\s*(.+)?/i);
  if (th) {
    const after = (th[1] || '').trim();
    if (/^(?:tpt|3hp|1hp|3hr|6inh|9inh|4r|ยาป้องกัน|ป้องกัน|bactrim|cotrimoxazole|anti-?tb|ยาวัณโรค)/i.test(after)) {
      return { matched: false, isRestart: false, drugPart: '' };
    }
    return {
      matched: true,
      isRestart: /เริ่มใหม่|กลับมา/.test(th[0]),
      drugPart: after,
    };
  }
  return { matched: false, isRestart: false, drugPart: '' };
};

const isArtChangeLine = (text: string): { matched: boolean; fromPart: string; toPart: string; reasonPart: string } => {
  const splitReason = (raw: string): { main: string; reason: string } => {
    const parts = raw
      .trim()
      .split(/\s+(?:due\s+to|because|reason|s\/e|adr|เพราะ|เนื่องจาก|เหตุผล|ผลข้างเคียง)\s*[:\-]?\s*/i);
    return {
      main: (parts[0] || '').trim(),
      reason: parts.slice(1).join(' ').trim(),
    };
  };

  const cleanPrefixReason = (source: string, matchIndex?: number): string => {
    if (!matchIndex || matchIndex <= 0) return '';
    const cleaned = source
      .slice(0, matchIndex)
      .replace(/[\s,;\-–—/•*]+$/g, '')
      .replace(/\s+(?:and|then|และ|แล้ว|จึง|เลย|พร้อม|กับ)$/i, '')
      .trim();
    if (/^(?:plan|แผน(?:การรักษา)?|p)\s*[:\-]?$/i.test(cleaned)) {
      return '';
    }
    return cleaned;
  };

  const isNegatedBefore = (source: string, matchIndex?: number): boolean => {
    if (!matchIndex || matchIndex <= 0) return false;
    const before = source.slice(Math.max(0, matchIndex - 15), matchIndex).trim();
    return /(?:ไม่|ไม่ได้|ยังไม่|ไม่ต้อง|no|not|don'?t|didn'?t)$/i.test(before);
  };

  const combineReasons = (prefix: string, suffix: string): string =>
    [prefix, suffix].filter(Boolean).join(' ').trim();

  // e.g. "Switch TLD to Kocitaf due to Cr high" or "ย้ายไปรพ. Switch TLD to Kocitaf"
  const enFull = text.match(/(?:switch(?:ed)?|change(?:d)?|adjust(?:ed)?|shift(?:ed)?)\s+(?:from\s+)?(.+?)\s+(?:to|->|→)\s+(.+)/i);
  if (enFull && !isNegatedBefore(text, enFull.index)) {
    const left = enFull[1].replace(/\b(?:art|arv|regimen|ยา|สูตร)\b/gi, '').trim();
    const { main, reason } = splitReason(enFull[2]);
    const prefixReason = cleanPrefixReason(text, enFull.index);
    return {
      matched: true,
      fromPart: left,
      toPart: main,
      reasonPart: combineReasons(prefixReason, reason),
    };
  }

  // e.g. "เปลี่ยนสูตรจาก TLD เป็น Kocitaf" / "ย้ายไปโรงพยาบาลน่าน เปลี่ยนเป็น TLD" / "เปลี่ยน TLD -> Kocitaf"
  const thFull = text.match(/(เปลี่ยนสูตรยา|เปลี่ยนสูตร|เปลี่ยนยา|ปรับยา|ปรับสูตร|เปลี่ยน)\s*(?:จาก\s*(.+?))?\s*(?:เป็น|->|→)\s*(.+)/i);
  if (thFull && !isNegatedBefore(text, thFull.index)) {
    const keyword = thFull[1];
    const explicitMedKeyword = /ยา|สูตร/.test(keyword);
    const { main, reason } = splitReason(thFull[3]);
    const prefixReason = cleanPrefixReason(text, thFull.index);
    const isNonDrugThai = /^(?:สิทธิ์|สิทธิ|ที่อยู่|เบอร์|โทรศัพท์|นัด|วันนัด|โรงพยาบาล|รพ\.?|ชื่อ|นามสกุล|คำนำหน้า|แพทย์|หมอ|ห้อง|คลินิก|บัตร|แผนก|เวลา)/i.test(
      (thFull[2] || main).trim()
    );
    if (explicitMedKeyword || !isNonDrugThai) {
      const parsedTo = parseArvRegimenText(main);
      if (explicitMedKeyword || parsedTo.drugs.length > 0 || /[A-Za-z]{2,}/.test(main)) {
        return {
          matched: true,
          fromPart: (thFull[2] || '').trim(),
          toPart: main,
          reasonPart: combineReasons(prefixReason, reason),
        };
      }
    }
  }

  // e.g. "เปลี่ยนยา TDF/3TC/EFV" / "ย้ายไปโรงพยาบาลน่าน เปลี่ยน TLD" / "เปลี่ยนยา Kocitaf เพราะเวียนหัว"
  const thDirectRe = /(?:^|[\s,;(\-/•*])(เปลี่ยนสูตรยา|เปลี่ยนสูตร|เปลี่ยนยา|ปรับยา|ปรับสูตร|เปลี่ยน)\s*[:\-]?\s*(.+)/gi;
  let thDirectMatch: RegExpExecArray | null;
  while ((thDirectMatch = thDirectRe.exec(text)) !== null) {
    const leadingDelim = thDirectMatch[0].match(/^[\s,;(\-/•*]+/);
    const keywordStart = thDirectMatch.index + (leadingDelim ? leadingDelim[0].length : 0);
    if (isNegatedBefore(text, keywordStart)) {
      continue;
    }

    const keyword = thDirectMatch[1];
    const explicitMedKeyword = /ยา|สูตร/.test(keyword);
    const { main, reason } = splitReason(thDirectMatch[2]);
    const prefixReason = cleanPrefixReason(text, keywordStart);

    if (explicitMedKeyword) {
      return {
        matched: true,
        fromPart: '',
        toPart: main,
        reasonPart: combineReasons(prefixReason, reason),
      };
    }

    // For bare "เปลี่ยน <rest>", match when <rest> represents a drug/regimen (avoid matching เปลี่ยนสิทธิ/เปลี่ยนที่อยู่/เปลี่ยนนัด etc.)
    const isNonDrugThai = /^(?:สิทธิ์|สิทธิ|ที่อยู่|เบอร์|โทรศัพท์|นัด|วันนัด|โรงพยาบาล|รพ\.?|ชื่อ|นามสกุล|คำนำหน้า|แพทย์|หมอ|ห้อง|คลินิก|บัตร|แผนก|เวลา)/i.test(main);
    if (!isNonDrugThai && main) {
      const parsedTo = parseArvRegimenText(main);
      if (parsedTo.drugs.length > 0 || /[A-Za-z].*\/.*|[A-Za-z]{2,}/.test(main)) {
        return {
          matched: true,
          fromPart: '',
          toPart: main,
          reasonPart: combineReasons(prefixReason, reason),
        };
      }
    }
  }

  const enToOnly = text.match(/(?:switch(?:ed)?|change(?:d)?)\s+(?:art|arv|regimen)?\s*(?:to|->|→)?\s*(.+)/i);
  if (enToOnly && !isNegatedBefore(text, enToOnly.index) && !/นัด|appointment|hospital|โรงพยาบาล|รพ\.|สิทธิ์|สิทธิ/i.test(enToOnly[1])) {
    const { main, reason } = splitReason(enToOnly[1]);
    const prefixReason = cleanPrefixReason(text, enToOnly.index);
    return {
      matched: true,
      fromPart: '',
      toPart: main,
      reasonPart: combineReasons(prefixReason, reason),
    };
  }

  return { matched: false, fromPart: '', toPart: '', reasonPart: '' };
};

const parseInitialCd4 = (text: string): { cd4?: string; cd4Percent?: string } => {
  // Match e.g. "Initial CD4 = 324(18.86%)", "CD4 = 324 (18.86%)", "CD4 324(18.86)", "CD4: 324"
  const m = text.match(/(?:initial\s+)?cd4\s*(?:count)?\s*[:=]?\s*([\d,]+)(?:\s*\(\s*([\d.]+)\s*%?\s*\))?/i);
  const res: { cd4?: string; cd4Percent?: string } = {};
  if (m) {
    res.cd4 = m[1].replace(/,/g, '').trim();
    if (m[2]) {
      res.cd4Percent = m[2].trim();
    }
  }
  if (!res.cd4Percent) {
    const pctMatch = text.match(/(?:initial\s+)?cd4\s*%\s*[:=]?\s*([\d.]+)\s*%?/i);
    if (pctMatch) {
      res.cd4Percent = pctMatch[1].trim();
    }
  }
  return res;
};

const parseViralLoad = (text: string): string | undefined => {
  const m = text.match(/\b(?:hiv\s*)?(?:viral\s*load|vl)\b\s*[:=]?\s*(tnd|not\s*detected|undetected|<\s*[\d,.]+|>\s*[\d,.]+|[\d,.]+)(?:\s*(?:copy|copies)\s*\/\s*ml)?/i);
  if (!m) return undefined;
  return m[1].replace(/,/g, '').trim();
};

const detectTreatmentStartLocation = (dxText: string): 'โรงพยาบาลมหาสารคาม' | 'ที่อื่น' | undefined => {
  if (/(?:โรงพยาบาล|รพ\.?)\s*มหาสารคาม|\bmahasarakham\s+hospital\b|\bmskh\b/i.test(dxText)) {
    return 'โรงพยาบาลมหาสารคาม';
  }
  if (/(?:โรงพยาบาล|รพ\.?|รพสต\.?|คลินิก|hospital|clinic)\s*[^\n,;]+/i.test(dxText)) {
    return 'ที่อื่น';
  }
  return undefined;
};

const isProphylaxisLine = (text: string): { matched: boolean; details: Record<string, any> } => {
  const hasTpt = /\btpt\b|ป้องกันวัณโรค|ป้องกัน\s*tb/i.test(text);
  const tptRegimen = TPT_REGIMENS.find((r) => new RegExp(`\\b${r}\\b`, 'i').test(text));
  const hasPjpProph = /(?:pjp|pcp)\s*prophylaxis|ป้องกัน\s*(?:pjp|pcp)|bactrim\s*prophylaxis|cotrimoxazole\s*prophylaxis/i.test(text);

  if (!hasTpt && !tptRegimen && !hasPjpProph) {
    return { matched: false, details: {} };
  }

  const details: Record<string, any> = {};
  if (hasTpt || tptRegimen) {
    details.TPT = true;
    if (tptRegimen) details['สูตร TPT'] = tptRegimen;
  }
  if (hasPjpProph) {
    details['PJP Prophylaxis'] = true;
  }
  return { matched: true, details };
};

const isExplicitNewActionLine = (line: string): boolean => {
  const s = line.trim();
  if (/^rm\b/i.test(s)) return false; // Continuation note like "RM TLD"
  if (/^(?:initial\s+)?cd4\b/i.test(s)) return false; // Often continuation of Diagnosis
  if (/^ตรวจพบ|^สาเหตุ|^ที่\s*(?:โรงพยาบาล|รพ\.)/.test(s)) return false;
  if (isArtStartLine(s).matched) return true;
  if (isArtChangeLine(s).matched) return true;
  if (isMissedMedsLine(s) && !/ไม่ขาดยา|ไม่ได้ขาดยา/.test(s)) return true;
  return false;
};

const splitInlineArtStartLine = (line: string): string[] => {
  // Match inline Start / Restart / เริ่มยา that occurs mid-sentence after non-date text
  const re = /(?:^|[\s,;(\-/])(re-?start(?:ed)?|start(?:ed)?|เริ่มใหม่|กลับมาเริ่มยา|เริ่มกินยา|เริ่มรับยา|เริ่มยา|เริ่ม\s*(?:art|arv))\b(?:\s+(?:art|arv|haart|ยาต้าน|ยา))?/gi;
  let match: RegExpExecArray | null;

  while ((match = re.exec(line)) !== null) {
    const keywordStart = match.index + (match[0].length - match[0].trimStart().length);
    // Adjust if leading delimiter char (comma/semicolon/slash/paren/dash) was consumed
    const leadingDelim = match[0].match(/^[\s,;(\-/]+/);
    const actualStart = match.index + (leadingDelim ? leadingDelim[0].length : 0);
    if (actualStart <= 0 && keywordStart <= 0) continue;

    const beforeRaw = line.slice(0, actualStart);
    const beforeClean = beforeRaw
      .replace(/[\s,;\-–—/]+$/, '')
      .replace(/\s+(?:and|then|และ|แล้ว|จึง|เลย|พร้อม|กับ)$/i, '')
      .trim();
    const afterClean = line.slice(actualStart).trim();

    if (!beforeClean || !afterClean) continue;
    // Do NOT split when `before` is purely a date like "4/6/2568 Start TLD"
    if (!stripAnyDateFromLine(beforeClean)) continue;
    // Do NOT split TPT / prophylaxis / anti-TB starts
    if (!isArtStartLine(afterClean).matched) continue;
    // Avoid splitting inside a diagnosis line's "สาเหตุที่..." only? No, splitting "Dx 4/6/2568 Start ARV TLD" IS desired!

    return [beforeClean, afterClean];
  }

  return [line];
};

export const parseHivHistoryText = (
  rawText: string,
  existingLastRegimen?: string
): ParsedHivTextResult => {
  const normalized = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u00A0\u200B\uFEFF]/g, ' ');

  const rawLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^[-=_*]{4,}$/.test(l));

  if (rawLines.length === 0) {
    return { events: [], ignoredLines: [] };
  }

  // Split any inline "Start ARV / Start ยา / Start <drug>" clauses onto their own line
  const lines: string[] = [];
  for (const rl of rawLines) {
    const parts = splitInlineArtStartLine(rl);
    lines.push(...parts);
  }

  // Group raw lines into event blocks (keep diagnosis continuation lines with the most recent DIAGNOSIS block)
  const blocks: string[][] = [];
  let lastDiagnosisBlockIdx = -1;
  for (const line of lines) {
    const isDiagContinuation =
      lastDiagnosisBlockIdx >= 0 &&
      blocks.length - 1 > lastDiagnosisBlockIdx &&
      /^(?:initial\s+)?cd4\b/i.test(line.trim());

    if (isDiagContinuation) {
      blocks[lastDiagnosisBlockIdx].push(line);
      continue;
    }

    const currentBlock = blocks[blocks.length - 1];
    const isUndatedArtChangeContinuation =
      Boolean(currentBlock) &&
      !startsWithDate(line) &&
      !isDiagnosisLine(currentBlock[0]) &&
      !currentBlock.some((l) => isArtStartLine(stripAnyDateFromLine(l)).matched) &&
      !currentBlock.some((l) => isArtChangeLine(stripAnyDateFromLine(l)).matched) &&
      !currentBlock.some((l) => isMissedMedsLine(stripAnyDateFromLine(l))) &&
      !currentBlock.some((l) => isProphylaxisLine(stripAnyDateFromLine(l)).matched) &&
      isArtChangeLine(line).matched;

    const startsNew =
      blocks.length === 0 ||
      startsWithDate(line) ||
      isDiagnosisLine(line) ||
      (isExplicitNewActionLine(line) && !isUndatedArtChangeContinuation);

    if (startsNew) {
      blocks.push([line]);
      if (isDiagnosisLine(line)) {
        lastDiagnosisBlockIdx = blocks.length - 1;
      } else if (startsWithDate(line)) {
        lastDiagnosisBlockIdx = -1;
      }
    } else {
      blocks[blocks.length - 1].push(line);
    }
  }

  const events: ParsedHivEvent[] = [];
  const ignoredLines: string[] = [];
  let runningRegimen = existingLastRegimen && existingLastRegimen !== '-' && existingLastRegimen !== 'N/A'
    ? existingLastRegimen
    : '';
  let lastSeenDate = '';

  const makeTempId = (idx: number) => `imp-hiv-${idx}-${Math.random().toString(36).slice(2, 7)}`;

  blocks.forEach((blockLines, blockIdx) => {
    const fullText = blockLines.join('\n');
    const firstLine = blockLines[0];
    const explicitBlockDate =
      extractAnyDateIso(firstLine) ||
      blockLines.map(extractAnyDateIso).find((d): d is string => Boolean(d)) ||
      '';
    if (explicitBlockDate) {
      lastSeenDate = explicitBlockDate;
    }
    const blockDate = explicitBlockDate;

    // 1. DIAGNOSIS Block
    if (isDiagnosisLine(firstLine)) {
      const cd4Parsed = parseInitialCd4(fullText);
      const reasonLines: string[] = [];

      // Keep location/reason text from line 1 after Dx date, plus non-CD4 continuation lines
      const firstLineAfterDate = stripAnyDateFromLine(firstLine)
        .replace(/^(?:case\s+hiv(?:\s+infection)?|hiv\s+infection|diagnosed?\s+(?:with\s+)?hiv|ได้รับการวินิจฉัย|วินิจฉัย\s*hiv|ทราบผล\s*hiv)\s*/i, '')
        .replace(/^(?:dx|dx\.|diagnosis)?\s*[:\-]?\s*/i, '')
        .trim();

      if (firstLineAfterDate) {
        reasonLines.push(firstLineAfterDate);
      }

      for (let i = 1; i < blockLines.length; i++) {
        const sub = blockLines[i];
        // Skip pure Initial CD4 line from reason field
        if (/^(?:initial\s+)?cd4\b/i.test(sub)) {
          continue;
        }
        reasonLines.push(sub);
      }

      const reasonText = reasonLines.join('\n').trim();
      const location = detectTreatmentStartLocation(reasonText || firstLine);
      const warnings: string[] = [];
      if (!blockDate) {
        warnings.push('ไม่พบวันที่วินิจฉัย กรุณาระบุวันที่เอง');
      }

      const details: Record<string, any> = {};
      if (cd4Parsed.cd4) details['Initial CD4 count'] = cd4Parsed.cd4;
      if (cd4Parsed.cd4Percent) details['Initial CD4 %'] = cd4Parsed.cd4Percent;
      if (reasonText) details['สาเหตุที่ตรวจพบ'] = reasonText;
      if (location) details['สถานที่เริ่มการรักษาครั้งแรก'] = location;

      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.DIAGNOSIS,
        date: blockDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.DIAGNOSIS],
        details,
        sourceText: fullText,
        warnings,
        unknownDrugs: [],
      });

      // If Diagnosis block also clearly mentions an opportunistic infection (e.g. "Dx HIV with PJP"), emit OI event too
      const oisInDx = detectOpportunisticInfections(fullText);
      if (oisInDx.length > 0) {
        events.push({
          tempId: makeTempId(events.length),
          selected: true,
          type: MedicalEventType.OPPORTUNISTIC_INFECTION,
          date: blockDate,
          title: EVENT_TYPE_LABEL_MAP[MedicalEventType.OPPORTUNISTIC_INFECTION],
          details: { infections: oisInDx },
          sourceText: fullText,
          warnings: blockDate ? [] : ['ไม่พบวันที่ติดเชื้อ กรุณาระบุวันที่เอง'],
          unknownDrugs: [],
        });
      }
      return;
    }

    // Text content after removing leading date
    const bodyFirstLine = stripAnyDateFromLine(firstLine);
    const bodyLines = [bodyFirstLine, ...blockLines.slice(1)].filter((l) => l.length > 0);
    const bodyText = bodyLines.join('\n').trim();
    const warnings: string[] = [];
    if (!blockDate) {
      warnings.push('ไม่พบวันที่ กรุณาระบุวันที่เอง');
    }

    // 2. ART_CHANGE (check before ART_START so "switch/change" doesn't fall into start)
    // Scan each line inside the block so visit-note lines (e.g. มาตามนัด, Last CD4, Last HIV VL)
    // are cleanly placed into เหตุผล while the Plan / เปลี่ยน line supplies the regimen.
    let artChangeLineIdx = -1;
    let artChange: { matched: boolean; fromPart: string; toPart: string; reasonPart: string } = {
      matched: false,
      fromPart: '',
      toPart: '',
      reasonPart: '',
    };
    for (let i = 0; i < bodyLines.length; i++) {
      const candidate = isArtChangeLine(bodyLines[i]);
      if (candidate.matched) {
        artChangeLineIdx = i;
        artChange = candidate;
        break;
      }
    }
    if (artChange.matched) {
      const changeDate = blockDate || lastSeenDate || '';
      const changeWarnings: string[] = [];
      if (!changeDate) {
        changeWarnings.push('ไม่พบวันที่ กรุณาระบุวันที่เอง');
      }

      const fromParsed = artChange.fromPart ? parseArvRegimenText(artChange.fromPart) : null;
      const toParsed = parseArvRegimenText(artChange.toPart);
      const fromRegimen = fromParsed?.regimen || runningRegimen || artChange.fromPart;
      const toRegimen = toParsed.regimen;

      const unknownDrugs = [
        ...(toParsed.unknownDrugs || []),
        ...(fromParsed?.unknownDrugs || []),
      ];
      if (toParsed.unknownDrugs.length > 0) {
        changeWarnings.push(`ไม่พบชื่อยา "${toParsed.unknownDrugs.join(', ')}" ในระบบ กรุณาตรวจสอบและเลือกสูตรยาด้วยตนเอง`);
      } else if (!toRegimen) {
        changeWarnings.push(`ไม่พบสูตรยาที่ตรงกับข้อมูลในระบบ จากข้อความ "${artChange.toPart || bodyText}"`);
      }

      if (toRegimen) runningRegimen = toRegimen;

      const otherLines = bodyLines.filter((_, idx) => idx !== artChangeLineIdx);
      const combinedReason = [...otherLines, artChange.reasonPart]
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n');

      const details: Record<string, any> = {};
      if (fromRegimen) details['จาก'] = fromRegimen;
      if (toRegimen) details['เป็น'] = toRegimen;
      if (combinedReason) details['เหตุผล'] = combinedReason;

      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.ART_CHANGE,
        date: changeDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.ART_CHANGE],
        details,
        sourceText: fullText,
        warnings: changeWarnings,
        unknownDrugs,
      });

      const ois = detectOpportunisticInfections(bodyText);
      if (ois.length > 0) {
        events.push({
          tempId: makeTempId(events.length),
          selected: true,
          type: MedicalEventType.OPPORTUNISTIC_INFECTION,
          date: changeDate,
          title: EVENT_TYPE_LABEL_MAP[MedicalEventType.OPPORTUNISTIC_INFECTION],
          details: { infections: ois },
          sourceText: fullText,
          warnings: changeDate ? [] : ['ไม่พบวันที่ติดเชื้อ กรุณาระบุวันที่เอง'],
          unknownDrugs: [],
        });
      }
      return;
    }

    // 3. ART_START (includes Start & Restart; inherits previous date if omitted)
    const artStart = isArtStartLine(bodyText);
    if (artStart.matched) {
      const startDate = blockDate || lastSeenDate || '';
      const startWarnings: string[] = [];
      if (!startDate) {
        startWarnings.push('ไม่พบวันที่ กรุณาระบุวันที่เอง');
      }

      const drugParsed = parseArvRegimenText(artStart.drugPart || bodyText);
      const unknownDrugs = drugParsed.unknownDrugs;
      if (unknownDrugs.length > 0) {
        startWarnings.push(`ไม่พบชื่อยา "${unknownDrugs.join(', ')}" ในระบบ กรุณาตรวจสอบและเลือกสูตรยาด้วยตนเอง`);
      } else if (!drugParsed.regimen) {
        startWarnings.push(`ไม่พบสูตรยาที่ตรงกับข้อมูลในระบบ จากข้อความ "${artStart.drugPart || bodyText}"`);
      }

      if (drugParsed.regimen) runningRegimen = drugParsed.regimen;

      const details: Record<string, any> = {};
      if (drugParsed.regimen) details['สูตรยา'] = drugParsed.regimen;
      if (artStart.isRestart) {
        details['เหตุผล'] = 'Restart ยา';
      }

      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.ART_START,
        date: startDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.ART_START],
        details,
        sourceText: fullText,
        warnings: startWarnings,
        unknownDrugs,
        isRestart: artStart.isRestart,
      });

      const ois = detectOpportunisticInfections(bodyText);
      if (ois.length > 0) {
        events.push({
          tempId: makeTempId(events.length),
          selected: true,
          type: MedicalEventType.OPPORTUNISTIC_INFECTION,
          date: startDate,
          title: EVENT_TYPE_LABEL_MAP[MedicalEventType.OPPORTUNISTIC_INFECTION],
          details: { infections: ois },
          sourceText: fullText,
          warnings: startDate ? [] : ['ไม่พบวันที่ติดเชื้อ กรุณาระบุวันที่เอง'],
          unknownDrugs: [],
        });
      }
      return;
    }

    // 4. MISSED_MEDS / Loss F/U (note: "ไม่ขาดยา" is already excluded!)
    if (isMissedMedsLine(bodyText)) {
      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.MISSED_MEDS,
        date: blockDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.MISSED_MEDS],
        details: { เหตุผล: bodyText },
        sourceText: fullText,
        warnings,
        unknownDrugs: [],
      });

      const ois = detectOpportunisticInfections(bodyText);
      if (ois.length > 0) {
        events.push({
          tempId: makeTempId(events.length),
          selected: true,
          type: MedicalEventType.OPPORTUNISTIC_INFECTION,
          date: blockDate,
          title: EVENT_TYPE_LABEL_MAP[MedicalEventType.OPPORTUNISTIC_INFECTION],
          details: { infections: ois },
          sourceText: fullText,
          warnings: blockDate ? [] : ['ไม่พบวันที่ติดเชื้อ กรุณาระบุวันที่เอง'],
          unknownDrugs: [],
        });
      }
      return;
    }

    // 5. PROPHYLAXIS (TPT / PJP Prophylaxis)
    const proph = isProphylaxisLine(bodyText);
    if (proph.matched) {
      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.PROPHYLAXIS,
        date: blockDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.PROPHYLAXIS],
        details: proph.details,
        sourceText: fullText,
        warnings,
        unknownDrugs: [],
      });
      return;
    }

    // 6. OPPORTUNISTIC_INFECTION
    const matchedOis = detectOpportunisticInfections(bodyText);
    if (matchedOis.length > 0) {
      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.OPPORTUNISTIC_INFECTION,
        date: blockDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.OPPORTUNISTIC_INFECTION],
        details: { infections: matchedOis },
        sourceText: fullText,
        warnings,
        unknownDrugs: [],
      });
      return;
    }

    // 7. LAB_RESULT (CD4 / Viral load)
    const cd4Res = parseInitialCd4(bodyText);
    const vlRes = parseViralLoad(bodyText);
    if (cd4Res.cd4 || cd4Res.cd4Percent || vlRes) {
      const details: Record<string, any> = {};
      if (cd4Res.cd4) details.CD4 = cd4Res.cd4;
      if (cd4Res.cd4Percent) details['CD4 %'] = cd4Res.cd4Percent;
      if (vlRes) details['Viral load'] = vlRes;
      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.LAB_RESULT,
        date: blockDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.LAB_RESULT],
        details,
        sourceText: fullText,
        warnings,
        unknownDrugs: [],
      });
      return;
    }

    // 8. OTHER (transfers, appointments, RM continuation notes, etc.)
    if (bodyText) {
      events.push({
        tempId: makeTempId(events.length),
        selected: true,
        type: MedicalEventType.OTHER,
        date: blockDate,
        title: EVENT_TYPE_LABEL_MAP[MedicalEventType.OTHER],
        details: { รายละเอียด: bodyText },
        sourceText: fullText,
        warnings,
        unknownDrugs: [],
      });
    } else if (blockIdx >= 0) {
      ignoredLines.push(fullText);
    }
  });

  return { events, ignoredLines };
};
