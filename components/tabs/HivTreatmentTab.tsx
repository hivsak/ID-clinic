
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { Patient, MedicalEvent, MedicalEventType } from '../../types';
import { 
    ArtChangeIcon, MissedMedsIcon, InfectionIcon, ArtStartIcon, DiagnosisIcon, 
    ProphylaxisIcon, LabResultIcon, OtherIcon, PlusIcon, EditIcon, TrashIcon, DownloadIcon, PrinterIcon, CopyIcon, CheckIcon
} from '../icons';
import {
    inputClass,
    labelClass,
    textareaClass,
    formatThaiDateBE,
    toLocalISOString,
    calculateAge,
    calculatePatientStatus,
    formatThaiCitizenId,
    formatThaiPhoneNumber,
} from '../utils';
import { DateInput } from '../DateInput';
import { SwapLabel } from '../SwapLabel';
import {
    ARV_DRUGS,
    ARV_SHORTCUTS,
    INFECTION_GROUPS as infections,
    TB_TYPES,
} from './hivTextParser';
import { HivTextImportPanel } from './HivTextImportPanel';

// --- ARV Constants & Helper Components ---

interface ArvRegimenSelectorProps {
    value: string;
    onChange: (newValue: string) => void;
    name: string;
}

const ArvRegimenSelector: React.FC<ArvRegimenSelectorProps> = ({ value, onChange, name }) => {
    // Parse current string "A + B" into array ["A", "B"]
    const selectedDrugs = value ? value.split(' + ').filter(d => d.trim() !== '') : [];

    const handleAddDrug = (drug: string) => {
        if (selectedDrugs.length >= 5) return;
        const newDrugs = [...selectedDrugs, drug];
        onChange(newDrugs.join(' + '));
    };

    const handleRemoveDrug = (index: number) => {
        const newDrugs = [...selectedDrugs];
        newDrugs.splice(index, 1);
        onChange(newDrugs.join(' + '));
    };

    const handleShortcut = (drugs: string[]) => {
        onChange(drugs.join(' + '));
    };

    // Filter out drugs already selected
    const availableDrugs = ARV_DRUGS.filter(d => !selectedDrugs.includes(d));

    return (
        <div className="space-y-3">
            {/* Shortcuts */}
            <div className="flex flex-wrap gap-2">
                {ARV_SHORTCUTS.map(sc => (
                    <button
                        key={sc.label}
                        type="button"
                        onClick={() => handleShortcut(sc.drugs)}
                        className="px-3 py-1 text-xs font-medium text-white bg-indigo-500 hover:bg-indigo-600 rounded-full transition-colors shadow-sm"
                    >
                        {sc.label}
                    </button>
                ))}
            </div>

            {/* Selected Drugs Tags (The "Slots") */}
            <div className="flex flex-wrap gap-2 min-h-[38px] p-2 bg-gray-50 border border-gray-300 rounded-md items-center">
                {selectedDrugs.length === 0 && <span className="text-gray-400 text-sm italic ml-1">ยังไม่ได้เลือกยา...</span>}
                {selectedDrugs.map((drug, idx) => (
                    <span key={`${drug}-${idx}`} className="inline-flex items-center px-2.5 py-0.5 rounded-md text-sm font-medium bg-emerald-100 text-emerald-800 border border-emerald-200">
                        {drug}
                        <button
                            type="button"
                            onClick={() => handleRemoveDrug(idx)}
                            className="flex-shrink-0 ml-1.5 h-4 w-4 rounded-full inline-flex items-center justify-center text-emerald-600 hover:bg-emerald-200 focus:outline-none"
                        >
                            <span className="sr-only">Remove</span>
                            &times;
                        </button>
                    </span>
                ))}
            </div>

            {/* Add Drug Dropdown */}
            {selectedDrugs.length < 5 && (
                <div className="relative">
                    <select
                        onChange={(e) => {
                            if (e.target.value) {
                                handleAddDrug(e.target.value);
                                e.target.value = ""; // Reset select
                            }
                        }}
                        className={inputClass}
                        defaultValue=""
                    >
                        <option value="" disabled>+ เพิ่มยาในสูตร ({selectedDrugs.length}/5)</option>
                        {availableDrugs.map(drug => (
                            <option key={drug} value={drug}>{drug}</option>
                        ))}
                    </select>
                </div>
            )}
            
            {/* Hidden input to ensure form data is passed correctly if needed by generic handlers, though we use onChange prop */}
            <input type="hidden" name={name} value={value} />
        </div>
    );
};

// --- End ARV Helpers ---

const hasLabValue = (val: unknown): boolean =>
    val !== undefined && val !== null && String(val).trim() !== '';

const getFirstEventDate = (history: MedicalEvent[], type: MedicalEventType): string => {
    const events = history
        .filter(e => e.type === type && e.date)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return events.length > 0 ? formatThaiDateBE(events[0].date) : '-';
};

interface LatestLabMetric {
    value: string;
    percent?: string;
    date: string;
}

const getLatestLabMetric = (patient: Patient, metric: 'cd4' | 'hivVl'): LatestLabMetric | null => {
    const candidates: Array<{ value: string; percent?: string; date: string; iso: string; priority: number }> = [];

    const pushCandidate = (rawDate: string | undefined, rawVal: unknown, rawPct: unknown, priority: number) => {
        if (!rawDate || !hasLabValue(rawVal)) return;
        const iso = toLocalISOString(rawDate) || rawDate;
        candidates.push({
            value: String(rawVal).trim(),
            percent: hasLabValue(rawPct) ? String(rawPct).trim() : undefined,
            date: rawDate,
            iso,
            priority,
        });
    };

    patient.medicalHistory?.forEach((e) => {
        if (e.type === MedicalEventType.LAB_RESULT) {
            if (metric === 'cd4') {
                pushCandidate(e.date, e.details?.CD4, e.details?.['CD4 %'], 2);
            } else {
                pushCandidate(e.date, e.details?.['Viral load'], undefined, 2);
            }
        } else if (e.type === MedicalEventType.DIAGNOSIS && metric === 'cd4') {
            pushCandidate(e.date, e.details?.['Initial CD4 count'], e.details?.['Initial CD4 %'], 1);
        }
    });

    patient.labInfo?.records?.forEach((r) => {
        if (metric === 'cd4') {
            pushCandidate(r.date, r.cd4, r.cd4Percent, 2);
        } else {
            pushCandidate(r.date, r.hivVl, undefined, 2);
        }
    });

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
        const cmp = b.iso.localeCompare(a.iso);
        if (cmp !== 0) return cmp;
        return b.priority - a.priority;
    });

    return {
        value: candidates[0].value,
        percent: candidates[0].percent,
        date: candidates[0].date,
    };
};

const getLabMetricColorClass = (metric: 'cd4' | 'hivVl', rawVal: string): string => {
    const cleaned = rawVal.trim().replace(/,/g, '');
    if (!cleaned) return 'text-gray-400';
    if (metric === 'hivVl' && /^(not\s*detected|undetected|nd|negative|nr)$/i.test(cleaned)) {
        return 'text-green-600';
    }
    const compMatch = cleaned.match(/^([<>])\s*=?\s*(-?\d+(?:\.\d+)?)/);
    if (compMatch) {
        const comp = compMatch[1];
        const num = parseFloat(compMatch[2]);
        if (!Number.isNaN(num)) {
            if (metric === 'cd4') {
                if (comp === '>' && num >= 200) return 'text-green-600';
                if (comp === '<' && num <= 200) return 'text-rose-600';
            } else {
                if (comp === '<' && num <= 50) return 'text-green-600';
                if (comp === '>' && num >= 50) return 'text-rose-600';
            }
        }
        return 'text-slate-800';
    }
    const numMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)/);
    if (numMatch) {
        const num = parseFloat(numMatch[1]);
        if (!Number.isNaN(num)) {
            if (metric === 'cd4') {
                if (num > 200) return 'text-green-600';
                if (num < 200) return 'text-rose-600';
            } else {
                if (num < 50) return 'text-green-600';
                if (num > 50) return 'text-rose-600';
            }
        }
    }
    return 'text-slate-800';
};

const getCurrentArv = (history: MedicalEvent[]): string => {
    const arvEvents = history
        .filter(e => e.type === MedicalEventType.ART_START || e.type === MedicalEventType.ART_CHANGE)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    if (arvEvents.length > 0) {
        return arvEvents[0].details['เป็น'] || arvEvents[0].details['สูตรยา'] || 'N/A';
    }
    return '-';
};

const formatEventSummaryLine = (event: MedicalEvent): string => {
    const parts: string[] = [];

    if (event.type === MedicalEventType.OPPORTUNISTIC_INFECTION) {
        const infectionsList = Array.isArray(event.details?.infections) ? event.details.infections : [];
        const otherInfection = event.details?.['การติดเชื้ออื่นๆ'] || '';
        const fullList = [...infectionsList];
        if (otherInfection) fullList.push(String(otherInfection));
        if (fullList.length === 0 && event.details?.['โรค']) {
            fullList.push(String(event.details['โรค']));
        }
        if (fullList.length > 0) {
            parts.push(`การติดเชื้อ: ${fullList.join(', ')}`);
        }
    }

    if (event.details && typeof event.details === 'object') {
        for (const [key, value] of Object.entries(event.details)) {
            if (key === 'infections' || key === 'การติดเชื้ออื่นๆ' || key === 'อื่นๆ') continue;
            if (event.type === MedicalEventType.OPPORTUNISTIC_INFECTION && key === 'โรค') continue;
            if (value === true) {
                parts.push(key);
            } else if (value !== undefined && value !== null && String(value).trim() !== '') {
                const cleanVal = String(value).replace(/\s*\r?\n+\s*/g, ', ').trim();
                parts.push(`${key}: ${cleanVal}`);
            }
        }
    }

    return parts.length > 0 ? parts.join(' • ') : '-';
};

