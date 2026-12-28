import React from 'react';
import { Patient, PatientStatus, HcvTest, HcvInfo, MedicalEvent, MedicalEventType } from '../types';

export const THAI_MONTHS = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
];

// Helper to format date as YYYY-MM-DD using local time to prevent timezone shifts
export const toLocalISOString = (date?: Date | string): string => {
    if (!date) return '';
    
    // Fix: Prevent timezone shift for existing YYYY-MM-DD strings
    // If it is already a date string, keep it as is to avoid UTC conversion
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return date;
    }

    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return '';
    
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const calculateAge = (dob?: string) => {
  if (!dob) return '-';
  const birthDate = new Date(dob);
  if (isNaN(birthDate.getTime())) return '-';
  
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
};

export const calculateAgeBreakdown = (dobString?: string) => {
    if (!dobString) return { years: '', months: '', days: '' };
    const dob = new Date(dobString);
    const today = new Date();
    // Reset hours to ensure date calculations are based on calendar days
    dob.setHours(0,0,0,0);
    today.setHours(0,0,0,0);
    
    if (isNaN(dob.getTime())) return { years: '', months: '', days: '' };

    let years = today.getFullYear() - dob.getFullYear();
    let months = today.getMonth() - dob.getMonth();
    let days = today.getDate() - dob.getDate();

    if (days < 0) {
        months--;
        // Days in the previous month of today
        const prevMonth = new Date(today.getFullYear(), today.getMonth(), 0); 
        days += prevMonth.getDate();
    }
    if (months < 0) {
        years--;
        months += 12;
    }
    return {
        years: years.toString(),
        months: months.toString(),
        days: days.toString()
    };
};

