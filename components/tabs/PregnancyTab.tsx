
import React, { useState, useEffect, useMemo } from 'react';
import { Patient, PregnancyCalculationMethod, PregnancyRecord } from '../../types';
import { PlusIcon, TrashIcon, EditIcon } from '../icons';
import {
    formatThaiDateBE,
    getThailandTodayISO,
    inputClass,
    labelClass,
    textareaClass,
    toLocalISOString,
} from '../utils';
import { DateInput } from '../DateInput';
import { SwapLabel } from '../SwapLabel';

const GRAVIDITY_PRIMARY = ['G1', 'G2', 'G3', 'G4'];
const GRAVIDITY_MORE = ['G5', 'G6', 'G7', 'G8', 'G9', 'G10'];

const GravidityRadioSelector: React.FC<{
    name: string;
    value: string;
    onChange: (val: string) => void;
    allowEmpty?: boolean;
}> = ({ name, value, onChange, allowEmpty = false }) => {
    const isInMore = GRAVIDITY_MORE.includes(value);
    const [showMore, setShowMore] = useState(isInMore);

    useEffect(() => {
        if (GRAVIDITY_MORE.includes(value)) {
            setShowMore(true);
        }
    }, [value]);

    const renderOption = (opt: string) => {
        const active = value === opt;
        return (
            <label
                key={opt}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-semibold cursor-pointer transition-colors select-none ${
                    active
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-700 ring-1 ring-emerald-500/20'
                        : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300'
                }`}
            >
                <input
                    type="radio"
                    name={name}
                    value={opt}
                    checked={active}
                    onChange={() => onChange(opt)}
                    className="h-3.5 w-3.5 text-emerald-600 focus:ring-emerald-500 border-gray-300 cursor-pointer"
                />
                {opt}
            </label>
        );
    };

    return (
        <div className="space-y-2 mt-1">
            <div className="flex flex-wrap items-center gap-2">
                {GRAVIDITY_PRIMARY.map(renderOption)}
                <button
                    type="button"
                    onClick={() => setShowMore(prev => !prev)}
                    className={`inline-flex items-center justify-center px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        showMore || isInMore
                            ? 'bg-slate-100 border-slate-300 text-slate-700'
                            : 'bg-white border-dashed border-gray-300 text-gray-600 hover:bg-gray-50'
                    }`}
                >
                    <SwapLabel
                        text={showMore ? 'ซ่อน G5–G10 ▲' : 'G5–G10 ▼'}
                        reserveLabels={['ซ่อน G5–G10 ▲', 'G5–G10 ▼']}
                    />
                </button>
                {allowEmpty && value && (
                    <button
                        type="button"
                        onClick={() => onChange('')}
                        className="text-xs text-gray-400 hover:text-gray-600 underline px-1"
                    >
                        ล้างค่า
                    </button>
                )}
            </div>
            {showMore && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                    {GRAVIDITY_MORE.map(renderOption)}
                </div>
            )}
        </div>
    );
};

const CALC_METHOD_OPTIONS: Array<{
    value: PregnancyCalculationMethod;
    label: string;
    shortLabel: string;
    description: string;
}> = [
    {
        value: 'LMP',
        label: '1. ตาม LMP',
        shortLabel: 'LMP',
        description: 'ลงวันที่ประจำเดือนครั้งสุดท้าย (LMP)',
    },
    {
        value: 'EDC',
        label: '2. ตาม EDC',
        shortLabel: 'EDC',
        description: 'ลงวันกำหนดคลอด (EDC)',
    },
    {
        value: 'ULTRASOUND',
        label: '3. ตาม Ultrasound',
        shortLabel: 'Ultrasound',
        description: 'ลงวันที่ตรวจ และอายุครรภ์วันที่ตรวจ',
    },
    {
        value: 'ANC_RECORD',
        label: '4. ตามข้อมูลมาตรวจ ในสมุดฝากครรภ์/เวชระเบียน',
        shortLabel: 'สมุดฝากครรภ์/เวชระเบียน',
        description: 'ลงวันที่ตรวจ และอายุครรภ์วันที่ตรวจ',
    },
];

const getMethodShortLabel = (method?: PregnancyCalculationMethod): string => {
    if (!method) return 'ข้อมูลเดิม';
    return CALC_METHOD_OPTIONS.find(m => m.value === method)?.shortLabel || method;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FULL_TERM_DAYS = 40 * 7; // 280 days
const HIV_VL_TARGET_DAYS = 32 * 7; // 224 days

const isoToUtcMs = (isoDate?: string): number | null => {
    if (!isoDate) return null;
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : toLocalISOString(isoDate);
    if (!normalized || !/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
    const [y, m, d] = normalized.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
};

const utcMsToIso = (utcMs: number): string => {
    const d = new Date(utcMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const parseGaDays = (ga?: string): number | null => {
    if (!ga) return null;
    const match = ga.trim().match(/^(\d+)\+(\d+)$/);
    if (!match) return null;
    const weeks = Number(match[1]);
    const days = Number(match[2]);
    if (days < 0 || days > 6) return null;
    return weeks * 7 + days;
};

export const formatGaWeeksDays = (totalDays: number): string => {
    const safeDays = Math.max(0, totalDays);
    const weeks = Math.floor(safeDays / 7);
    const days = safeDays % 7;
    return `${weeks}+${days} weeks`;
};

const formatRawGaLabel = (ga?: string): string => {
    const days = parseGaDays(ga);
    if (days === null) return ga ? `${ga} weeks` : '-';
    return formatGaWeeksDays(days);
};

interface ComputedPregnancyMetrics {
    impliedLmpIso: string;
    edcIso: string;
    vlTestIso: string;
    gaDaysAtTarget: number;
    gaWeeksAtTarget: number;
    gaText: string;
    isFutureLmp: boolean;
    isOverdue42Weeks: boolean;
}

const computeImpliedLmpMsFromInput = (
    method: PregnancyCalculationMethod,
    referenceDate: string,
    gaWeeks: string,
    gaDays: string
): number | null => {
    const refMs = isoToUtcMs(referenceDate);
    if (refMs === null) return null;

    if (method === 'LMP') {
        return refMs;
    }
    if (method === 'EDC') {
        return refMs - FULL_TERM_DAYS * MS_PER_DAY;
    }

    if (gaWeeks === '' || gaDays === '') return null;
    const weeks = parseInt(gaWeeks, 10);
    const days = parseInt(gaDays, 10);
    if (isNaN(weeks) || isNaN(days) || weeks < 0 || days < 0 || days > 6) return null;
    return refMs - (weeks * 7 + days) * MS_PER_DAY;
};

const computeImpliedLmpMsFromRecord = (record: PregnancyRecord): number | null => {
    const method = record.calculationMethod;
    const refDate = record.referenceDate || record.gaDate;
    const refMs = isoToUtcMs(refDate);
    if (refMs === null) return null;

    if (method === 'LMP') {
        return refMs;
    }
    if (method === 'EDC') {
        return refMs - FULL_TERM_DAYS * MS_PER_DAY;
    }

    const gaStr = record.referenceGa || record.ga;
    const gaDays = parseGaDays(gaStr);
    if (gaDays === null) return null;
    return refMs - gaDays * MS_PER_DAY;
};

const computeMetricsFromLmpMs = (
    lmpMs: number,
    targetDateIso: string = getThailandTodayISO()
): ComputedPregnancyMetrics | null => {
    const targetMs = isoToUtcMs(targetDateIso);
    if (targetMs === null) return null;

    const gaDaysAtTarget = Math.round((targetMs - lmpMs) / MS_PER_DAY);
    const isFutureLmp = gaDaysAtTarget < 0;
    const safeGaDays = Math.max(0, gaDaysAtTarget);
    const gaWeeksAtTarget = Math.floor(safeGaDays / 7);

    return {
        impliedLmpIso: utcMsToIso(lmpMs),
        edcIso: utcMsToIso(lmpMs + FULL_TERM_DAYS * MS_PER_DAY),
        vlTestIso: utcMsToIso(lmpMs + HIV_VL_TARGET_DAYS * MS_PER_DAY),
        gaDaysAtTarget,
        gaWeeksAtTarget,
        gaText: formatGaWeeksDays(safeGaDays),
        isFutureLmp,
        isOverdue42Weeks: gaWeeksAtTarget > 42,
    };
};

const buildRecordPayload = (
    baseId: string,
    gravidity: string,
    method: PregnancyCalculationMethod,
    referenceDate: string,
    gaWeeks: string,
    gaDays: string,
    existingEnd?: { endDate?: string; endReason?: string }
): { record: PregnancyRecord | null; error?: string } => {
    if (!referenceDate) {
        if (method === 'LMP') return { record: null, error: 'กรุณาระบุวันที่ LMP' };
        if (method === 'EDC') return { record: null, error: 'กรุณาระบุวันที่ EDC' };
        return { record: null, error: 'กรุณาระบุวันที่ตรวจ' };
    }

    const lmpMs = computeImpliedLmpMsFromInput(method, referenceDate, gaWeeks, gaDays);
    if (lmpMs === null) {
        if (method === 'ULTRASOUND' || method === 'ANC_RECORD') {
            if (gaWeeks === '' || gaDays === '') {
                return { record: null, error: 'กรุณาระบุอายุครรภ์วันที่ตรวจให้ครบถ้วน (สัปดาห์และวัน)' };
            }
            const d = parseInt(gaDays, 10);
            if (isNaN(d) || d < 0 || d > 6) {
                return { record: null, error: 'จำนวนวันต้องอยู่ระหว่าง 0-6' };
            }
            return { record: null, error: 'กรุณากรอกอายุครรภ์เป็นตัวเลขที่ถูกต้อง' };
        }
        return { record: null, error: 'วันที่ไม่ถูกต้อง' };
    }

    const todayIso = getThailandTodayISO();
    const todayMetrics = computeMetricsFromLmpMs(lmpMs, todayIso);
    if (!todayMetrics) {
        return { record: null, error: 'ไม่สามารถคำนวณอายุครรภ์ได้' };
    }

    let ga: string;
    let gaDate: string;
    let referenceGa: string | undefined;

    if (method === 'LMP') {
        gaDate = referenceDate;
        ga = '0+0';
        referenceGa = '0+0';
    } else if (method === 'EDC') {
        gaDate = todayIso;
        ga = `${Math.floor(Math.max(0, todayMetrics.gaDaysAtTarget) / 7)}+${Math.max(0, todayMetrics.gaDaysAtTarget) % 7}`;
        referenceGa = '40+0';
    } else {
        const w = parseInt(gaWeeks, 10);
        const d = parseInt(gaDays, 10);
        const rawGa = `${w}+${d}`;
        gaDate = referenceDate;
        ga = rawGa;
        referenceGa = rawGa;
    }

    return {
        record: {
            id: baseId,
            ga,
            gaDate,
            gravidity: gravidity || undefined,
            calculationMethod: method,
            referenceDate,
            referenceGa,
            endDate: existingEnd?.endDate || undefined,
            endReason: existingEnd?.endReason || undefined,
        },
    };
};

const GaLivePreview: React.FC<{
    method: PregnancyCalculationMethod;
    referenceDate: string;
    gaWeeks: string;
    gaDays: string;
}> = ({ method, referenceDate, gaWeeks, gaDays }) => {
    const metrics = useMemo(() => {
        const lmpMs = computeImpliedLmpMsFromInput(method, referenceDate, gaWeeks, gaDays);
        if (lmpMs === null) return null;
        return computeMetricsFromLmpMs(lmpMs);
    }, [method, referenceDate, gaWeeks, gaDays]);

    if (!metrics) return null;

    return (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
                <span className="text-emerald-800 font-medium">อายุครรภ์ปัจจุบัน (คำนวณวันนี้)</span>
                <span className="font-bold text-emerald-700 text-base">
                    {metrics.isFutureLmp ? 'วันที่ยังไม่ถึง' : metrics.gaText}
                </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-600 pt-1 border-t border-emerald-200/70">
                <span>
                    EDC (40+0 weeks): <strong className="text-slate-800">{formatThaiDateBE(metrics.edcIso)}</strong>
                </span>
                <span>
                    HIV VL (32+0 weeks): <strong className="text-blue-700">{formatThaiDateBE(metrics.vlTestIso)}</strong>
                </span>
            </div>
        </div>
    );
};

const EditPregnancyModal: React.FC<{
    isOpen: boolean;
    record: PregnancyRecord | null;
    onClose: () => void;
    onSave: (record: PregnancyRecord) => void;
}> = ({ isOpen, record, onClose, onSave }) => {
    const [gravidity, setGravidity] = useState('');
    const [method, setMethod] = useState<PregnancyCalculationMethod>('ANC_RECORD');
    const [referenceDate, setReferenceDate] = useState('');
    const [gaWeeks, setGaWeeks] = useState('');
    const [gaDays, setGaDays] = useState('');
    const [endDate, setEndDate] = useState('');
    const [endReason, setEndReason] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        if (record) {
            const resolvedMethod: PregnancyCalculationMethod = record.calculationMethod || 'ANC_RECORD';
            setGravidity(record.gravidity || '');
            setMethod(resolvedMethod);
            setReferenceDate(record.referenceDate || record.gaDate || '');
            const sourceGa = record.referenceGa || record.ga || '';
            const [w, d] = sourceGa.split('+');
            setGaWeeks(w || '');
            setGaDays(d || '');
            setEndDate(record.endDate || '');
            setEndReason(record.endReason || '');
            setErrorMsg('');
        }
    }, [record]);

    if (!isOpen || !record) return null;

    const needsGaInput = method === 'ULTRASOUND' || method === 'ANC_RECORD';

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const { record: nextRecord, error } = buildRecordPayload(
            record.id,
            gravidity,
            method,
            referenceDate,
            gaWeeks,
            gaDays,
            { endDate: endDate || undefined, endReason: endReason || undefined }
        );
        if (!nextRecord) {
            setErrorMsg(error || 'ข้อมูลไม่ถูกต้อง');
            return;
        }
        setErrorMsg('');
        onSave(nextRecord);
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-[100] flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b flex justify-between items-center sticky top-0 bg-white z-10">
                    <h3 className="font-semibold text-gray-800">แก้ไขข้อมูลการตั้งครรภ์</h3>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
                </div>
                <form onSubmit={handleSubmit} className="p-4 space-y-4">
                    <div>
                        <label className={labelClass}>Gravidity</label>
                        <GravidityRadioSelector
                            name="editGravidity"
                            value={gravidity}
                            onChange={setGravidity}
                            allowEmpty
                        />
                    </div>

                    <div>
                        <label className={labelClass}>วิธีการคำนวณอายุครรภ์</label>
                        <select
                            value={method}
                            onChange={e => {
                                setMethod(e.target.value as PregnancyCalculationMethod);
                                setErrorMsg('');
                            }}
                            className={inputClass}
                        >
                            {CALC_METHOD_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className={labelClass}>
                            {method === 'LMP' ? 'วันที่ LMP' : method === 'EDC' ? 'วันที่ EDC' : 'วันที่ตรวจ'}
                        </label>
                        <DateInput value={referenceDate} onChange={e => { setReferenceDate(e.target.value); setErrorMsg(''); }} />
                    </div>

                    {needsGaInput && (
                        <div>
                            <label className={labelClass}>
                                อายุครรภ์วันที่ตรวจ <span className="text-gray-400 font-normal text-xs">(สัปดาห์ + วัน)</span>
                            </label>
                            <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                    <input
                                        type="number"
                                        min="0"
                                        placeholder="สัปดาห์"
                                        value={gaWeeks}
                                        onChange={e => { setGaWeeks(e.target.value); setErrorMsg(''); }}
                                        className={inputClass}
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs pt-1 pointer-events-none">wk</span>
                                </div>
                                <span className="text-gray-500 font-bold mt-1">+</span>
                                <div className="relative w-24">
                                    <input
                                        type="number"
                                        min="0"
                                        max="6"
                                        placeholder="วัน"
                                        value={gaDays}
                                        onChange={e => { setGaDays(e.target.value); setErrorMsg(''); }}
                                        className={inputClass}
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs pt-1 pointer-events-none">d</span>
                                </div>
                            </div>
                        </div>
                    )}

                    <GaLivePreview
                        method={method}
                        referenceDate={referenceDate}
                        gaWeeks={gaWeeks}
                        gaDays={gaDays}
                    />

                    {errorMsg && (
                        <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                            {errorMsg}
                        </p>
                    )}

                    <div className="pt-2 border-t mt-2">
                        <h4 className="text-sm font-semibold mb-2">ข้อมูลการสิ้นสุด (ถ้ามี)</h4>
                        <div className="space-y-2">
                            <div>
                                <label className={labelClass}>วันที่สิ้นสุด</label>
                                <DateInput value={endDate} onChange={e => setEndDate(e.target.value)} />
                            </div>
                            <div>
                                <label className={labelClass}>เหตุผล</label>
                                <textarea value={endReason} onChange={e => setEndReason(e.target.value)} className={textareaClass} rows={2}></textarea>
                            </div>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">ยกเลิก</button>
                        <button type="submit" className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700">บันทึก</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

interface PregnancyTabProps {
    patient: Patient;
    onUpdatePatient: (patient: Patient) => void;
}

export const PregnancyTab: React.FC<PregnancyTabProps> = ({ patient, onUpdatePatient }) => {
    const [gravidity, setGravidity] = useState('G1');
    const [method, setMethod] = useState<PregnancyCalculationMethod>('LMP');
    const [referenceDate, setReferenceDate] = useState(getThailandTodayISO());
    const [gaWeeks, setGaWeeks] = useState('');
    const [gaDays, setGaDays] = useState('');
    const [formError, setFormError] = useState('');

    const [isEnding, setIsEnding] = useState<PregnancyRecord | null>(null);
    const [endDateInput, setEndDateInput] = useState(getThailandTodayISO());
    const [endReason, setEndReason] = useState('');
    const [endError, setEndError] = useState('');
    const [editingRecord, setEditingRecord] = useState<PregnancyRecord | null>(null);

    const sortKeyForRecord = (record: PregnancyRecord): number => {
        const lmpMs = computeImpliedLmpMsFromRecord(record);
        if (lmpMs !== null) return lmpMs;
        return isoToUtcMs(record.gaDate) ?? 0;
    };

    const sortedHistory = [...(patient.pregnancies || [])].sort(
        (a, b) => sortKeyForRecord(b) - sortKeyForRecord(a)
    );

    const activePregnancy = sortedHistory.find(p => !p.endDate);

    const needsGaInput = method === 'ULTRASOUND' || method === 'ANC_RECORD';

    const handleAddPregnancy = (e: React.FormEvent) => {
        e.preventDefault();
        const { record: newPregnancy, error } = buildRecordPayload(
            `preg-${Date.now()}`,
            gravidity,
            method,
            referenceDate,
            gaWeeks,
            gaDays
        );
        if (!newPregnancy) {
            setFormError(error || 'ข้อมูลไม่ถูกต้อง');
            return;
        }

        const updatedPregnancies = [...(patient.pregnancies || []), newPregnancy];
        onUpdatePatient({ ...patient, pregnancies: updatedPregnancies });

        setFormError('');
        setGaWeeks('');
        setGaDays('');
        setReferenceDate(getThailandTodayISO());
    };

    const handleUpdatePregnancy = (updatedRecord: PregnancyRecord) => {
        const updatedPregnancies = (patient.pregnancies || []).map(p =>
            p.id === updatedRecord.id ? updatedRecord : p
        );
        onUpdatePatient({ ...patient, pregnancies: updatedPregnancies });
        setEditingRecord(null);
    };

    const handleDelete = (idToDelete: string) => {
        if (window.confirm('คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลการตั้งครรภ์นี้? การกระทำนี้ไม่สามารถย้อนกลับได้')) {
            const updatedPregnancies = (patient.pregnancies || []).filter(p => p.id !== idToDelete);
            onUpdatePatient({ ...patient, pregnancies: updatedPregnancies });
        }
    };

    const handleEndPregnancy = () => {
        if (!isEnding || !endReason.trim()) {
            setEndError('กรุณาระบุเหตุผลที่สิ้นสุดการตั้งครรภ์');
            return;
        }
        const updatedPregnancies = (patient.pregnancies || []).map(p =>
            p.id === isEnding.id
                ? { ...p, endDate: endDateInput || getThailandTodayISO(), endReason: endReason.trim() }
                : p
        );
        onUpdatePatient({ ...patient, pregnancies: updatedPregnancies });
        setIsEnding(null);
        setEndReason('');
        setEndError('');
    };

    const renderSourceDescription = (record: PregnancyRecord): string => {
        const refDate = record.referenceDate || record.gaDate;
        const methodVal = record.calculationMethod;
        if (methodVal === 'LMP') {
            return `LMP: ${formatThaiDateBE(refDate)}`;
        }
        if (methodVal === 'EDC') {
            return `EDC: ${formatThaiDateBE(refDate)}`;
        }
        if (methodVal === 'ULTRASOUND') {
            return `Ultrasound วันที่: ${formatThaiDateBE(refDate)} (GA: ${formatRawGaLabel(record.referenceGa || record.ga)})`;
        }
        if (methodVal === 'ANC_RECORD') {
            return `สมุดฝากครรภ์/เวชระเบียน วันที่: ${formatThaiDateBE(refDate)} (GA: ${formatRawGaLabel(record.referenceGa || record.ga)})`;
        }
        return `บันทึกเมื่อ: ${formatThaiDateBE(record.gaDate)} (GA: ${formatRawGaLabel(record.ga)})`;
    };

    const PregnancySummaryCard: React.FC<{ record: PregnancyRecord }> = ({ record }) => {
        const lmpMs = computeImpliedLmpMsFromRecord(record);
        const currentMetrics = !record.endDate && lmpMs !== null ? computeMetricsFromLmpMs(lmpMs) : null;
        const endMetrics = record.endDate && lmpMs !== null ? computeMetricsFromLmpMs(lmpMs, record.endDate) : null;

        return (
            <div className="bg-white p-4 rounded-lg border border-gray-200 group relative">
                <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                    <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditingRecord(record); }}
                        className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors"
                        title="แก้ไข"
                    >
                        <EditIcon className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDelete(record.id); }}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors relative z-20"
                        title="ลบข้อมูล"
                    >
                        <TrashIcon className="h-4 w-4 pointer-events-none" />
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pr-16 mb-1.5">
                    {record.gravidity && (
                        <span className="inline-flex items-center px-2 py-0.5 text-xs font-bold rounded-md bg-purple-100 text-purple-700 border border-purple-200">
                            {record.gravidity}
                        </span>
                    )}
                    <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                        {getMethodShortLabel(record.calculationMethod)}
                    </span>
                </div>

                <p className="text-sm font-medium text-gray-600 pr-16">
                    {renderSourceDescription(record)}
                </p>

                {record.endDate ? (
                    <div className="mt-2 bg-gray-50 p-3 rounded-md space-y-0.5">
                        <p className="font-bold text-gray-700">สิ้นสุดการตั้งครรภ์แล้ว</p>
                        <p className="text-sm text-gray-600">
                            วันที่: {formatThaiDateBE(record.endDate)}
                            {endMetrics && !endMetrics.isFutureLmp ? ` (GA ${endMetrics.gaText})` : ''}
                        </p>
                        <p className="text-sm text-gray-600">เหตุผล: {record.endReason}</p>
                    </div>
                ) : currentMetrics?.isOverdue42Weeks ? (
                    <div className="mt-2 bg-amber-50 p-3 rounded-md space-y-0.5">
                        <p className="font-bold text-amber-800">ครบกำหนดคลอดแล้ว ({currentMetrics.gaText})</p>
                        <p className="text-xs text-amber-700">EDC: {formatThaiDateBE(currentMetrics.edcIso)}</p>
                    </div>
                ) : currentMetrics ? (
                    <div className="mt-2 space-y-2">
                        <div className="bg-emerald-50 p-3 rounded-md">
                            <p className="text-sm font-medium text-emerald-700">อายุครรภ์ปัจจุบัน</p>
                            <p className="text-2xl font-bold text-emerald-600">
                                {currentMetrics.isFutureLmp ? 'วันที่ยังไม่ถึง' : currentMetrics.gaText}
                            </p>
                            <p className="text-xs text-emerald-700/80 mt-0.5">
                                EDC (40+0 weeks): {formatThaiDateBE(currentMetrics.edcIso)}
                            </p>
                        </div>
                        <div className="bg-blue-50 p-3 rounded-md">
                            <p className="text-sm font-medium text-blue-700">นัดเจาะ HIV VL (GA 32+0 weeks)</p>
                            <p className="text-lg font-bold text-blue-600">{formatThaiDateBE(currentMetrics.vlTestIso)}</p>
                        </div>
                    </div>
                ) : null}
            </div>
        );
    };

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
            {/* Left Column: Form & Actions */}
            <div className="bg-white p-6 rounded-lg shadow-sm border space-y-6">
                <h3 className="text-xl font-semibold text-gray-800">บันทึกข้อมูลการตั้งครรภ์</h3>
                <form onSubmit={handleAddPregnancy} className="space-y-4 p-4 border rounded-lg bg-gray-50">
                    <div>
                        <label className={labelClass}>Gravidity</label>
                        <GravidityRadioSelector
                            name="addGravidity"
                            value={gravidity}
                            onChange={setGravidity}
                        />
                    </div>

                    <div>
                        <label className={labelClass}>วิธีการคำนวณอายุครรภ์</label>
                        <div className="space-y-2 mt-1">
                            {CALC_METHOD_OPTIONS.map(opt => {
                                const active = method === opt.value;
                                return (
                                    <label
                                        key={opt.value}
                                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                            active
                                                ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                                : 'bg-white border-gray-200 hover:bg-gray-50 text-gray-700'
                                        }`}
                                    >
                                        <input
                                            type="radio"
                                            name="calcMethod"
                                            value={opt.value}
                                            checked={active}
                                            onChange={() => {
                                                setMethod(opt.value);
                                                setFormError('');
                                            }}
                                            className="mt-1 h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-gray-300"
                                        />
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold">{opt.label}</div>
                                            <div className="text-xs text-gray-500">{opt.description}</div>
                                        </div>
                                    </label>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <label htmlFor="referenceDate" className={labelClass}>
                            {method === 'LMP'
                                ? 'วันที่ LMP'
                                : method === 'EDC'
                                    ? 'วันที่ EDC'
                                    : 'วันที่ตรวจ'}
                        </label>
                        <DateInput
                            id="referenceDate"
                            value={referenceDate}
                            onChange={(e) => {
                                setReferenceDate(e.target.value);
                                setFormError('');
                            }}
                        />
                    </div>

                    {needsGaInput && (
                        <div>
                            <label className={labelClass}>
                                อายุครรภ์วันที่ตรวจ <span className="text-gray-400 font-normal text-xs">(สัปดาห์ + วัน)</span>
                            </label>
                            <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                    <input
                                        type="number"
                                        min="0"
                                        placeholder="สัปดาห์"
                                        value={gaWeeks}
                                        onChange={(e) => {
                                            setGaWeeks(e.target.value);
                                            setFormError('');
                                        }}
                                        className={inputClass}
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs pointer-events-none pt-1">wk</span>
                                </div>
                                <span className="text-gray-500 font-bold mt-1">+</span>
                                <div className="relative w-24">
                                    <input
                                        type="number"
                                        min="0"
                                        max="6"
                                        placeholder="วัน"
                                        value={gaDays}
                                        onChange={(e) => {
                                            setGaDays(e.target.value);
                                            setFormError('');
                                        }}
                                        className={inputClass}
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs pointer-events-none pt-1">d</span>
                                </div>
                            </div>
                        </div>
                    )}

                    <GaLivePreview
                        method={method}
                        referenceDate={referenceDate}
                        gaWeeks={gaWeeks}
                        gaDays={gaDays}
                    />

                    {formError && (
                        <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                            {formError}
                        </p>
                    )}

                    <button type="submit" className="w-full flex items-center justify-center gap-x-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700">
                        <PlusIcon className="h-4 w-4" /> เพิ่มบันทึกการตั้งครรภ์
                    </button>
                </form>

                {activePregnancy && !isEnding && (
                    <div className="pt-4 border-t">
                        <button
                            type="button"
                            onClick={() => {
                                setIsEnding(activePregnancy);
                                setEndDateInput(getThailandTodayISO());
                                setEndError('');
                            }}
                            className="w-full text-left px-4 py-2 text-sm font-medium text-red-700 bg-red-100 border border-red-200 rounded-lg hover:bg-red-200"
                        >
                            สิ้นสุดการตั้งครรภ์ (สำหรับรอบล่าสุด{activePregnancy.gravidity ? ` ${activePregnancy.gravidity}` : ''})
                        </button>
                    </div>
                )}

                {isEnding && (
                    <div className="pt-4 border-t space-y-3">
                        <h4 className="font-semibold text-gray-800">ระบุเหตุผลที่สิ้นสุดการตั้งครรภ์</h4>
                        <p className="text-sm text-gray-500">
                            {isEnding.gravidity ? `${isEnding.gravidity} • ` : ''}
                            {renderSourceDescription(isEnding)}
                        </p>
                        <div>
                            <label className={labelClass}>วันที่สิ้นสุด</label>
                            <DateInput value={endDateInput} onChange={(e) => setEndDateInput(e.target.value)} />
                        </div>
                        <textarea
                            value={endReason}
                            onChange={(e) => {
                                setEndReason(e.target.value);
                                setEndError('');
                            }}
                            className={textareaClass}
                            placeholder="เช่น คลอด, แท้ง, ..."
                        ></textarea>
                        {endError && (
                            <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                                {endError}
                            </p>
                        )}
                        <div className="flex justify-end gap-x-2">
                            <button type="button" onClick={() => setIsEnding(null)} className="px-4 py-1.5 text-sm font-medium text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200">
                                ยกเลิก
                            </button>
                            <button type="button" onClick={handleEndPregnancy} className="px-4 py-1.5 text-sm font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700">
                                บันทึก
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Right Column: History */}
            <div className="bg-white p-6 rounded-lg shadow-sm border">
                <h3 className="text-xl font-semibold text-gray-800 mb-6">ประวัติและสรุปผลการตั้งครรภ์</h3>
                {sortedHistory.length > 0 ? (
                    <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
                        {sortedHistory.map(rec => <PregnancySummaryCard key={rec.id} record={rec} />)}
                    </div>
                ) : (
                    <div className="text-center py-10 text-gray-500">
                        ไม่มีประวัติการตั้งครรภ์
                    </div>
                )}
            </div>

            <EditPregnancyModal
                isOpen={!!editingRecord}
                record={editingRecord}
                onClose={() => setEditingRecord(null)}
                onSave={handleUpdatePregnancy}
            />
        </div>
    );
};