const getIconInfo = (type: MedicalEventType) => {
    switch (type) {
        case MedicalEventType.DIAGNOSIS:
            return { icon: <DiagnosisIcon />, color: 'bg-gray-200 text-gray-700' };
        case MedicalEventType.ART_START:
            return { icon: <ArtStartIcon />, color: 'bg-green-100 text-green-600' };
        case MedicalEventType.PROPHYLAXIS:
            return { icon: <ProphylaxisIcon />, color: 'bg-orange-100 text-orange-600' };
        case MedicalEventType.MISSED_MEDS:
            return { icon: <MissedMedsIcon />, color: 'bg-rose-100 text-rose-600' };
        case MedicalEventType.ART_CHANGE:
            return { icon: <ArtChangeIcon />, color: 'bg-lime-100 text-lime-600' };
        case MedicalEventType.OPPORTUNISTIC_INFECTION:
            return { icon: <InfectionIcon />, color: 'bg-red-100 text-red-600' };
        case MedicalEventType.LAB_RESULT:
            return { icon: <LabResultIcon />, color: 'bg-sky-100 text-sky-600' };
        case MedicalEventType.OTHER:
            return { icon: <OtherIcon />, color: 'bg-yellow-100 text-yellow-600' };
        default:
            return { icon: <div />, color: 'bg-gray-100' };
    }
};

const TimelineIcon: React.FC<{ type: MedicalEventType }> = ({ type }) => {
    const { icon, color } = getIconInfo(type);
    return (
        <div className={`flex items-center justify-center h-10 w-10 rounded-full ${color}`}>
            {icon}
        </div>
    );
};

const eventTypes = [
    { type: MedicalEventType.DIAGNOSIS, label: 'First Diag HIV', color: 'bg-gray-500', icon: <DiagnosisIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.ART_START, label: 'เริ่มยาARV/Restart', color: 'bg-green-500', icon: <ArtStartIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.PROPHYLAXIS, label: 'การป้องกัน', color: 'bg-orange-500', icon: <ProphylaxisIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.MISSED_MEDS, label: 'ประวัติขาดยา', color: 'bg-rose-500', icon: <MissedMedsIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.ART_CHANGE, label: 'เปลี่ยนสูตรยา', color: 'bg-lime-500', icon: <ArtChangeIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.OPPORTUNISTIC_INFECTION, label: 'การติดเชื้อ', color: 'bg-red-500', icon: <InfectionIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.LAB_RESULT, label: 'CD4/HIV VL', color: 'bg-sky-500', icon: <LabResultIcon className="h-5 w-5 text-white" /> },
    { type: MedicalEventType.OTHER, label: 'อื่นๆ', color: 'bg-yellow-500', icon: <OtherIcon className="h-5 w-5 text-white" /> },
];

// Same-day chronological priority (lower number = happens earlier = lower on descending timeline)
const CORE_EVENT_PRIORITY: Record<MedicalEventType, number> = {
    [MedicalEventType.DIAGNOSIS]: 1,
    [MedicalEventType.OPPORTUNISTIC_INFECTION]: 2,
    [MedicalEventType.ART_START]: 3,
    [MedicalEventType.ART_CHANGE]: 4,
    [MedicalEventType.PROPHYLAXIS]: 5,
    [MedicalEventType.MISSED_MEDS]: 6,
    [MedicalEventType.LAB_RESULT]: 7,
    [MedicalEventType.OTHER]: 8,
};

const getTimelineSameDayPriority = (event: MedicalEvent): number => {
    if (
        event.id.startsWith('hbv-') ||
        event.id.startsWith('hcv-') ||
        event.id.startsWith('std-')
    ) {
        return 9;
    }
    return CORE_EVENT_PRIORITY[event.type] ?? 9;
};