export const calculateDobFromAge = (yStr: string, mStr: string, dStr: string) => {
    const y = parseInt(yStr) || 0;
    const m = parseInt(mStr) || 0;
    const d = parseInt(dStr) || 0;
    
    if (!yStr && !mStr && !dStr) return '';

    const today = new Date();
    today.setHours(0,0,0,0);
    
    const targetDate = new Date(today.getFullYear() - y, today.getMonth() - m, today.getDate() - d);
    
    const year = targetDate.getFullYear();
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const day = String(targetDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const calculatePatientStatus = (patient: Partial<Patient>): PatientStatus | null => {
    // 1. Death
    if (patient.deathDate) return PatientStatus.EXPIRED;
    
    // 2. Refer Out
    if (patient.referOutDate) return PatientStatus.TRANSFERRED;
    
    // 3. Appointment Logic
    if (patient.nextAppointmentDate) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const apptDate = new Date(patient.nextAppointmentDate);
        apptDate.setHours(0, 0, 0, 0);
        
        if (apptDate < today) {
            return PatientStatus.LTFU;
        }

        // If explicitly marked as Restart in DB, keep it as Restart while they are Active (have valid appt)
        if (patient.status === PatientStatus.RESTART) {
            return PatientStatus.RESTART;
        }

        return PatientStatus.ACTIVE;
    }
    
    // 4. Default (No conditions met)
    return null;
};

export const formatThaiDateBE = (isoDate: string) => {
    if (!isoDate) return '-';
    
    // Handle YYYY-MM-DD strictly to prevent timezone shift issues
    if (typeof isoDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        const [y, m, d] = isoDate.split('-').map(Number);
        const thaiYear = y + 543;
        return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${thaiYear}`;
    }

    const date = new Date(isoDate);
    if (isNaN(date.getTime())) return '-';
    
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear() + 543;
    
    return `${day}/${month}/${year}`;
};

export const formatThaiDateShort = (isoDate: string) => {
    return formatThaiDateBE(isoDate);
};

export const formatThaiCitizenId = (cid?: string | null): string => {
    if (!cid) return '';
    const digits = cid.replace(/\D/g, '').slice(0, 13);
    if (!digits) return '';
    const parts: string[] = [digits.slice(0, 1)];
    if (digits.length > 1) parts.push(digits.slice(1, 5));
    if (digits.length > 5) parts.push(digits.slice(5, 10));
    if (digits.length > 10) parts.push(digits.slice(10, 12));
    if (digits.length > 12) parts.push(digits.slice(12, 13));
    return parts.join('-');
};

export const formatThaiPhoneNumber = (phone?: string | null): string => {
    if (!phone) return '';
    if (/[a-zA-Zก-ฮ]/.test(phone)) return phone;
    const digits = phone.replace(/\D/g, '').slice(0, 10);
    if (!digits) return '';
    const parts: string[] = [digits.slice(0, 3)];
    if (digits.length > 3) parts.push(digits.slice(3, 6));
    if (digits.length > 6) parts.push(digits.slice(6, 10));
    return parts.join('-');
};

// Modern UI Classes
export const inputClass = "mt-1 block w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all sm:text-sm";
export const labelClass = "block text-sm font-semibold text-slate-700 mb-1";
export const textareaClass = `${inputClass} min-h-[100px] resize-y`;

export const DisplayField: React.FC<{ label: string; value?: string | React.ReactNode | null }> = ({ label, value }) => {
    return React.createElement(
        'div',
        { className: "bg-slate-50 p-3 rounded-xl border border-slate-100" },
        React.createElement('p', { className: "text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1" }, label),
        React.createElement('div', { className: "text-base font-medium text-slate-900" }, value || '-')
    );
};

// --- Analytics / Status Determination Helpers ---

export const determineHbvStatus = (patient: Patient): { text: string; color: string } => {
    // 1. Manual Override
    if (patient.hbvInfo?.manualSummary) {
        const summary = patient.hbvInfo.manualSummary;
        let color = 'bg-slate-100 text-slate-800';
        if (summary === 'ไม่เป็น HBV') color = 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-500/20';
        else if (summary === 'เป็น HBV') color = 'bg-red-100 text-red-800 ring-1 ring-red-500/20';
        else if (summary === 'รอตรวจเพิ่มเติม') color = 'bg-amber-100 text-amber-800 ring-1 ring-amber-500/20';
        return { text: summary, color };
    }

    // 2. Automatic Logic based on latest HBsAg
    const hbvData = patient.hbvInfo || { hbsAgTests: [] };
    const latestHbsAgTest = [...(hbvData.hbsAgTests || [])].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    if (!latestHbsAgTest) return { text: 'ไม่มีข้อมูล', color: 'bg-slate-100 text-slate-600' };
    
    switch (latestHbsAgTest.result) {
        case 'Negative': return { text: 'ไม่เป็น HBV', color: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-500/20' };
        case 'Positive': return { text: 'เป็น HBV', color: 'bg-red-100 text-red-800 ring-1 ring-red-500/20' };
        case 'Inconclusive': return { text: 'รอตรวจเพิ่มเติม', color: 'bg-amber-100 text-amber-800 ring-1 ring-amber-500/20' };
        default: return { text: 'ไม่มีข้อมูล', color: 'bg-slate-100 text-slate-600' };
    }
};

export const determineHcvDiagnosticStatus = (tests: HcvTest[]): 'POSITIVE' | 'INCONCLUSIVE' | 'NEGATIVE' | 'UNKNOWN' => {
    if (!tests || tests.length === 0) return 'UNKNOWN';
    const sortedTests = [...tests].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const latest = sortedTests[0];
    
    if (latest.result === 'Positive') return 'POSITIVE';
    if (latest.result === 'Inconclusive') return 'INCONCLUSIVE';
    return 'NEGATIVE';
};

export const determineHcvStatus = (patient: Patient): { text: string; color: string } => {
    const hcvInfo = patient.hcvInfo || { hcvTests: [] };
    const hcvDiagnosticStatus = determineHcvDiagnosticStatus(hcvInfo.hcvTests || []);
    
    const latestPreVl = [...(hcvInfo.preTreatmentVls || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
    const latestPostVl = [...(hcvInfo.postTreatmentVls || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
    const latestTreatment = [...(hcvInfo.treatments || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    const parseVl = (vlString?: string): number | null => {
        if (!vlString) return null;
        const lowerVl = vlString.toLowerCase();
        if (lowerVl.includes('not detected') || lowerVl.includes('undetected')) {
            return 0;
        }
        
        const cleanedString = vlString.replace(/,/g, '');
        const isLessThan = cleanedString.includes('<');
        
        const numericMatch = cleanedString.match(/(\d+(\.\d+)?)/);
        if (numericMatch) {
            const value = parseFloat(numericMatch[0]);
            if (isLessThan) {
                return value - 1; // Treat <15 as 14
            }
            return value;
        }
        return null;
    };
    
    const preVlValue = latestPreVl ? parseVl(latestPreVl.result) : null;
    const postVlValue = latestPostVl ? parseVl(latestPostVl.result) : null;

    // Rule 1: Patient is Negative
    if (hcvDiagnosticStatus === 'NEGATIVE') {
        return { text: 'ไม่เป็น HCV', color: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-500/20' };
    }

    if (hcvDiagnosticStatus === 'POSITIVE' || hcvDiagnosticStatus === 'INCONCLUSIVE') {
        // Rule 5: Has post-treatment data
        if (preVlValue !== null && preVlValue > 15 && latestTreatment && postVlValue !== null) {
            if (postVlValue < 15) {
                return { text: 'เคยเป็น HCV รักษาหายแล้ว', color: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-500/20' };
            } else {
                return { text: 'เป็น HCV รักษาแล้วไม่หาย', color: 'bg-red-100 text-red-800 ring-1 ring-red-500/20' };
            }
        }

        // Rule 4: Currently in treatment
        if (preVlValue !== null && preVlValue > 15 && latestTreatment) {
            return { text: 'กำลังรักษา HCV', color: 'bg-amber-100 text-amber-800 ring-1 ring-amber-500/20' };
        }

        // Rule 3: Has pre-treatment data only (Spontaneous clearance check)
        if (preVlValue !== null) {
            if (preVlValue < 15) {
                return { text: 'เคยเป็น HCV หายเอง', color: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-500/20' };
            } else {
                return { text: 'เป็น HCV', color: 'bg-red-100 text-red-800 ring-1 ring-red-500/20' };
            }
        }

        // Rule 2: Positive/Inconclusive but no further VL data
        return { text: 'รอการตรวจเพิ่มเติม', color: 'bg-amber-100 text-amber-800 ring-1 ring-amber-500/20' };
    }

    // Default/Unknown case
    return { text: 'ไม่มีข้อมูล', color: 'bg-slate-100 text-slate-600' };
};

export const KEY_POPULATION_GENERAL = '7. General population';
export const KEY_POPULATION_YOUTH = '11. Youth (12-24 ปี)';
export const KEY_POPULATION_UNKNOWN = '99. Unknown';
export const KEY_POPULATION_PARTNER_HIV_POS = '12. Partner of HIV positive';
export const PARTNER_HIV_POSITIVE_LABEL = 'บวก (Positive)';

export const KEY_POPULATION_OPTIONS: { code: string; value: string; label: string }[] = [
    { code: '1', value: '1. MSM', label: '1. MSM' },
    { code: '2', value: '2. Transgender', label: '2. Transgender' },
    { code: '3', value: '3. Male Sex worker', label: '3. Male Sex worker' },
    { code: '4', value: '4. Transgender Sex worker', label: '4. Transgender Sex worker' },
    { code: '5', value: '5. Female Sex worker', label: '5. Female Sex worker' },
    { code: '6', value: '6. People Who Inject Drugs', label: '6. People Who Inject Drugs' },
    { code: '7', value: '7. General population', label: '7. General population' },
    { code: '8', value: '8. Regular Partner of Key population', label: '8. Regular Partner of Key population' },
    { code: '9', value: '9. Migrant (ผู้อพยพ)', label: '9. Migrant (ผู้อพยพ)' },
    { code: '10', value: '10. Prisoner', label: '10. Prisoner' },
    { code: '11', value: '11. Youth (12-24 ปี)', label: '11. Youth (12-24 ปี)' },
    { code: '12', value: '12. Partner of HIV positive', label: '12. Partner of HIV positive' },
    { code: '99', value: '99. Unknown', label: '99. Unknown' },
];

const KEY_POPULATION_ORDER = new Map(KEY_POPULATION_OPTIONS.map((opt, idx) => [opt.value, idx]));

const parseLocalCalendarDate = (dateStr?: string): Date | null => {
    if (!dateStr) return null;
    const isoMatch = typeof dateStr === 'string' ? dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
    const d = isoMatch
        ? new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]))
        : new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    d.setHours(0, 0, 0, 0);
    return d;
};

export const getHivDiagnosisDate = (medicalHistory?: MedicalEvent[]): string | undefined => {
    if (!Array.isArray(medicalHistory) || medicalHistory.length === 0) return undefined;
    const events = medicalHistory
        .filter((e) => e.type === MedicalEventType.DIAGNOSIS && e.date)
        .sort((a, b) => {
            const da = parseLocalCalendarDate(a.date)?.getTime() ?? Number.MAX_SAFE_INTEGER;
            const db = parseLocalCalendarDate(b.date)?.getTime() ?? Number.MAX_SAFE_INTEGER;
            return da - db;
        });
    return events[0]?.date;
};

export const getAgeYearsAtDate = (dob?: string, referenceDate?: string): number | null => {
    const birthDate = parseLocalCalendarDate(dob);
    const refDate = parseLocalCalendarDate(referenceDate);
    if (!birthDate || !refDate) return null;

    let age = refDate.getFullYear() - birthDate.getFullYear();
    const m = refDate.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && refDate.getDate() < birthDate.getDate())) {
        age--;
    }
    return age;
};

export const isYouthKeyPopulationAtDiagnosis = (
    dob?: string,
    medicalHistory?: MedicalEvent[]
): boolean => {
    const diagDate = getHivDiagnosisDate(medicalHistory);
    const age = getAgeYearsAtDate(dob, diagDate);
    return age !== null && age >= 12 && age <= 24;
};

export const getKeyPopulationOptionsBySex = (sex?: string) => {
    if (sex === 'ชาย') {
        return KEY_POPULATION_OPTIONS.filter((opt) => opt.value !== '5. Female Sex worker');
    }
    if (sex === 'หญิง') {
        return KEY_POPULATION_OPTIONS.filter(
            (opt) => opt.value !== '1. MSM' && opt.value !== '3. Male Sex worker'
        );
    }
    return KEY_POPULATION_OPTIONS;
};

export const sanitizeKeyPopulationForSex = (values?: string[], sex?: string): string[] => {
    if (!Array.isArray(values) || values.length === 0) return [];
    const allowed = new Set(getKeyPopulationOptionsBySex(sex).map((o) => o.value));
    const unique = Array.from(new Set(values.filter((v) => allowed.has(v))));
    return unique.sort(
        (a, b) => (KEY_POPULATION_ORDER.get(a) ?? 999) - (KEY_POPULATION_ORDER.get(b) ?? 999)
    );
};

export const normalizeKeyPopulation = (
    values?: string[],
    sex?: string,
    dob?: string,
    medicalHistory?: MedicalEvent[]
): string[] => {
    const allowed = new Set(getKeyPopulationOptionsBySex(sex).map((o) => o.value));
    const isYouth = isYouthKeyPopulationAtDiagnosis(dob, medicalHistory);

    let list = Array.isArray(values)
        ? Array.from(new Set(values.filter((v) => allowed.has(v) && v !== KEY_POPULATION_YOUTH)))
        : [];

    if (isYouth) {
        list.push(KEY_POPULATION_YOUTH);
    }

    const hasSpecificKeyPop = list.some(
        (v) => v !== KEY_POPULATION_GENERAL && v !== KEY_POPULATION_UNKNOWN
    );

    if (hasSpecificKeyPop) {
        list = list.filter(
            (v) => v !== KEY_POPULATION_GENERAL && v !== KEY_POPULATION_UNKNOWN
        );
    } else if (list.includes(KEY_POPULATION_GENERAL) && list.includes(KEY_POPULATION_UNKNOWN)) {
        list = list.filter((v) => v !== KEY_POPULATION_UNKNOWN);
    }

    return list.sort(
        (a, b) => (KEY_POPULATION_ORDER.get(a) ?? 999) - (KEY_POPULATION_ORDER.get(b) ?? 999)
    );
};

export const toggleKeyPopulationSelection = (
    current: string[] | undefined,
    value: string,
    checked: boolean,
    sex?: string,
    dob?: string,
    medicalHistory?: MedicalEvent[]
): string[] => {
    const clean = normalizeKeyPopulation(current, sex, dob, medicalHistory);
    if (value === KEY_POPULATION_YOUTH) {
        return clean;
    }
    if (!checked) {
        return normalizeKeyPopulation(
            clean.filter((v) => v !== value),
            sex,
            dob,
            medicalHistory
        );
    }
    if (value === KEY_POPULATION_UNKNOWN) {
        if (clean.length > 0) {
            return clean;
        }
        return [KEY_POPULATION_UNKNOWN];
    }
    if (value === KEY_POPULATION_GENERAL) {
        if (clean.length > 0) {
            return clean;
        }
        return [KEY_POPULATION_GENERAL];
    }
    if (clean.includes(KEY_POPULATION_GENERAL) || clean.includes(KEY_POPULATION_UNKNOWN)) {
        return clean;
    }
    return normalizeKeyPopulation([...clean, value], sex, dob, medicalHistory);
};

export const isKeyPopulationOptionDisabled = (
    selectedList: string[],
    optValue: string
): boolean => {
    if (optValue === KEY_POPULATION_YOUTH) {
        return true;
    }
    if (selectedList.includes(optValue)) {
        return false;
    }
    const hasGeneral = selectedList.includes(KEY_POPULATION_GENERAL);
    const hasUnknown = selectedList.includes(KEY_POPULATION_UNKNOWN);

    if (optValue === KEY_POPULATION_GENERAL || optValue === KEY_POPULATION_UNKNOWN) {
        return selectedList.length > 0;
    }

    return hasGeneral || hasUnknown;
};

// --- Annual HIV Viral Load Check Helpers ---

export type AnnualHivVlStatusKind = 'not_hiv' | 'tested' | 'first_year' | 'overdue' | 'overdue_over_year';

export interface AnnualHivVlStatus {
    status: AnnualHivVlStatusKind;
    hasHiv: boolean;
    hasTested: boolean;
    isFirstYearDiagnosis: boolean;
    isGoldCard: boolean;
    periodStart: string;
    periodEnd: string;
    prevPeriodStart: string;
    prevPeriodEnd: string;
    periodLabel: string;
    diagnosisDate?: string;
    latestDate?: string;
    label: string;
    tooltip: string;
}

export const getThailandTodayISO = (now: Date = new Date()): string => {
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Bangkok',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).formatToParts(now);
        const y = parts.find(p => p.type === 'year')?.value;
        const m = parts.find(p => p.type === 'month')?.value;
        const d = parts.find(p => p.type === 'day')?.value;
        if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
        // Fallback to browser local date if Intl timezone formatting fails
    }
    return toLocalISOString(now);
};

export const isGoldCardScheme = (healthcareScheme?: string | null): boolean => {
    if (!healthcareScheme) return false;
    const normalized = healthcareScheme.trim().toLowerCase();
    if (!normalized) return false;
    return (
        normalized.includes('บัตรทอง') ||
        normalized.includes('หลักประกันสุขภาพแห่งชาติ') ||
        normalized.includes('สปสช') ||
        /\b(?:uc|ucs|nhso)\b/.test(normalized)
    );
};

export const getAnnualHivVlPeriod = (
    healthcareScheme?: string | null,
    now: Date = new Date()
): {
    isGoldCard: boolean;
    periodStart: string;
    periodEnd: string;
    prevPeriodStart: string;
    prevPeriodEnd: string;
    periodLabel: string;
} => {
    const todayIso = getThailandTodayISO(now);
    const [year, month] = todayIso.split('-').map(Number);
    const goldCard = isGoldCardScheme(healthcareScheme);

    if (goldCard) {
        // Thai fiscal year: 1 Oct - 30 Sep
        const startYear = month >= 10 ? year : year - 1;
        const endYear = startYear + 1;
        return {
            isGoldCard: true,
            periodStart: `${startYear}-10-01`,
            periodEnd: `${endYear}-09-30`,
            prevPeriodStart: `${startYear - 1}-10-01`,
            prevPeriodEnd: `${endYear - 1}-09-30`,
            periodLabel: `ปีงบประมาณ ${endYear + 543}`,
        };
    }

    // Other schemes: calendar year 1 Jan - 31 Dec
    return {
        isGoldCard: false,
        periodStart: `${year}-01-01`,
        periodEnd: `${year}-12-31`,
        prevPeriodStart: `${year - 1}-01-01`,
        prevPeriodEnd: `${year - 1}-12-31`,
        periodLabel: `ปี ${year + 543}`,
    };
};

export const getAnnualHivVlStatus = (
    patient: Pick<Patient, 'healthcareScheme' | 'medicalHistory'>,
    now: Date = new Date()
): AnnualHivVlStatus => {
    const todayIso = getThailandTodayISO(now);
    const {
        isGoldCard,
        periodStart,
        periodEnd,
        prevPeriodStart,
        prevPeriodEnd,
        periodLabel,
    } = getAnnualHivVlPeriod(patient.healthcareScheme, now);

    const history = patient.medicalHistory || [];
    const hasHiv = history.some(
        evt =>
            evt.type === MedicalEventType.DIAGNOSIS ||
            evt.type === MedicalEventType.ART_START ||
            evt.type === MedicalEventType.ART_CHANGE
    );

    const diagnosisDateRaw = getHivDiagnosisDate(history);
    const diagnosisDate = diagnosisDateRaw ? toLocalISOString(diagnosisDateRaw) || undefined : undefined;

    if (!hasHiv) {
        return {
            status: 'not_hiv',
            hasHiv: false,
            hasTested: false,
            isFirstYearDiagnosis: false,
            isGoldCard,
            periodStart,
            periodEnd,
            prevPeriodStart,
            prevPeriodEnd,
            periodLabel,
            label: '- ไม่มีข้อมูล',
            tooltip: 'ไม่มีข้อมูล (ยังไม่มีประวัติการวินิจฉัย HIV)',
        };
    }

    const [ty, tm, td] = todayIso.split('-').map(Number);
    const maxDayPrevYear = new Date(ty - 1, tm, 0).getDate();
    const oneYearAgoIso = `${ty - 1}-${String(tm).padStart(2, '0')}-${String(Math.min(td, maxDayPrevYear)).padStart(2, '0')}`;
    const isFirstYearDiagnosis = Boolean(
        diagnosisDate && (diagnosisDate >= periodStart || diagnosisDate > oneYearAgoIso)
    );

    const allVlDates = history
        .filter(evt => {
            if (evt.type !== MedicalEventType.LAB_RESULT) return false;
            const vl = evt.details?.['Viral load'];
            if (vl === undefined || vl === null || String(vl).trim() === '') return false;
            return Boolean(toLocalISOString(evt.date));
        })
        .map(evt => toLocalISOString(evt.date))
        .sort((a, b) => b.localeCompare(a));

    const currentPeriodDates = allVlDates.filter(d => d >= periodStart && d <= periodEnd);
    const prevPeriodDates = allVlDates.filter(d => d >= prevPeriodStart && d <= prevPeriodEnd);

    const latestDate = allVlDates[0];
    const hasTested = currentPeriodDates.length > 0;
    const hasTestedPrevPeriod = prevPeriodDates.length > 0;

    let status: AnnualHivVlStatusKind;
    if (hasTested) {
        status = 'tested';
    } else if (isFirstYearDiagnosis) {
        status = 'first_year';
    } else if (hasTestedPrevPeriod) {
        status = 'overdue';
    } else {
        status = 'overdue_over_year';
    }

    const rangeText = `${formatThaiDateBE(periodStart)} - ${formatThaiDateBE(periodEnd)}`;
    let label: string;
    let tooltip: string;

    if (status === 'tested') {
        label = 'พบตรวจ Lab ประจำปีแล้ว';
        tooltip = `พบตรวจ Lab ประจำปีแล้ว (${periodLabel}: ${rangeText}, ล่าสุด ${formatThaiDateBE(currentPeriodDates[0])})`;
    } else if (status === 'first_year') {
        label = 'วินิจฉัยปีแรก ไม่พบ Lab ประจำปี';
        tooltip = `วินิจฉัยปีแรก ไม่พบ Lab ประจำปี (${periodLabel}: ${rangeText}, วินิจฉัยเมื่อ ${formatThaiDateBE(diagnosisDate!)})`;
    } else if (status === 'overdue') {
        label = 'ยังไม่พบการตรวจ Lab ประจำปี';
        tooltip = `ยังไม่พบการตรวจ Lab ประจำปี (${periodLabel}: ${rangeText}, ตรวจครั้งล่าสุด ${formatThaiDateBE(prevPeriodDates[0])})`;
    } else {
        label = 'ไม่พบการตรวจ Lab ประจำปี มากกว่า 1 ปี';
        tooltip = latestDate
            ? `ไม่พบการตรวจ Lab ประจำปี มากกว่า 1 ปี (${periodLabel}: ${rangeText}, ตรวจครั้งล่าสุด ${formatThaiDateBE(latestDate)})`
            : `ไม่พบการตรวจ Lab ประจำปี มากกว่า 1 ปี (${periodLabel}: ${rangeText}, ยังไม่เคยมีผล HIV VL)`;
    }

    return {
        status,
        hasHiv: true,
        hasTested,
        isFirstYearDiagnosis,
        isGoldCard,
        periodStart,
        periodEnd,
        prevPeriodStart,
        prevPeriodEnd,
        periodLabel,
        diagnosisDate,
        latestDate,
        label,
        tooltip,
    };
};