const renderEventDetailForm = (type: MedicalEventType, details: Record<string, any>, handleDetailChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void, handleArvChange: (name: string, value: string) => void) => {
    switch (type) {
        case MedicalEventType.DIAGNOSIS:
            return (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div><label htmlFor="initialCd4" className={labelClass}>Initial CD4 count</label><input type="number" name="Initial CD4 count" id="initialCd4" value={details['Initial CD4 count'] || ''} onChange={handleDetailChange} className={inputClass} /></div>
                        <div><label htmlFor="initialCd4Percent" className={labelClass}>Initial CD4 %</label><input type="number" name="Initial CD4 %" id="initialCd4Percent" value={details['Initial CD4 %'] || ''} step="0.1" onChange={handleDetailChange} className={inputClass} /></div>
                        <div><label htmlFor="reason" className={labelClass}>สาเหตุที่ตรวจพบ</label><input type="text" name="สาเหตุที่ตรวจพบ" id="reason" value={details['สาเหตุที่ตรวจพบ'] || ''} onChange={handleDetailChange} className={inputClass} /></div>
                    </div>
                    <div className="border-t pt-4">
                        <label className={labelClass}>สถานที่เริ่มการรักษาครั้งแรก</label>
                        <div className="flex gap-4 mt-2">
                            <label className="flex items-center">
                                <input 
                                    type="radio" 
                                    name="สถานที่เริ่มการรักษาครั้งแรก" 
                                    value="โรงพยาบาลมหาสารคาม" 
                                    checked={details['สถานที่เริ่มการรักษาครั้งแรก'] === 'โรงพยาบาลมหาสารคาม'} 
                                    onChange={handleDetailChange} 
                                    className="mr-2"
                                />
                                โรงพยาบาลมหาสารคาม
                            </label>
                            <label className="flex items-center">
                                <input 
                                    type="radio" 
                                    name="สถานที่เริ่มการรักษาครั้งแรก" 
                                    value="ที่อื่น" 
                                    checked={details['สถานที่เริ่มการรักษาครั้งแรก'] === 'ที่อื่น'} 
                                    onChange={handleDetailChange} 
                                    className="mr-2"
                                />
                                ที่อื่น
                            </label>
                        </div>
                    </div>
                </div>
            );
        case MedicalEventType.ART_START:
             return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="regimen" className={labelClass}>สูตรยา</label>
                        <ArvRegimenSelector 
                            name="สูตรยา" 
                            value={details['สูตรยา'] || ''} 
                            onChange={(val) => handleArvChange('สูตรยา', val)} 
                        />
                    </div>
                    <div><label htmlFor="reason" className={labelClass}>เหตุผล</label><textarea name="เหตุผล" id="reason" value={details['เหตุผล'] || ''} onChange={handleDetailChange} className={textareaClass}></textarea></div>
                </div>
            );
        case MedicalEventType.PROPHYLAXIS:
            return (
                 <div className="space-y-4">
                    <div className="flex items-center"><input type="checkbox" name="TPT" id="tpt" checked={!!details.TPT} onChange={handleDetailChange} className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500" /><label htmlFor="tpt" className="ml-2 block text-sm text-gray-900">ให้ TPT</label></div>
                    {details.TPT && (
                        <div>
                            <label htmlFor="tptRegimen" className={labelClass}>ระบุสูตร TPT</label>
                            <select name="สูตร TPT" id="tptRegimen" value={details['สูตร TPT'] || ''} onChange={handleDetailChange} className={inputClass}>
                                <option value="">-- เลือกสูตรยา --</option>
                                <option value="3HP">3HP</option>
                                <option value="1HP">1HP</option>
                                <option value="3HR">3HR</option>
                                <option value="6INH">6INH</option>
                                <option value="9INH">9INH</option>
                                <option value="4R">4R</option>
                            </select>
                        </div>
                    )}
                    <div className="flex items-center"><input type="checkbox" name="PJP Prophylaxis" id="pjp" checked={!!details['PJP Prophylaxis']} onChange={handleDetailChange} className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500" /><label htmlFor="pjp" className="ml-2 block text-sm text-gray-900">PJP Prophylaxis</label></div>
                    <div><label htmlFor="other" className={labelClass}>อื่นๆ</label><input type="text" name="อื่นๆ" id="other" value={details['อื่นๆ'] || ''} onChange={handleDetailChange} className={inputClass} /></div>
                </div>
            );
        case MedicalEventType.MISSED_MEDS:
             return <div><label htmlFor="reason" className={labelClass}>เหตุผล</label><textarea name="เหตุผล" id="reason" value={details['เหตุผล'] || ''} onChange={handleDetailChange} className={textareaClass}></textarea></div>;
        case MedicalEventType.ART_CHANGE:
            return (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label htmlFor="fromRegimen" className={labelClass}>จากสูตร</label>
                        <input type="text" name="จาก" id="fromRegimen" value={details['จาก'] || ''} onChange={handleDetailChange} className={inputClass} placeholder="ระบุหรือเลือกจากประวัติ" />
                    </div>
                    <div>
                        <label htmlFor="toRegimen" className={labelClass}>เป็นสูตร</label>
                        <ArvRegimenSelector 
                            name="เป็น" 
                            value={details['เป็น'] || ''} 
                            onChange={(val) => handleArvChange('เป็น', val)} 
                        />
                    </div>
                    <div><label htmlFor="reason" className={labelClass}>เหตุผล</label><textarea name="เหตุผล" id="reason" value={details['เหตุผล'] || ''} onChange={handleDetailChange} className={textareaClass}></textarea></div>
                </div>
            );
        case MedicalEventType.OPPORTUNISTIC_INFECTION:
             return (
                <div className="space-y-4">
                    {Object.entries(infections).map(([group, list]) => (
                        <div key={group}>
                            <p className="font-semibold text-gray-800">{group}</p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 mt-2 pl-4">
                                {list.map(infection => (
                                    <div key={infection} className="flex flex-col">
                                        <div className="flex items-center">
                                            <input
                                                type="checkbox"
                                                id={infection}
                                                name={infection}
                                                data-group="infections"
                                                checked={(details.infections || []).includes(infection)}
                                                onChange={handleDetailChange}
                                                className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                            />
                                            <label htmlFor={infection} className="ml-2 text-sm text-gray-700">{infection}</label>
                                        </div>
                                        {/* TB Subtypes */}
                                        {infection === 'Tuberculosis' && (details.infections || []).includes('Tuberculosis') && (
                                            <div className="ml-6 mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 border-l-2 border-emerald-100 pl-3 bg-emerald-50/50 p-2 rounded-r-md">
                                                {TB_TYPES.map(tbType => (
                                                    <div key={tbType} className="flex items-start">
                                                        <input
                                                            type="checkbox"
                                                            id={`tb-sub-${tbType}`}
                                                            name={tbType}
                                                            data-group="infections"
                                                            checked={(details.infections || []).includes(tbType)}
                                                            onChange={handleDetailChange}
                                                            className="h-3.5 w-3.5 mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                                        />
                                                        <label htmlFor={`tb-sub-${tbType}`} className="ml-2 text-xs text-gray-700 leading-tight cursor-pointer">{tbType}</label>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                    <div className="pt-2 border-t mt-4">
                        <div className="flex items-center">
                             <input type="checkbox" id="otherInfectionCheck" name="อื่นๆ" checked={!!details['อื่นๆ']} onChange={handleDetailChange} className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500" />
                             <label htmlFor="otherInfectionCheck" className="ml-2 text-sm font-semibold text-gray-800">อื่นๆ</label>
                        </div>
                        {details['อื่นๆ'] && (
                           <div className="mt-2 pl-4">
                               <label htmlFor="otherInfection" className={labelClass}>ระบุการติดเชื้ออื่นๆ</label>
                               <input type="text" name="การติดเชื้ออื่นๆ" id="otherInfection" value={details['การติดเชื้ออื่นๆ'] || ''} onChange={handleDetailChange} className={inputClass} />
                           </div>
                        )}
                    </div>
                </div>
            );
        case MedicalEventType.LAB_RESULT:
            return (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div><label htmlFor="cd4" className={labelClass}>CD4</label><input type="number" name="CD4" id="cd4" value={details.CD4 || ''} onChange={handleDetailChange} className={inputClass} /></div>
                    <div><label htmlFor="cd4Percent" className={labelClass}>CD4 %</label><input type="number" name="CD4 %" id="cd4Percent" value={details['CD4 %'] || ''} step="0.1" onChange={handleDetailChange} className={inputClass} /></div>
                    <div><label htmlFor="viralLoad" className={labelClass}>Viral load</label><input type="text" name="Viral load" id="viralLoad" value={details['Viral load'] || ''} onChange={handleDetailChange} className={inputClass} /></div>
                </div>
            );
        case MedicalEventType.OTHER:
            return <div><label htmlFor="details" className={labelClass}>รายละเอียด</label><textarea name="รายละเอียด" id="details" value={details['รายละเอียด'] || ''} onChange={handleDetailChange} className={textareaClass}></textarea></div>;
        default:
            return null;
    }
};

interface EditEventModalProps {
    isOpen: boolean;
    event: MedicalEvent | null;
    onClose: () => void;
    onSave: (event: MedicalEvent) => void;
}

const EditEventModal: React.FC<EditEventModalProps> = ({ isOpen, event, onClose, onSave }) => {
    const [formData, setFormData] = useState<MedicalEvent | null>(null);

    useEffect(() => {
        if (event) {
             // Data migration for old infection events
            if (event.type === MedicalEventType.OPPORTUNISTIC_INFECTION && event.details.โรค && !event.details.infections) {
                const migratedEvent = { ...event, details: { ...event.details, infections: [event.details.โรค] } };
                setFormData({ ...migratedEvent, date: toLocalISOString(migratedEvent.date) });
            } else {
                setFormData({ ...event, date: toLocalISOString(event.date) });
            }
        }
    }, [event]);

    if (!isOpen || !event || !formData) return null;

    const handleDetailChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        const newDetails = { ...formData.details };

        if (e.currentTarget.dataset.group === 'infections') {
            const { checked } = e.currentTarget as HTMLInputElement;
            const currentInfections = newDetails.infections || [];
            let newInfections = checked
                ? [...currentInfections, name]
                : currentInfections.filter(i => i !== name);
            
            // Clean up TB subtypes if parent Tuberculosis is unchecked
            if (name === 'Tuberculosis' && !checked) {
                newInfections = newInfections.filter(i => !TB_TYPES.includes(i));
            }

            newDetails.infections = newInfections;
        } else if (type === 'checkbox') {
            const { checked } = e.target as HTMLInputElement;
            newDetails[name] = checked;
            if (name === 'อื่นๆ' && !checked) {
                delete newDetails['การติดเชื้ออื่นๆ'];
            }
        } else {
            newDetails[name] = value;
        }
        setFormData(prev => prev ? { ...prev, details: newDetails } : null);
    };

    const handleArvChange = (name: string, value: string) => {
        const newDetails = { ...formData.details };
        newDetails[name] = value;
        setFormData(prev => prev ? { ...prev, details: newDetails } : null);
    };

    const handleDateChange = (e: { target: { value: string } }) => {
        setFormData(prev => prev ? { ...prev, date: e.target.value } : null);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (formData) {
            const cleanedData = { ...formData };
            if (cleanedData.type === MedicalEventType.OPPORTUNISTIC_INFECTION) {
                delete cleanedData.details['โรค']; // remove old key on save
            }
            onSave(cleanedData);
        }
    };

    const eventTypeInfo = eventTypes.find(et => et.type === event.type);

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
                <div className="p-6 border-b flex justify-between items-center">
                    <h3 className="text-xl font-semibold text-gray-800">แก้ไขเหตุการณ์: {eventTypeInfo?.label}</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">&times;</button>
                </div>
                <form onSubmit={handleSubmit} className="overflow-y-auto">
                    <div className="p-6 space-y-4">
                        <div>
                            <label htmlFor="eventDateEdit" className={labelClass}>ลงวันที่</label>
                            <DateInput id="eventDateEdit" value={formData.date} onChange={handleDateChange} />
                        </div>
                        {renderEventDetailForm(event.type, formData.details, handleDetailChange, handleArvChange)}
                    </div>
                    <div className="p-6 border-t flex justify-end gap-x-3 bg-gray-50 rounded-b-lg sticky bottom-0">
                        <button onClick={onClose} type="button" className="px-6 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
                           ยกเลิก
                       </button>
                       <button type="submit" className="px-6 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700">
                           บันทึกการแก้ไข
                       </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

interface AddEventFormProps {
    onSave: (event: Omit<MedicalEvent, 'id'>) => void;
    patientHistory: MedicalEvent[];
    onEditDiagnosis: (event: MedicalEvent) => void;
    forceEventType?: MedicalEventType;
    formTitle?: string;
    onCancel?: () => void;
}

const AddEventForm: React.FC<AddEventFormProps> = ({ onSave, patientHistory, onEditDiagnosis, forceEventType, formTitle, onCancel }) => {
    const [date, setDate] = useState(toLocalISOString(new Date()));
    const [eventType, setEventType] = useState<MedicalEventType | null>(null);
    const [details, setDetails] = useState<Record<string, any>>({});

    useEffect(() => {
        if (forceEventType) {
            setEventType(forceEventType);
        }
    }, [forceEventType]);

    const existingDiagnosis = patientHistory.find(e => e.type === MedicalEventType.DIAGNOSIS);
    
    const resetForm = () => {
        setDate(toLocalISOString(new Date()));
        setEventType(forceEventType || null);
        setDetails({});
        if (onCancel) {
            onCancel();
        }
    };
    
    const handleEventTypeSelect = (type: MedicalEventType) => {
        if (type === MedicalEventType.DIAGNOSIS && existingDiagnosis) {
            onEditDiagnosis(existingDiagnosis);
            return;
        }
        
        // Removed setDate(toLocalISOString(new Date())) to keep user selection
        setEventType(type);

        let newDetails: Record<string, any> = {};
        
        // Auto-populate based on event type
        if (type === MedicalEventType.ART_CHANGE) {
             const currentRegimen = getCurrentArv(patientHistory);
             if (currentRegimen && currentRegimen !== '-' && currentRegimen !== 'N/A') {
                 newDetails['จาก'] = currentRegimen;
             }
        }

        setDetails(newDetails);
    };

    const handleDetailChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        const isCheckbox = type === 'checkbox';

        if (e.currentTarget.dataset.group === 'infections') {
            const { checked } = e.currentTarget as HTMLInputElement;
            setDetails(prev => {
                const currentInfections = prev.infections || [];
                let newInfections = checked
                    ? [...currentInfections, name]
                    : currentInfections.filter(i => i !== name);
                
                // Clean up TB subtypes if parent Tuberculosis is unchecked
                if (name === 'Tuberculosis' && !checked) {
                    newInfections = newInfections.filter(i => !TB_TYPES.includes(i));
                }

                return { ...prev, infections: newInfections };
            });
            return;
        }

        if (isCheckbox) {
            const { checked } = e.target as HTMLInputElement;
             setDetails(prev => ({...prev, [name]: checked}));
             if (name === 'อื่นๆ' && !checked) {
                setDetails(prev => {
                    const newDetails = {...prev};
                    delete newDetails['การติดเชื้ออื่นๆ'];
                    return newDetails;
                });
            }
        } else {
             setDetails(prev => ({...prev, [name]: value}));
        }
    };

    const handleArvChange = (name: string, value: string) => {
        setDetails(prev => ({ ...prev, [name]: value }));
    };
    
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!eventType || !date) return;
        
        const eventTypeInfo = eventTypes.find(et => et.type === eventType);

         const newEvent: Omit<MedicalEvent, 'id'> = {
            date,
            type: eventType,
            title: eventTypeInfo?.label || 'Unknown Event',
            details,
        };
        onSave(newEvent);
        resetForm();
    };

    return (
        <form onSubmit={handleSubmit} className="bg-white p-6 rounded-lg shadow-sm border border-emerald-200">
            <h3 className="text-xl font-semibold text-gray-800 mb-6">{formTitle || 'เพิ่มเหตุการณ์ใหม่'}</h3>
            <div className="space-y-6">
                <div>
                    <label htmlFor="eventDate" className={labelClass}>ลงวันที่</label>
                    <DateInput id="eventDate" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>

                {!forceEventType && (
                    <div>
                        <label className={labelClass}>เลือกเหตุการณ์</label>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
                            {eventTypes.map(et => {
                                const isDiagnosisAndExists = et.type === MedicalEventType.DIAGNOSIS && !!existingDiagnosis;
                                return (
                                    <button
                                        key={et.type}
                                        type="button"
                                        onClick={() => handleEventTypeSelect(et.type)}
                                        className={`relative flex flex-col items-center justify-center p-3 border rounded-lg hover:shadow-md transition-all text-center ${eventType === et.type ? 'ring-2 ring-emerald-500 bg-emerald-50' : 'bg-white'} ${isDiagnosisAndExists ? 'border-amber-400 bg-amber-50' : ''}`}
                                    >
                                        {isDiagnosisAndExists && (
                                            <span className="absolute -top-2 -right-2 text-xs bg-amber-500 text-white px-1.5 py-0.5 rounded-full text-[10px] font-bold shadow">EDIT</span>
                                         )}
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${et.color}`}>
                                            {et.icon}
                                        </div>
                                        <span className="mt-2 text-xs font-medium text-gray-700">{et.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                 {eventType && (
                    <div className={!forceEventType ? "pt-6 border-t" : ""}>
                        <h4 className="text-lg font-semibold text-gray-800 mb-4">
                            {eventTypes.find(e => e.type === eventType)?.label}
                        </h4>
                        {renderEventDetailForm(eventType, details, handleDetailChange, handleArvChange)}
                         <div className="flex justify-end gap-x-3 mt-6">
                            <button onClick={resetForm} type="button" className="px-6 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
                               ยกเลิก
                           </button>
                           <button type="submit" className="px-6 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700">
                               บันทึกเหตุการณ์
                           </button>
                        </div>
                    </div>
                )}
            </div>
        </form>
    );
};


interface HivTreatmentTabProps {
    patient: Patient;
    onSaveEvent: (event: Omit<MedicalEvent, 'id'> | MedicalEvent) => void;
    onSaveEventsBatch?: (events: Array<Omit<MedicalEvent, 'id'> | MedicalEvent>) => void;
    onDeleteEvent: (eventId: string) => void;
}

export const HivTreatmentTab: React.FC<HivTreatmentTabProps> = ({ patient, onSaveEvent, onSaveEventsBatch, onDeleteEvent }) => {
    const [editingEvent, setEditingEvent] = useState<MedicalEvent | null>(null);
    const [isDiagnosing, setIsDiagnosing] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [pdfFeedback, setPdfFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [copiedTimeline, setCopiedTimeline] = useState(false);
    const [copyPreviewOpen, setCopyPreviewOpen] = useState(false);
    const [copyPreviewText, setCopyPreviewText] = useState('');
    const copyTimeoutRef = useRef<number | null>(null);
    const copyPreviewTextareaRef = useRef<HTMLTextAreaElement>(null);
    const [fontReadyTick, setFontReadyTick] = useState(0);
    const pdfPagesContainerRef = useRef<HTMLDivElement>(null);
    const measurePage1HeaderRef = useRef<HTMLDivElement>(null);
    const measureNextHeaderRef = useRef<HTMLDivElement>(null);
    const measureTheadRef = useRef<HTMLTableSectionElement>(null);
    const measureRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

    const hasDiagnosis = patient.medicalHistory.some(e => e.type === MedicalEventType.DIAGNOSIS);

    const combinedHistory = useMemo<MedicalEvent[]>(() => {
        const virtualEvents: MedicalEvent[] = [];

        // HBV Events
        if (patient.hbvInfo) {
            patient.hbvInfo.hbsAgTests?.forEach(test => {
                virtualEvents.push({
                    id: `hbv-hbsag-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: 'ผลตรวจ HBsAg',
                    details: { 'ผล': test.result }
                });
            });
            patient.hbvInfo.viralLoads?.forEach(test => {
                virtualEvents.push({
                    id: `hbv-vl-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: 'ผลตรวจ HBV Viral Load',
                    details: { 'ผล': test.result }
                });
            });
            patient.hbvInfo.ultrasounds?.forEach(test => {
                virtualEvents.push({
                    id: `hbv-us-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: 'ผลตรวจ Ultrasound ตับ',
                    details: { 'ผล': test.result }
                });
            });
            patient.hbvInfo.ctScans?.forEach(test => {
                virtualEvents.push({
                    id: `hbv-ct-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: 'ผลตรวจ CT Upper Abdomen',
                    details: { 'ผล': test.result }
                });
            });
        }

        // HCV Events
        if (patient.hcvInfo) {
            patient.hcvInfo.hcvTests?.forEach(test => {
                virtualEvents.push({
                    id: `hcv-test-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: `ผลตรวจ ${test.type}`,
                    details: { 'ผล': test.result }
                });
            });
            patient.hcvInfo.preTreatmentVls?.forEach(test => {
                virtualEvents.push({
                    id: `hcv-prevl-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: 'ผลตรวจ HCV Viral Load (ก่อนรักษา)',
                    details: { 'ผล': test.result }
                });
            });
            patient.hcvInfo.treatments?.forEach(treatment => {
                virtualEvents.push({
                    id: `hcv-treat-${treatment.id}`,
                    type: MedicalEventType.ART_START,
                    date: treatment.date,
                    title: 'เริ่มการรักษา HCV',
                    details: { 'สูตรยา': treatment.regimen }
                });
            });
            patient.hcvInfo.postTreatmentVls?.forEach(test => {
                virtualEvents.push({
                    id: `hcv-postvl-${test.id}`,
                    type: MedicalEventType.OTHER,
                    date: test.date,
                    title: 'ผลตรวจ HCV Viral Load (หลังรักษา)',
                    details: { 'ผล': test.result }
                });
            });
        }

        return [...patient.medicalHistory, ...virtualEvents];
    }, [patient.medicalHistory, patient.hbvInfo, patient.hcvInfo]);

    const chronologicalSummaryRows = useMemo(() => {
        const events = [...combinedHistory];

        // Also include labInfo.records CD4 / HIV VL entries if not already present on that date in medicalHistory
        const labResultDates = new Set(
            events
                .filter((e) => e.type === MedicalEventType.LAB_RESULT && e.date)
                .map((e) => toLocalISOString(e.date))
        );

        patient.labInfo?.records?.forEach((rec) => {
            const iso = toLocalISOString(rec.date);
            if (!iso || labResultDates.has(iso)) return;
            if (hasLabValue(rec.cd4) || hasLabValue(rec.cd4Percent) || hasLabValue(rec.hivVl)) {
                events.push({
                    id: `labrec-${rec.id}`,
                    type: MedicalEventType.LAB_RESULT,
                    date: rec.date,
                    title: 'CD4, Viral load',
                    details: {
                        ...(hasLabValue(rec.cd4) ? { CD4: rec.cd4 } : {}),
                        ...(hasLabValue(rec.cd4Percent) ? { 'CD4 %': rec.cd4Percent } : {}),
                        ...(hasLabValue(rec.hivVl) ? { 'Viral load': rec.hivVl } : {}),
                    },
                });
            }
        });

        patient.stdInfo?.records?.forEach((rec) => {
            if (!rec.date) return;
            events.push({
                id: `std-${rec.id}`,
                type: MedicalEventType.OTHER,
                date: rec.date,
                title: 'วินิจฉัย STD',
                details: {
                    'โรคที่พบ':
                        Array.isArray(rec.diseases) && rec.diseases.length > 0
                            ? rec.diseases.join(', ')
                            : '-',
                },
            });
        });

        return events
            .slice()
            .sort((a, b) => {
                const isoA = toLocalISOString(a.date) || a.date || '';
                const isoB = toLocalISOString(b.date) || b.date || '';
                const dateCmp = isoA.localeCompare(isoB);
                if (dateCmp !== 0) return dateCmp;
                return getTimelineSameDayPriority(a) - getTimelineSameDayPriority(b);
            })
            .map((evt) => ({
                id: evt.id,
                dateText: formatThaiDateBE(evt.date),
                title: evt.title || '-',
                summary: formatEventSummaryLine(evt),
            }));
    }, [combinedHistory, patient.labInfo, patient.stdInfo]);

    const fallbackPages = useMemo(() => {
        if (chronologicalSummaryRows.length === 0) return [[]];
        const FIRST_PAGE_BUDGET_PX = 860;
        const NEXT_PAGE_BUDGET_PX = 910;
        const pages: Array<typeof chronologicalSummaryRows> = [];
        let currentPage: typeof chronologicalSummaryRows = [];
        let usedPx = 0;
        let budgetPx = FIRST_PAGE_BUDGET_PX;

        for (const row of chronologicalSummaryRows) {
            const titleLines = Math.max(1, Math.ceil((row.title?.length || 1) / 20));
            const summaryLines = Math.max(1, Math.ceil((row.summary?.length || 1) / 86));
            const estimatedLines = Math.max(titleLines, summaryLines);
            const rowHeightPx = 9 + estimatedLines * 14.5;

            if (currentPage.length > 0 && usedPx + rowHeightPx > budgetPx) {
                pages.push(currentPage);
                currentPage = [row];
                usedPx = rowHeightPx;
                budgetPx = NEXT_PAGE_BUDGET_PX;
            } else {
                currentPage.push(row);
                usedPx += rowHeightPx;
            }
        }

        if (currentPage.length > 0) {
            pages.push(currentPage);
        }

        return pages;
    }, [chronologicalSummaryRows]);

    const [measuredPagination, setMeasuredPagination] = useState<{
        pdfPages: Array<typeof chronologicalSummaryRows>;
        printPages: Array<typeof chronologicalSummaryRows>;
    } | null>(null);

    useEffect(() => {
        let active = true;
        if (document.fonts?.ready) {
            document.fonts.ready.then(() => {
                if (active) setFontReadyTick((t) => t + 1);
            });
        }
        return () => {
            active = false;
        };
    }, []);

    useLayoutEffect(() => {
        if (!hasDiagnosis) return;
        if (chronologicalSummaryRows.length === 0) {
            setMeasuredPagination({ pdfPages: [[]], printPages: [[]] });
            return;
        }

        const p1HeaderEl = measurePage1HeaderRef.current;
        const nextHeaderEl = measureNextHeaderRef.current;
        const theadEl = measureTheadRef.current;
        if (!p1HeaderEl || !nextHeaderEl || !theadEl) return;

        const p1HeaderH = p1HeaderEl.getBoundingClientRect().height;
        const nextHeaderH = nextHeaderEl.getBoundingClientRect().height;
        const theadH = theadEl.getBoundingClientRect().height;

        const rowHeights = chronologicalSummaryRows.map((row) => {
            const tr = measureRowRefs.current[row.id];
            return tr ? tr.getBoundingClientRect().height : 24;
        });

        const paginateByMaxHeight = (maxInnerHeightPx: number) => {
            const pages: Array<typeof chronologicalSummaryRows> = [];
            let currentPage: typeof chronologicalSummaryRows = [];
            let currentHeight = p1HeaderH + theadH;

            chronologicalSummaryRows.forEach((row, idx) => {
                const rowH = rowHeights[idx];
                if (currentPage.length > 0 && currentHeight + rowH > maxInnerHeightPx) {
                    pages.push(currentPage);
                    currentPage = [row];
                    currentHeight = nextHeaderH + theadH + rowH;
                } else {
                    currentPage.push(row);
                    currentHeight += rowH;
                }
            });

            if (currentPage.length > 0) {
                pages.push(currentPage);
            }
            return pages;
        };

        // Measurer width is 744px (matches native print 196mm ≈ 741px, slightly narrower than PDF inner 762px).
        // PDF A4 portrait max height at 794px outer width & 7mm margin: 794 * (283/196) = 1146.4px.
        // Minus p-4 (32px) and border (2px) = 1112.4px; reserve 16px safety buffer => 1096px.
        // Native print A4 portrait height at 96dpi (283mm ≈ 1069.6px); reserve 25px buffer => 1044px.
        const nextPdfPages = paginateByMaxHeight(1096);
        const nextPrintPages = paginateByMaxHeight(1044);

        setMeasuredPagination((prev) => {
            const samePages = (
                a: Array<typeof chronologicalSummaryRows>,
                b: Array<typeof chronologicalSummaryRows>
            ) =>
                a.length === b.length &&
                a.every(
                    (p, i) =>
                        p.length === b[i].length &&
                        p[0]?.id === b[i][0]?.id &&
                        p[p.length - 1]?.id === b[i][b[i].length - 1]?.id
                );

            if (
                prev &&
                samePages(prev.pdfPages, nextPdfPages) &&
                samePages(prev.printPages, nextPrintPages)
            ) {
                return prev;
            }
            return { pdfPages: nextPdfPages, printPages: nextPrintPages };
        });
    }, [
        hasDiagnosis,
        chronologicalSummaryRows,
        fontReadyTick,
        patient.id,
        patient.title,
        patient.firstName,
        patient.lastName,
        patient.hn,
        patient.cid,
        patient.napId,
        patient.sex,
        patient.dob,
        patient.phone,
        patient.healthcareScheme,
        patient.nextAppointmentDate,
        patient.status,
        patient.deathDate,
        patient.referOutDate,
        patient.underlyingDiseases,
        patient.stdInfo,
        patient.medicalHistory,
        patient.labInfo,
    ]);

    const pdfPages = measuredPagination?.pdfPages ?? fallbackPages;
    const printPages = measuredPagination?.printPages ?? fallbackPages;

    const handleSaveDiagnosis = (eventData: Omit<MedicalEvent, 'id'>) => {
        onSaveEvent(eventData);
        setIsDiagnosing(false);
    };

    const handleSaveBatchFallback = (events: Array<Omit<MedicalEvent, 'id'> | MedicalEvent>) => {
        if (onSaveEventsBatch) {
            onSaveEventsBatch(events);
        } else if (events.length > 0) {
            events.forEach(ev => onSaveEvent(ev));
        }
    };

    if (!hasDiagnosis) {
        if (isDiagnosing) {
            return (
                <div className="space-y-6">
                    <AddEventForm 
                        onSave={handleSaveDiagnosis} 
                        patientHistory={patient.medicalHistory} 
                        onEditDiagnosis={() => {}} // This won't be called as there's no diagnosis to edit
                        forceEventType={MedicalEventType.DIAGNOSIS}
                        formTitle="บันทึกการวินิจฉัย HIV"
                        onCancel={() => setIsDiagnosing(false)}
                    />
                    <HivTextImportPanel
                        patientHistory={patient.medicalHistory}
                        existingLastRegimen={getCurrentArv(patient.medicalHistory)}
                        onSaveEventsBatch={handleSaveBatchFallback}
                    />
                </div>
            );
        }

        return (
            <div className="space-y-6">
                <div className="bg-white p-8 rounded-lg shadow-sm text-center border border-gray-200">
                    <h3 className="text-xl font-semibold text-gray-800">ผู้ป่วยรายนี้ยังไม่ได้รับการวินิจฉัยว่าเป็น HIV</h3>
                    <p className="text-gray-600 mt-2 mb-6">กดปุ่มเพื่อเปิดการวินิจฉัย HIV หรือวางข้อความประวัติการรักษาด้านล่าง</p>
                    <button 
                        onClick={() => setIsDiagnosing(true)} 
                        className="inline-flex items-center px-6 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                    >
                        <PlusIcon className="mr-2 h-4 w-4" />
                        เปิดการวินิจฉัย HIV
                    </button>
                </div>
                <HivTextImportPanel
                    patientHistory={patient.medicalHistory}
                    existingLastRegimen={getCurrentArv(patient.medicalHistory)}
                    onSaveEventsBatch={handleSaveBatchFallback}
                />
            </div>
        );
    }
    
    const sortedHistory = [...combinedHistory].sort((a, b) => {
        const isoA = toLocalISOString(a.date) || a.date || '';
        const isoB = toLocalISOString(b.date) || b.date || '';
        const dateCmp = isoB.localeCompare(isoA);
        if (dateCmp !== 0) return dateCmp;
        // Same day: non-core virtual events higher (top), First Diag HIV lowest (bottom)
        return getTimelineSameDayPriority(b) - getTimelineSameDayPriority(a);
    });
    
    const latestTptEvent = patient.medicalHistory
        .filter(e => e.type === MedicalEventType.PROPHYLAXIS && e.details.TPT)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];


    const handleEditEvent = (event: MedicalEvent) => {
        setEditingEvent(event);
    };

    const handleSaveModal = (updatedEvent: MedicalEvent) => {
        if (updatedEvent.id.startsWith('hbv-') || updatedEvent.id.startsWith('hcv-')) {
            setEditingEvent(null);
            return; // Do not save virtual events
        }
        onSaveEvent(updatedEvent);
        setEditingEvent(null);
    }
    
    const renderTimelineEventDetails = (event: MedicalEvent) => {
        if (event.type === MedicalEventType.OPPORTUNISTIC_INFECTION) {
            const infectionsList = event.details.infections || [];
            const otherInfection = event.details['การติดเชื้ออื่นๆ'] || '';
            let fullInfectionList = [...infectionsList];
            if (otherInfection) fullInfectionList.push(otherInfection);

            // Handle old data format for display
            if (fullInfectionList.length === 0 && event.details.โรค) {
                fullInfectionList.push(event.details.โรค);
            }

            if (fullInfectionList.length > 0) {
                 return <p className="whitespace-pre-line"><span className="font-medium text-gray-800">การติดเชื้อ:</span> {fullInfectionList.join(', ')}</p>;
            }
        }
        
        // Default rendering for other event types
        return Object.entries(event.details).map(([key, value]) => {
            if (key === 'infections' || key === 'การติดเชื้ออื่นๆ' || key === 'อื่นๆ') return null; // Already handled for OI
            if (value === true) {
                return <p key={key}><span className="font-medium text-gray-800">{key}</span></p>;
            }
            if (value) {
                 return <p key={key} className="whitespace-pre-line"><span className="font-medium text-gray-800">{key}:</span> {String(value)}</p>;
            }
            return null;
        });
    }


    const firstDiagnosisDate = getFirstEventDate(patient.medicalHistory, MedicalEventType.DIAGNOSIS);
    const firstArvDate = getFirstEventDate(patient.medicalHistory, MedicalEventType.ART_START);
    const lastCd4 = getLatestLabMetric(patient, 'cd4');
    const lastHivVl = getLatestLabMetric(patient, 'hivVl');
    const currentArv = getCurrentArv(patient.medicalHistory);

    const handleExportTimelinePdf = async () => {
        if (isExportingPdf) return;
        setPdfFeedback(null);
        setIsExportingPdf(true);
        try {
            if (document.fonts?.ready) {
                await document.fonts.ready;
            }
            setFontReadyTick((t) => t + 1);
            await new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            );

            const container = pdfPagesContainerRef.current;
            if (!container) {
                throw new Error('ไม่พบส่วนสำหรับสร้างไฟล์ PDF');
            }

            const pageNodes: HTMLElement[] = Array.from(
                container.querySelectorAll<HTMLElement>('[data-timeline-pdf-page]')
            );
            if (pageNodes.length === 0) {
                throw new Error('ไม่มีข้อมูลสำหรับสร้างไฟล์ PDF');
            }

            const pdf = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: 'a4',
            });

            const pageWidthMm = 210;
            const pageHeightMm = 297;
            const marginMm = 7;
            const maxRenderWidthMm = pageWidthMm - marginMm * 2;
            const maxRenderHeightMm = pageHeightMm - marginMm * 2;

            for (let i = 0; i < pageNodes.length; i += 1) {
                const canvas = await html2canvas(pageNodes[i], {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: '#ffffff',
                    logging: false,
                });

                const imgData = canvas.toDataURL('image/png');
                const scale = Math.min(
                    maxRenderWidthMm / canvas.width,
                    maxRenderHeightMm / canvas.height
                );
                const renderWidth = canvas.width * scale;
                const renderHeight = canvas.height * scale;
                const offsetX = (pageWidthMm - renderWidth) / 2;

                if (i > 0) {
                    pdf.addPage('a4', 'portrait');
                }
                pdf.addImage(imgData, 'PNG', offsetX, marginMm, renderWidth, renderHeight);
            }

            const safeHn = (patient.hn || String(patient.id)).replace(/[^a-zA-Z0-9_-]/g, '_');
            pdf.save(`HIV_Treatment_HN_${safeHn}.pdf`);
            setPdfFeedback({
                type: 'success',
                message: 'สร้างไฟล์ PDF สรุปการรักษาเรียบร้อยแล้ว',
            });
        } catch (error) {
            console.error('Failed to export HIV Treatment Timeline PDF:', error);
            setPdfFeedback({
                type: 'error',
                message: 'ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง',
            });
        } finally {
            setIsExportingPdf(false);
        }
    };

    const patientFullName =
        [patient.title, patient.firstName, patient.lastName].filter(Boolean).join(' ') || '-';
    const patientAge = calculateAge(patient.dob);
    const patientAgeText = typeof patientAge === 'number' ? `${patientAge} ปี` : '-';
    const patientSexAndAge = `${patient.sex || '-'} / ${patientAgeText}`;
    const patientStatus = calculatePatientStatus(patient) || patient.status || '-';
    const patientCidFormatted = formatThaiCitizenId(patient.cid) || '-';
    const patientPhoneFormatted = formatThaiPhoneNumber(patient.phone) || '-';
    const patientDobFormatted = patient.dob ? formatThaiDateBE(patient.dob) : '-';
    const patientNextApptFormatted = patient.nextAppointmentDate
        ? formatThaiDateBE(patient.nextAppointmentDate)
        : '-';
    const patientUnderlyingText =
        patient.underlyingDiseases && patient.underlyingDiseases.length > 0
            ? patient.underlyingDiseases.join(', ')
            : 'ไม่มี';
    const printDateText = formatThaiDateBE(toLocalISOString(new Date()));
    const tptSummaryText = latestTptEvent
        ? `${latestTptEvent.details['สูตร TPT']} (${formatThaiDateBE(latestTptEvent.date)})`
        : '-';

    const handlePrint = () => {
        window.print();
    };

    useEffect(() => {
        return () => {
            if (copyTimeoutRef.current !== null) {
                window.clearTimeout(copyTimeoutRef.current);
            }
        };
    }, []);

    const buildTimelinePlainText = () => {
        const lastCd4Text = lastCd4
            ? `${lastCd4.value}${lastCd4.percent ? ` (${lastCd4.percent}%)` : ''} [${formatThaiDateBE(lastCd4.date)}]`
            : '-';
        const lastVlText = lastHivVl
            ? `${lastHivVl.value} [${formatThaiDateBE(lastHivVl.date)}]`
            : '-';

        const headerLines = [
            'สรุปประวัติการรักษาผู้ป่วย (HIV Treatment Summary)',
            `วันที่: ${printDateText}`,
            '',
            `ชื่อ-สกุล: ${patientFullName}`,
            `HN: ${patient.hn || '-'} | เลขบัตรประชาชน: ${patientCidFormatted} | NAP ID: ${patient.napId || '-'}`,
            `เพศ / อายุ: ${patientSexAndAge} | วันเกิด: ${patientDobFormatted}`,
            `เบอร์โทรศัพท์: ${patientPhoneFormatted} | สิทธิการรักษา: ${patient.healthcareScheme || '-'}`,
            `วันนัดถัดไป / สถานะ: ${patientNextApptFormatted} (${patientStatus})`,
            `โรคประจำตัว: ${patientUnderlyingText}`,
            '',
            'ข้อมูลสำคัญทางคลินิก',
            `- ทราบผลตรวจครั้งแรก: ${firstDiagnosisDate}`,
            `- เริ่มยา ARV ครั้งแรก: ${firstArvDate}`,
            `- สูตรยา ARV ปัจจุบัน: ${currentArv}`,
            `- Last CD4: ${lastCd4Text}`,
            `- Last HIV VL: ${lastVlText}`,
            `- TPT: ${tptSummaryText}`,
            '',
            'ประวัติการรักษา (เรียงตามวันที่)',
        ];

        const timelineLines =
            chronologicalSummaryRows.length > 0
                ? chronologicalSummaryRows.flatMap((row) => {
                      const detail = (row.summary || '').replace(/\s*•\s*/g, ' | ').trim();
                      if (detail && detail !== '-') {
                          return [`${row.dateText} - ${row.title}`, `  ${detail}`];
                      }
                      return [`${row.dateText} - ${row.title}`];
                  })
                : ['- ไม่มีข้อมูลประวัติการรักษา'];

        return [...headerLines, ...timelineLines].join('\n');
    };

    const escapeHtmlText = (value: string) =>
        value
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

    const copyUtf8TextToClipboard = async (text: string, sourceTextarea?: HTMLTextAreaElement | null): Promise<boolean> => {
        const normalizedText = text.replace(/\r\n/g, '\n');
        const htmlPayload = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><pre style="font-family: Sarabun, sans-serif; white-space: pre-wrap;">${escapeHtmlText(normalizedText)}</pre></body></html>`;

        // 1. Try ClipboardItem with explicit UTF-8 plain text + HTML
        try {
            if (
                navigator.clipboard &&
                typeof navigator.clipboard.write === 'function' &&
                typeof ClipboardItem !== 'undefined' &&
                window.isSecureContext
            ) {
                const item = new ClipboardItem({
                    'text/plain': new Blob([normalizedText], { type: 'text/plain;charset=utf-8' }),
                    'text/html': new Blob([htmlPayload], { type: 'text/html;charset=utf-8' }),
                });
                await navigator.clipboard.write([item]);
                return true;
            }
        } catch {
            // Fall through to writeText
        }

        // 2. Try standard writeText (UTF-16/UTF-8)
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
                await navigator.clipboard.writeText(normalizedText);
                return true;
            }
        } catch {
            // Fall through to execCommand fallback
        }

        // 3. Fallback: execCommand('copy') with explicit copy event UTF-8 payloads
        let tempTextarea: HTMLTextAreaElement | null = null;
        const onCopy = (e: ClipboardEvent) => {
            if (e.clipboardData) {
                e.clipboardData.setData('text/plain', normalizedText);
                e.clipboardData.setData('text/html', htmlPayload);
                e.preventDefault();
            }
        };

        try {
            document.addEventListener('copy', onCopy, true);
            const target = sourceTextarea ?? (() => {
                tempTextarea = document.createElement('textarea');
                tempTextarea.value = normalizedText;
                tempTextarea.lang = 'th';
                tempTextarea.dir = 'ltr';
                tempTextarea.style.position = 'fixed';
                tempTextarea.style.top = '0';
                tempTextarea.style.left = '0';
                tempTextarea.style.width = '1px';
                tempTextarea.style.height = '1px';
                tempTextarea.style.opacity = '0.01';
                tempTextarea.style.pointerEvents = 'none';
                document.body.appendChild(tempTextarea);
                return tempTextarea;
            })();

            target.focus();
            target.select();
            target.setSelectionRange(0, normalizedText.length);
            return document.execCommand('copy');
        } catch {
            return false;
        } finally {
            document.removeEventListener('copy', onCopy, true);
            if (tempTextarea && tempTextarea.parentNode) {
                tempTextarea.parentNode.removeChild(tempTextarea);
            }
        }
    };

    const handleCopyTimelineText = async () => {
        const text = buildTimelinePlainText();
        setCopyPreviewText(text);
        const copied = await copyUtf8TextToClipboard(text);

        if (copied) {
            setCopiedTimeline(true);
            setPdfFeedback({
                type: 'success',
                message: 'คัดลอกประวัติการรักษาเป็นข้อความเรียบร้อยแล้ว',
            });
            if (copyTimeoutRef.current !== null) {
                window.clearTimeout(copyTimeoutRef.current);
            }
            copyTimeoutRef.current = window.setTimeout(() => {
                setCopiedTimeline(false);
                copyTimeoutRef.current = null;
            }, 2000);
        } else {
            setCopyPreviewOpen(true);
            setPdfFeedback({
                type: 'error',
                message: 'ไม่สามารถคัดลอกอัตโนมัติได้ กรุณากด Ctrl+C / Cmd+C จากหน้าต่างข้อความ',
            });
        }
    };

    const handleCopyFromModal = async () => {
        const text = copyPreviewText || buildTimelinePlainText();
        const copied = await copyUtf8TextToClipboard(text, copyPreviewTextareaRef.current);
        if (copied) {
            setCopiedTimeline(true);
            setPdfFeedback({
                type: 'success',
                message: 'คัดลอกประวัติการรักษาเป็นข้อความเรียบร้อยแล้ว',
            });
            if (copyTimeoutRef.current !== null) {
                window.clearTimeout(copyTimeoutRef.current);
            }
            copyTimeoutRef.current = window.setTimeout(() => {
                setCopiedTimeline(false);
                copyTimeoutRef.current = null;
            }, 2000);
        } else if (copyPreviewTextareaRef.current) {
            copyPreviewTextareaRef.current.focus();
            copyPreviewTextareaRef.current.select();
        }
    };

    const renderPrintTopSection = (pageIdx: number, totalPages: number, includeSnapshot: boolean) => (
        <>
            {/* Document Header */}
            <div className="flex items-start justify-between border-b-2 border-slate-800 pb-1.5 mb-2.5">
                <div>
                    <h1 className="text-base font-bold text-slate-900 leading-relaxed">
                        สรุปประวัติการรักษาผู้ป่วย (HIV Treatment Summary)
                    </h1>
                    <p className="text-[11px] text-slate-600 leading-normal">
                        ID Clinic Manager — คลินิกผู้ป่วยนอก
                    </p>
                </div>
                <div className="text-right text-[11px] text-slate-600 leading-snug">
                    <div>วันที่พิมพ์: {printDateText}</div>
                    <div className="font-semibold text-slate-800">
                        หน้า {pageIdx + 1} / {totalPages}
                    </div>
                </div>
            </div>

            {/* Patient Info Header */}
            <div className="mb-2.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-[10.5px] text-slate-800 leading-snug">
                <div className="grid grid-cols-3 gap-x-4 gap-y-1">
                    <div className="col-span-2 break-words py-0.5 leading-normal">
                        <span className="font-semibold text-slate-600">ชื่อ-สกุล: </span>
                        <span className="font-bold text-slate-950 text-xs leading-relaxed">{patientFullName}</span>
                    </div>
                    <div className="py-0.5 leading-normal">
                        <span className="font-semibold text-slate-600">HN: </span>
                        <span className="font-bold text-slate-950 tabular-nums">{patient.hn || '-'}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">เลขบัตรประชาชน: </span>
                        <span className="font-semibold text-slate-900 tabular-nums">{patientCidFormatted}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">NAP ID: </span>
                        <span className="font-medium text-slate-900 tabular-nums">{patient.napId || '-'}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">เพศ / อายุ: </span>
                        <span className="font-medium text-slate-900">{patientSexAndAge}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">วันเกิด: </span>
                        <span className="font-medium text-slate-900 tabular-nums">{patientDobFormatted}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">เบอร์โทรศัพท์: </span>
                        <span className="font-medium text-slate-900 tabular-nums">{patientPhoneFormatted}</span>
                    </div>
                    <div className="break-words">
                        <span className="font-semibold text-slate-600">สิทธิการรักษา: </span>
                        <span className="font-medium text-slate-900">{patient.healthcareScheme || '-'}</span>
                    </div>
                    <div className="col-span-3 border-t border-slate-200 pt-1 mt-0.5 flex flex-wrap gap-x-5 gap-y-1">
                        <span>
                            <span className="font-semibold text-slate-600">วันนัดถัดไป / สถานะ: </span>
                            <span className="font-medium text-slate-900 tabular-nums">
                                {patientNextApptFormatted} ({patientStatus})
                            </span>
                        </span>
                        <span className="break-words">
                            <span className="font-semibold text-slate-600">โรคประจำตัว: </span>
                            <span className="font-medium text-slate-900">{patientUnderlyingText}</span>
                        </span>
                    </div>
                </div>
            </div>

            {/* Clinical Snapshot on Page 1 */}
            {includeSnapshot && (
                <div className="mb-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-1.5 text-[10.5px] text-slate-800 leading-snug grid grid-cols-3 gap-x-4 gap-y-1">
                    <div>
                        <span className="font-semibold text-slate-600">ทราบผลตรวจครั้งแรก: </span>
                        <span className="font-bold text-slate-900 tabular-nums">{firstDiagnosisDate}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">เริ่มยา ARV ครั้งแรก: </span>
                        <span className="font-bold text-slate-900 tabular-nums">{firstArvDate}</span>
                    </div>
                    <div className="break-words">
                        <span className="font-semibold text-slate-600">สูตรยา ARV ปัจจุบัน: </span>
                        <span className="font-bold text-emerald-800">{currentArv}</span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">Last CD4: </span>
                        <span className="font-bold text-slate-900 tabular-nums">
                            {lastCd4
                                ? `${lastCd4.value}${lastCd4.percent ? ` (${lastCd4.percent}%)` : ''} [${formatThaiDateBE(lastCd4.date)}]`
                                : '-'}
                        </span>
                    </div>
                    <div>
                        <span className="font-semibold text-slate-600">Last HIV VL: </span>
                        <span className="font-bold text-slate-900 tabular-nums">
                            {lastHivVl
                                ? `${lastHivVl.value} [${formatThaiDateBE(lastHivVl.date)}]`
                                : '-'}
                        </span>
                    </div>
                    <div className="break-words">
                        <span className="font-semibold text-slate-600">TPT: </span>
                        <span className="font-bold text-slate-900">{tptSummaryText}</span>
                    </div>
                </div>
            )}
        </>
    );

    const renderSummaryTableHeadRow = () => (
        <tr className="bg-slate-200 text-slate-900">
            <th className="w-[80px] border border-slate-300 px-1.5 py-1 text-left font-bold">
                วันที่
            </th>
            <th className="w-[106px] border border-slate-300 px-1.5 py-1 text-left font-bold">
                รายการ
            </th>
            <th className="border border-slate-300 px-2 py-1 text-left font-bold">
                ผลตรวจ / รายละเอียดการรักษา
            </th>
        </tr>
    );

    const renderSummaryTableRowCells = (row: (typeof chronologicalSummaryRows)[number]) => (
        <>
            <td className="border border-slate-300 px-1.5 py-1 font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top leading-snug">
                {row.dateText}
            </td>
            <td className="border border-slate-300 px-1.5 py-1 font-semibold text-slate-800 leading-snug align-top break-words">
                {row.title}
            </td>
            <td className="border border-slate-300 px-2 py-1 text-slate-800 leading-snug align-top break-words">
                {row.summary}
            </td>
        </>
    );

    const renderTimelinePrintPages = (forPdfCapture: boolean) => {
        const pagesToRender = forPdfCapture ? pdfPages : printPages;
        return (
            <div className={forPdfCapture ? 'space-y-6 bg-white' : 'space-y-0 bg-white'}>
                {pagesToRender.map((pageRows, pageIdx) => (
                    <section
                        key={`timeline-pdf-page-${pageIdx}`}
                        data-timeline-pdf-page={forPdfCapture ? 'true' : undefined}
                        className={`bg-white text-slate-900 break-inside-avoid ${
                            forPdfCapture
                                ? 'w-[794px] p-4 border border-slate-200'
                                : 'w-full break-after-page last:break-after-auto'
                        }`}
                    >
                        {renderPrintTopSection(pageIdx, pagesToRender.length, pageIdx === 0)}

                        {/* Line-by-line Chronological Summary Table */}
                        <table className="w-full border-collapse text-[10.5px]">
                            <thead>{renderSummaryTableHeadRow()}</thead>
                            <tbody>
                                {pageRows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={3}
                                            className="border border-slate-300 px-3 py-6 text-center text-slate-500"
                                        >
                                            ยังไม่มีประวัติการรักษา
                                        </td>
                                    </tr>
                                ) : (
                                    pageRows.map((row, rowIdx) => (
                                        <tr
                                            key={`pdf-row-${pageIdx}-${row.id}`}
                                            className={rowIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                                        >
                                            {renderSummaryTableRowCells(row)}
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </section>
                ))}
            </div>
        );
    };

    return (
        <div>
            <div className="print:hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Combined First Diagnosis Date & First ARV Date */}
                <div className="bg-white p-5 rounded-lg shadow-sm flex flex-col justify-between">
                    <div className="space-y-2.5">
                        <div>
                            <p className="text-xs text-gray-500">วันที่ทราบผลตรวจครั้งแรก</p>
                            <p className="text-base font-bold text-green-600 mt-0.5">{firstDiagnosisDate}</p>
                        </div>
                        <div className="pt-2 border-t border-gray-100">
                            <p className="text-xs text-gray-500">วันที่ได้รับยา ARV ครั้งแรก</p>
                            <p className="text-base font-bold text-green-600 mt-0.5">{firstArvDate}</p>
                        </div>
                    </div>
                </div>

                {/* 2. Combined Last CD4 & Last HIV VL */}
                <div className="bg-white p-5 rounded-lg shadow-sm flex flex-col justify-between">
                    <div className="space-y-2.5">
                        <div>
                            <p className="text-xs text-gray-500">
                                Last CD4{lastCd4 ? ` วันที่ ${formatThaiDateBE(lastCd4.date)}` : ''}
                            </p>
                            <p className={`text-base font-bold mt-0.5 tabular-nums ${lastCd4 ? getLabMetricColorClass('cd4', lastCd4.value) : 'text-gray-400'}`}>
                                {lastCd4
                                    ? `${lastCd4.value}${lastCd4.percent ? `(${lastCd4.percent}%)` : ''}`
                                    : '-'}
                            </p>
                        </div>
                        <div className="pt-2 border-t border-gray-100">
                            <p className="text-xs text-gray-500">
                                Last HIV VL{lastHivVl ? ` วันที่ ${formatThaiDateBE(lastHivVl.date)}` : ''}
                            </p>
                            <p
                                className={`text-base font-bold mt-0.5 leading-snug break-words tabular-nums ${lastHivVl ? getLabMetricColorClass('hivVl', lastHivVl.value) : 'text-gray-400'}`}
                                title={lastHivVl?.value || '-'}
                            >
                                {lastHivVl ? lastHivVl.value : '-'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* 3. Current ARV */}
                <div className="bg-white p-5 rounded-lg shadow-sm flex flex-col justify-between">
                    <div>
                        <p className="text-sm text-gray-500">สูตรยา ARV ปัจจุบัน</p>
                        <p className="text-xl font-bold text-green-600 mt-2 leading-snug break-words" title={currentArv}>
                            {currentArv}
                        </p>
                    </div>
                </div>

                {/* 4. TPT */}
                <div className="bg-white p-5 rounded-lg shadow-sm flex flex-col justify-between">
                    <div>
                        <p className="text-sm text-gray-500">TPT</p>
                        <p
                            className="text-xl font-bold text-green-600 mt-2 leading-snug break-words"
                            title={latestTptEvent ? `${latestTptEvent.details['สูตร TPT']} (${formatThaiDateBE(latestTptEvent.date)})` : '-'}
                        >
                            {latestTptEvent
                                ? `${latestTptEvent.details['สูตร TPT']} (${formatThaiDateBE(latestTptEvent.date)})`
                                : '-'}
                        </p>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-8">
                {/* Left Column: Add Event Form + Text Import */}
                <div>
                     <AddEventForm 
                        onSave={onSaveEvent} 
                        patientHistory={patient.medicalHistory} 
                        onEditDiagnosis={handleEditEvent}
                    />
                    <HivTextImportPanel
                        patientHistory={patient.medicalHistory}
                        existingLastRegimen={currentArv}
                        onSaveEventsBatch={handleSaveBatchFallback}
                    />
                </div>

                {/* Right Column: Timeline */}
                <div className="bg-white p-6 rounded-lg shadow-sm border">
                     <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <h3 className="text-xl font-semibold text-gray-800">Timeline การรักษา</h3>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleExportTimelinePdf}
                                disabled={isExportingPdf}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-60 disabled:cursor-wait transition-colors"
                            >
                                <DownloadIcon className="w-3.5 h-3.5" />
                                <SwapLabel
                                    text={isExportingPdf ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}
                                    reserveLabels={['กำลังสร้าง PDF...', 'บันทึก PDF']}
                                />
                            </button>
                            <button
                                type="button"
                                onClick={handlePrint}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#1F8F66] border border-[#1F8F66] rounded-lg hover:bg-[#187553] hover:border-[#187553] whitespace-nowrap transition-colors"
                            >
                                <PrinterIcon className="w-3.5 h-3.5" />
                                <span>พิมพ์</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleCopyTimelineText}
                                title={copiedTimeline ? 'คัดลอกแล้ว' : 'คัดลอกประวัติการรักษาเป็นข้อความ'}
                                aria-label={copiedTimeline ? 'คัดลอกแล้ว' : 'คัดลอกประวัติการรักษาเป็นข้อความ'}
                                className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition-colors ${
                                    copiedTimeline
                                        ? 'text-emerald-700 bg-emerald-100 border-emerald-400'
                                        : 'text-[#0E9A6A] bg-emerald-50 border-emerald-300 hover:bg-emerald-100 hover:border-emerald-400'
                                }`}
                            >
                                {copiedTimeline ? (
                                    <CheckIcon className="w-4 h-4" />
                                ) : (
                                    <CopyIcon className="w-4 h-4" />
                                )}
                            </button>
                        </div>
                     </div>

                     {pdfFeedback && (
                        <div
                            className={`mb-4 px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                pdfFeedback.type === 'success'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-rose-50 border-rose-200 text-rose-800'
                            }`}
                        >
                            <span>{pdfFeedback.message}</span>
                            <div className="flex items-center gap-3 shrink-0">
                                {copyPreviewText && pdfFeedback.message.includes('คัดลอก') && (
                                    <button
                                        type="button"
                                        onClick={() => setCopyPreviewOpen(true)}
                                        className="font-semibold underline hover:opacity-80"
                                    >
                                        ดูข้อความ / คัดลอกเอง
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setPdfFeedback(null)}
                                    className="font-semibold hover:underline shrink-0"
                                >
                                    ปิด
                                </button>
                            </div>
                        </div>
                     )}

                    {sortedHistory.length > 0 ? (
                        <div className="relative pl-5 max-h-[800px] overflow-y-auto pr-2">
                            <div className="absolute left-5 top-0 h-full w-0.5 bg-gray-200" aria-hidden="true"></div>
                            <div className="space-y-8">
                                {sortedHistory.map((event) => {
                                    const isVirtualEvent = event.id.startsWith('hbv-') || event.id.startsWith('hcv-');
                                    return (
                                        <div key={event.id} className="relative flex items-start group">
                                            <div className="absolute top-0 -left-5 z-10">
                                                 <TimelineIcon type={event.type} />
                                            </div>
                                            <div className="ml-8 flex-grow bg-white p-4 rounded-lg border border-gray-200">
                                                <div className="flex justify-between items-center">
                                                    <h3 className="font-semibold text-gray-900 text-md">{event.title}</h3>
                                                    <div className="flex items-center text-sm text-gray-500">
                                                        <span>{formatThaiDateBE(event.date)}</span>
                                                        {/* Allow deleting everything, including virtual events */}
                                                        {!isVirtualEvent && (
                                                            <button 
                                                                type="button"
                                                                onClick={() => handleEditEvent(event)} 
                                                                className="ml-3 p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors" 
                                                                aria-label={`Edit event ${event.title}`}
                                                            >
                                                                <EditIcon />
                                                            </button>
                                                        )}
                                                        <button 
                                                            type="button"
                                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDeleteEvent(event.id); }} 
                                                            className="ml-1 p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors relative z-20"
                                                            aria-label={`Delete event ${event.title}`}
                                                            title="ลบข้อมูล"
                                                        >
                                                            <TrashIcon className="h-4 w-4 pointer-events-none" />
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="text-sm text-gray-600 mt-2 space-y-1">
                                                   {renderTimelineEventDetails(event)}
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="text-center py-10">
                            <p className="text-gray-500">ยังไม่มีประวัติการรักษา</p>
                        </div>
                    )}
                </div>
            </div>

            <EditEventModal
                isOpen={!!editingEvent}
                event={editingEvent}
                onClose={() => setEditingEvent(null)}
                onSave={handleSaveModal}
            />
            </div>

            {/* Invisible Off-screen Measurer for Automatic Row-Height Pagination */}
            <div
                className="fixed -left-[12000px] top-0 w-[744px] invisible pointer-events-none bg-white print:hidden"
                aria-hidden="true"
            >
                <div ref={measurePage1HeaderRef} className="flow-root">
                    {renderPrintTopSection(0, 1, true)}
                </div>
                <div ref={measureNextHeaderRef} className="flow-root">
                    {renderPrintTopSection(1, 2, false)}
                </div>
                <table className="w-full border-collapse text-[10.5px]">
                    <thead ref={measureTheadRef}>{renderSummaryTableHeadRow()}</thead>
                    <tbody>
                        {chronologicalSummaryRows.map((row, rowIdx) => (
                            <tr
                                key={`measure-row-${row.id}`}
                                ref={(el) => {
                                    measureRowRefs.current[row.id] = el;
                                }}
                                className={rowIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                            >
                                {renderSummaryTableRowCells(row)}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {copyPreviewOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-[110] flex items-center justify-center p-4 print:hidden"
                    onClick={() => setCopyPreviewOpen(false)}
                >
                    <div
                        className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                            <div>
                                <h4 className="font-semibold text-slate-800">ข้อความประวัติการรักษา (UTF-8)</h4>
                                <p className="text-xs text-slate-500">คัดลอกเมื่อตั้งค่าแป้นพิมพ์ภาษาไทย และวางในโปรแกรมตอนแป้นพิมพ์ภาษาไทย</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setCopyPreviewOpen(false)}
                                className="text-slate-400 hover:text-slate-600 text-xl leading-none px-1"
                                aria-label="ปิด"
                            >
                                &times;
                            </button>
                        </div>
                        <div className="p-4 flex-1 overflow-hidden">
                            <textarea
                                ref={copyPreviewTextareaRef}
                                value={copyPreviewText}
                                readOnly
                                lang="th"
                                dir="ltr"
                                onFocus={(e) => e.currentTarget.select()}
                                className="w-full h-[55vh] min-h-[260px] p-3 text-xs sm:text-sm leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-sans resize-none"
                            />
                        </div>
                        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50/70">
                            <button
                                type="button"
                                onClick={() => setCopyPreviewOpen(false)}
                                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                            >
                                ปิด
                            </button>
                            <button
                                type="button"
                                onClick={handleCopyFromModal}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                            >
                                {copiedTimeline ? <CheckIcon className="w-3.5 h-3.5" /> : <CopyIcon className="w-3.5 h-3.5" />}
                                {copiedTimeline ? 'คัดลอกแล้ว' : 'คัดลอกข้อความ'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Native Browser Print View (hidden on screen) */}
            <div className="hidden print:block">{renderTimelinePrintPages(false)}</div>

            {/* Off-screen Container for Clean Line-by-Line A4 Portrait PDF Summary */}
            {isExportingPdf && (
                <div
                    ref={pdfPagesContainerRef}
                    className="fixed -left-[12000px] top-0 pointer-events-none bg-white"
                    aria-hidden="true"
                >
                    {renderTimelinePrintPages(true)}
                </div>
            )}
        </div>
    );
};
