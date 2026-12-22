
import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { getPatients } from '../services/patientService';
import { DownloadIcon, SettingsIcon } from './icons';
import { SquareGridLoader } from './SquareGridLoader';
import { SwapLabel } from './SwapLabel';
import {
    LOADING_ANIMATION_OPTIONS,
    LoadingAnimationOption,
    saveLoadingAnimationPreference,
    syncLoadingAnimationPreference,
    useLoadingAnimationPreference,
} from '../services/loadingPreference';
import {
    UI_THEME_OPTIONS,
    UiThemeOption,
    UiThemeType,
    saveUiThemePreference,
    syncUiThemePreference,
    useUiThemePreference,
} from '../services/uiPreference';
import { calculateAge, determineHbvStatus, determineHcvStatus, normalizeKeyPopulation } from './utils';
import { MedicalEventType, Patient } from '../types';
import { DateInput } from './DateInput';

type SettingsTab = 'EXPORT' | 'PROGRAM';
type ProgramSubTab = 'LOADING' | 'UI';

const UiThemePreview: React.FC<{ theme: UiThemeType; compact?: boolean }> = ({
    theme,
    compact = false,
}) => {
    if (theme === 'neumorphism') {
        return (
            <div
                className={`ui-preview-isolated ui-preview-neu-canvas w-full rounded-xl border border-white/60 text-left select-none ${
                    compact ? 'p-3' : 'p-4'
                }`}
            >
                <div className="ui-preview-neu-card rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="ui-preview-neu-inset w-6 h-6 rounded-lg flex items-center justify-center">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                            </span>
                            <div>
                                <div className="text-[11px] font-bold text-slate-700 leading-tight">
                                    ID Clinic Card
                                </div>
                                <div className="text-[9px] text-slate-500 leading-tight">
                                    Full Neumorphism
                                </div>
                            </div>
                        </div>
                        <span className="ui-preview-neu-btn px-2 py-0.5 rounded-full flex items-center gap-1 text-[9px] font-semibold text-emerald-700">
                            <span>Select</span>
                            <span>▾</span>
                        </span>
                    </div>

                    <div className="ui-preview-neu-inset rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[10px] text-slate-500">ค้นหาชื่อ / HN...</span>
                        <span className="w-2 h-2 rounded-full bg-emerald-500/80" />
                    </div>

                    <div className="ui-preview-neu-btn rounded-full h-3.5 p-[2.5px] relative">
                        <div className="ui-preview-neu-inset rounded-full h-full w-full relative overflow-hidden">
                            <div
                                className="absolute inset-0 pointer-events-none"
                                style={{
                                    backgroundImage:
                                        'repeating-linear-gradient(to right, rgba(100,116,139,0.28) 0px, rgba(100,116,139,0.28) 1px, transparent 1px, transparent 7px)',
                                }}
                            />
                            <div
                                className="h-full w-3/4 rounded-l-full relative overflow-hidden"
                                style={{
                                    background: 'linear-gradient(90deg, #10b981 0%, #059669 100%)',
                                }}
                            >
                                <div
                                    className="absolute inset-0 pointer-events-none"
                                    style={{
                                        backgroundImage:
                                            'repeating-linear-gradient(to right, rgba(255,255,255,0.34) 0px, rgba(255,255,255,0.34) 1px, transparent 1px, transparent 7px)',
                                    }}
                                />
                            </div>
                        </div>
                        <span
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border border-white shadow"
                            style={{ left: '74%' }}
                        />
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                        <span className="ui-preview-neu-btn flex-1 py-1 rounded-lg text-center text-[10px] font-semibold text-slate-600">
                            ยกเลิก
                        </span>
                        <span className="ui-preview-neu-cta flex-1 py-1 rounded-lg text-center text-[10px] font-semibold text-white">
                            บันทึก
                        </span>
                    </div>
                </div>
            </div>
        );
    }

    if (theme === 'glassmorphism') {
        return (
            <div
                className={`ui-preview-isolated ui-preview-glass-canvas w-full rounded-xl border border-teal-900/15 text-left select-none overflow-hidden ${
                    compact ? 'p-3' : 'p-4'
                }`}
            >
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="ui-preview-glass-nav inline-flex items-center gap-1 rounded-full p-0.5">
                            <span className="px-2 py-0.5 rounded-full bg-white text-[9px] font-bold text-teal-950 shadow-sm">
                                Overview
                            </span>
                            <span className="px-1.5 py-0.5 text-[9px] text-white/85">
                                Patients
                            </span>
                        </div>
                        <span className="ui-preview-glass-chip px-2 py-0.5 rounded-full text-[9px] font-semibold text-white">
                            80% Active
                        </span>
                    </div>

                    <div className="ui-preview-glass-frosted rounded-xl p-2 flex items-center justify-between">
                        <div>
                            <div className="text-[9px] text-teal-100/80">Total Cases</div>
                            <div className="text-xs font-bold text-white leading-tight">1,480</div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/30 border border-emerald-300/40 text-[8px] font-semibold text-emerald-100">
                            +8.2%
                        </span>
                    </div>

                    <div className="ui-preview-glass-card rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                                <span className="w-5 h-5 rounded-lg bg-teal-50 border border-teal-200/70 flex items-center justify-center">
                                    <span className="w-2 h-2 rounded-full bg-teal-600" />
                                </span>
                                <span className="text-[10px] font-bold text-slate-800">Glassmorphism</span>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-teal-950 text-[9px] font-semibold text-white">
                                Day
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
                                <div className="w-2/3 bg-teal-600 rounded-full" />
                                <div className="w-1/6 bg-purple-400 rounded-full ml-0.5" />
                            </div>
                            <span className="text-[9px] font-bold text-teal-800">80%</span>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div
            className={`ui-preview-isolated bg-slate-50 w-full rounded-xl border border-slate-200 text-left select-none ${
                compact ? 'p-3' : 'p-4'
            }`}
        >
            <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                        </span>
                        <div>
                            <div className="text-[11px] font-bold text-slate-800 leading-tight">
                                ID Clinic Card
                            </div>
                            <div className="text-[9px] text-slate-500 leading-tight">
                                Original Flat
                            </div>
                        </div>
                    </div>
                    <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-bold text-emerald-700">
                        +
                    </span>
                </div>

                <div className="bg-white border border-slate-300 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">ค้นหาชื่อ / HN...</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500/70" />
                </div>

                <div className="bg-slate-100 rounded-full h-2 overflow-hidden flex items-center">
                    <div className="h-full w-3/4 rounded-full bg-emerald-600" />
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                    <span className="flex-1 py-1 rounded-md bg-gray-100 border border-gray-200 text-center text-[10px] font-semibold text-gray-700">
                        ยกเลิก
                    </span>
                    <span className="flex-1 py-1 rounded-md bg-emerald-600 text-center text-[10px] font-semibold text-white">
                        บันทึก
                    </span>
                </div>
            </div>
        </div>
    );
};

export const Settings: React.FC = () => {
    const [activeTab, setActiveTab] = useState<SettingsTab>('EXPORT');
    const [programSubTab, setProgramSubTab] = useState<ProgramSubTab>('LOADING');
    const [loadingAnimation] = useLoadingAnimationPreference();
    const [uiTheme] = useUiThemePreference();
    const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [uiSaveStatus, setUiSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [pendingOption, setPendingOption] = useState<LoadingAnimationOption | null>(null);
    const [pendingUiOption, setPendingUiOption] = useState<UiThemeOption | null>(null);
    const [isConfirmingSave, setIsConfirmingSave] = useState(false);
    const [isConfirmingUiSave, setIsConfirmingUiSave] = useState(false);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [loadingType, setLoadingType] = useState<string | null>(null);

    useEffect(() => {
        if (activeTab === 'PROGRAM') {
            void syncLoadingAnimationPreference();
            void syncUiThemePreference();
        }
    }, [activeTab]);

    useEffect(() => {
        if (!pendingOption && !pendingUiOption) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (pendingOption && !isConfirmingSave) {
                    setPendingOption(null);
                }
                if (pendingUiOption && !isConfirmingUiSave) {
                    setPendingUiOption(null);
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [pendingOption, pendingUiOption, isConfirmingSave, isConfirmingUiSave]);

    const handleConfirmLoadingAnimation = async () => {
        if (!pendingOption || isConfirmingSave) return;
        setIsConfirmingSave(true);
        setSaveStatus('saving');
        try {
            const ok = await saveLoadingAnimationPreference(pendingOption.id);
            setSaveStatus(ok ? 'saved' : 'error');
            setPendingOption(null);
        } finally {
            setIsConfirmingSave(false);
        }
    };

    const handleConfirmUiTheme = async () => {
        if (!pendingUiOption || isConfirmingUiSave) return;
        setIsConfirmingUiSave(true);
        setUiSaveStatus('saving');
        try {
            const ok = await saveUiThemePreference(pendingUiOption.id);
            setUiSaveStatus(ok ? 'saved' : 'error');
            setPendingUiOption(null);
        } finally {
            setIsConfirmingUiSave(false);
        }
    };

    const handleExport = async (type: string = 'ALL') => {
        setLoadingType(type);
        try {
            const allPatients = await getPatients();
            let patients: Patient[] = allPatients;

            // Filter based on Type
            switch (type) {
                case 'HIV':
                     patients = allPatients.filter(p => p.medicalHistory.some(e => e.type === MedicalEventType.DIAGNOSIS));
                     break;
                case 'HBV':
                     patients = allPatients.filter(p => determineHbvStatus(p).text === 'เป็น HBV');
                     break;
                case 'HCV':
                     patients = allPatients.filter(p => {
                         const s = determineHcvStatus(p).text;
                         return s !== 'ไม่เป็น HCV' && s !== 'ไม่มีข้อมูล';
                     });
                     break;
                case 'TPT':
                     patients = allPatients.filter(p => p.medicalHistory.some(e => e.type === MedicalEventType.PROPHYLAXIS && e.details.TPT));
                     break;
                case 'STD':
                     patients = allPatients.filter(p => p.stdInfo && p.stdInfo.records && p.stdInfo.records.length > 0);
                     break;
                case 'PrEP':
                     patients = allPatients.filter(p => p.prepInfo && p.prepInfo.records && p.prepInfo.records.length > 0);
                     break;
                case 'PEP':
                     patients = allPatients.filter(p => p.pepInfo && p.pepInfo.records && p.pepInfo.records.length > 0);
                     break;
                default:
                     // ALL - No filtering
                     break;
            }

            if (patients.length === 0) {
                alert('ไม่พบข้อมูลผู้ป่วยตามเงื่อนไขที่เลือก');
                setLoadingType(null);
                return;
            }

            const wb = XLSX.utils.book_new();

            // Helper: Check if date is in range
            const isInRange = (dateStr?: string) => {
                if (!dateStr) return false;
                if (!startDate && !endDate) return true;
                const d = new Date(dateStr).getTime();
                const start = startDate ? new Date(startDate).getTime() : -Infinity;
                const end = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;
                return d >= start && d <= end;
            };

            // Helper: Safe string
            const safeStr = (val: any) => (val === null || val === undefined) ? '' : String(val);

            // =========================================
            // Sheet 1: Patients List
            // =========================================
            const patientRows = patients.map(p => {
                // 1. Latest ARV Regimen
                const arvEvents = p.medicalHistory
                    .filter(e => e.type === MedicalEventType.ART_START || e.type === MedicalEventType.ART_CHANGE)
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                const latestArv = arvEvents.length > 0 
                    ? (arvEvents[0].details['เป็น'] || arvEvents[0].details['สูตรยา'] || '') 
                    : '';

                // 2. Hepatitis Status
                const hbvStatus = determineHbvStatus(p).text;
                const hcvStatus = determineHcvStatus(p).text;

                // 3. TPT History
                const tptEvents = p.medicalHistory
                    .filter(e => e.type === MedicalEventType.PROPHYLAXIS && e.details.TPT)
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                const tptStatus = tptEvents.length > 0 
                    ? `Received: ${tptEvents[0].details['สูตร TPT'] || 'Unspecified'} (${tptEvents[0].date.split('T')[0]})` 
                    : 'Never';

                // 4. STD History
                const uniqueStds = Array.from(new Set(p.stdInfo?.records?.flatMap(r => r.diseases) || [])).join(', ');

                // 5. PrEP Status
                const prepRecords = p.prepInfo?.records || [];
                const activePrep = prepRecords.some(r => !r.dateStop);
                const prepStatus = activePrep ? 'Active' : (prepRecords.length > 0 ? 'Past History' : 'Never');

                // 6. PEP Status
                const pepRecords = p.pepInfo?.records || [];
                const pepStatusStr = pepRecords.length > 0 ? `Yes (${pepRecords.length} times)` : 'Never';

                // 7. Pregnancy Status
                const activePreg = p.pregnancies?.find(r => !r.endDate);
                const pregStatus = activePreg 
                    ? `Pregnant (GA: ${activePreg.ga})` 
                    : (p.pregnancies && p.pregnancies.length > 0 ? 'Past History' : 'No');

                return {
                    ID: p.id,
                    HN: p.hn,
                    NAP_ID: safeStr(p.napId),
                    Title: safeStr(p.title),
                    FirstName: safeStr(p.firstName),
                    LastName: safeStr(p.lastName),
                    FullName: `${safeStr(p.title)}${safeStr(p.firstName)} ${safeStr(p.lastName)}`,
                    DOB: safeStr(p.dob),
                    Age: calculateAge(p.dob),
                    Sex: safeStr(p.sex),
                    
                    // --- Clinical Summaries ---
                    Latest_ARV_Regimen: latestArv,
                    HBV_Summary: hbvStatus,
                    HCV_Summary: hcvStatus,
                    TPT_Status: tptStatus,
                    STD_Summary: uniqueStds,
                    PrEP_Status: prepStatus,
                    PEP_Status: pepStatusStr,
                    Pregnancy_Status: pregStatus,
                    // --------------------------

                    Phone: safeStr(p.phone),
                    Status: safeStr(p.status),
                    Risk_Behavior: safeStr(p.riskBehavior),
                    Key_Population: normalizeKeyPopulation(p.keyPopulation, p.sex, p.dob, p.medicalHistory).join(', '),
                    Occupation: safeStr(p.occupation),
                    Address_Detail: safeStr(p.address),
                    Subdistrict: safeStr(p.subdistrict),
                    District: safeStr(p.district),
                    Province: safeStr(p.province),
                    Healthcare_Scheme: safeStr(p.healthcareScheme),
                    Partner_Status: safeStr(p.partnerStatus),
                    Partner_HIV_Status: safeStr(p.partnerHivStatus),
                    Partner_HN: safeStr(p.partnerHn),
                    Registration_Date: safeStr(p.registrationDate),
                    Referral_Type: safeStr(p.referralType),
                    Referred_From: safeStr(p.referredFrom),
                    Referral_Date: safeStr(p.referralDate),
                    Refer_Out_Location: safeStr(p.referOutLocation),
                    Refer_Out_Date: safeStr(p.referOutDate),
                    Death_Date: safeStr(p.deathDate)
                };
            });
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(patientRows), "Patients_List");

            // =========================================
            // Sheets 2+: Details (Filtered by Patients AND Date Range)
            // =========================================
            
            // Medical Events (HIV History)
            const historyRows: any[] = [];
            patients.forEach(p => {
                p.medicalHistory.forEach(e => {
                    if (isInRange(e.date)) {
                        const d = e.details || {};
                        
                        let infections = [];
                        if (Array.isArray(d.infections)) infections.push(...d.infections);
                        if (d['การติดเชื้ออื่นๆ']) infections.push(d['การติดเชื้ออื่นๆ']);
                        if (d['โรค']) infections.push(d['โรค']);

                        historyRows.push({
                            Date: e.date.split('T')[0],
                            HN: p.hn,
                            Patient_Name: `${p.firstName} ${p.lastName}`,
                            Event_Type: e.type,
                            Event_Title: e.title,
                            CD4_Count: safeStr(d['CD4'] || d['Initial CD4 count']),
                            CD4_Percent: safeStr(d['CD4 %'] || d['Initial CD4 %']),
                            Viral_Load: safeStr(d['Viral load']),
                            ARV_Regimen: safeStr(d['สูตรยา'] || d['เป็น']),
                            ARV_Previous: safeStr(d['จาก']),
                            TPT_Received: d['TPT'] ? 'Yes' : '',
                            TPT_Regimen: safeStr(d['สูตร TPT']),
                            PJP_Prophylaxis: d['PJP Prophylaxis'] ? 'Yes' : '',
                            OI_Infections: infections.join(', '),
                            Reason: safeStr(d['เหตุผล'] || d['สาเหตุที่ตรวจพบ']),
                            Other_Details: safeStr(d['รายละเอียด'] || d['อื่นๆ']),
                            Full_JSON: JSON.stringify(d)
                        });
                    }
                });
            });
            if (historyRows.length > 0) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(historyRows), "Medical_Events");
            }

            // Hepatitis Records
            const hepatitisRows: any[] = [];
            patients.forEach(p => {
                // HBV
                p.hbvInfo?.hbsAgTests?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HBV', Test_Type: 'HBsAg', Result: t.result, Regimen: '' }); });
                p.hbvInfo?.viralLoads?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HBV', Test_Type: 'Viral Load', Result: t.result, Regimen: '' }); });
                p.hbvInfo?.ultrasounds?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HBV', Test_Type: 'Ultrasound', Result: t.result, Regimen: '' }); });
                p.hbvInfo?.ctScans?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HBV', Test_Type: 'CT Scan', Result: t.result, Regimen: '' }); });

                // HCV
                p.hcvInfo?.hcvTests?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HCV', Test_Type: t.type, Result: t.result, Regimen: '' }); });
                p.hcvInfo?.preTreatmentVls?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HCV', Test_Type: 'Pre-Treatment VL', Result: t.result, Regimen: '' }); });
                p.hcvInfo?.treatments?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HCV', Test_Type: 'Treatment Start', Result: '', Regimen: t.regimen }); });
                p.hcvInfo?.postTreatmentVls?.forEach(t => { if (isInRange(t.date)) hepatitisRows.push({ Date: t.date.split('T')[0], HN: p.hn, Disease: 'HCV', Test_Type: 'Post-Treatment VL', Result: t.result, Regimen: '' }); });
            });
            if (hepatitisRows.length > 0) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hepatitisRows), "Hepatitis_Records");
            }

            // STD History
            const stdRows: any[] = [];
            patients.forEach(p => {
                p.stdInfo?.records?.forEach(r => {
                    if (isInRange(r.date)) {
                        stdRows.push({
                            Date: r.date,
                            HN: p.hn,
                            Patient_Name: `${p.firstName} ${p.lastName}`,
                            Diseases: r.diseases.join(', ')
                        });
                    }
                });
            });
            if (stdRows.length > 0) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stdRows), "STD_History");
            }

            // Prevention (PrEP & PEP)
            const prevRows: any[] = [];
            patients.forEach(p => {
                p.prepInfo?.records?.forEach(r => {
                    if (isInRange(r.dateStart)) prevRows.push({ Date: r.dateStart, HN: p.hn, Type: 'PrEP', Event: 'Start', Detail: '' });
                    if (r.dateStop && isInRange(r.dateStop)) prevRows.push({ Date: r.dateStop, HN: p.hn, Type: 'PrEP', Event: 'Stop', Detail: '' });
                });
                p.pepInfo?.records?.forEach(r => {
                    if (isInRange(r.date)) prevRows.push({ Date: r.date, HN: p.hn, Type: 'PEP', Event: 'Received', Detail: r.type });
                });
            });
            if (prevRows.length > 0) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prevRows), "Prevention_Records");
            }

            // Pregnancy Records
            const pregRows: any[] = [];
            patients.forEach(p => {
                p.pregnancies?.forEach(r => {
                    if (isInRange(r.gaDate)) {
                        pregRows.push({
                            Visit_Date: r.gaDate,
                            HN: p.hn,
                            GA: r.ga,
                            End_Date: safeStr(r.endDate),
                            End_Reason: safeStr(r.endReason)
                        });
                    }
                });
            });
            if (pregRows.length > 0) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pregRows), "Pregnancy_Records");
            }

            // Write File
            const exportLabel = type === 'ALL' ? 'All_Data' : type;
            const fileName = `ID_Clinic_Export_${exportLabel}_${startDate || 'All'}_to_${endDate || 'All'}.xlsx`;
            XLSX.writeFile(wb, fileName);

        } catch (error) {
            console.error(error);
            alert('เกิดข้อผิดพลาดในการ Export ข้อมูล (Export Failed)');
        } finally {
            setLoadingType(null);
        }
    };

    const ExportButton = ({ label, type, colorClass }: { label: string; type: string; colorClass: string }) => (
        <button 
            onClick={() => handleExport(type)}
            disabled={!!loadingType}
            className={`neu-export-btn ${type === 'ALL' ? 'neu-export-btn-all' : ''} flex items-center justify-center px-4 py-3 text-sm font-medium text-white rounded-lg shadow-sm transition-all ${colorClass} ${loadingType ? 'opacity-50 cursor-not-allowed' : 'hover:shadow-md hover:scale-[1.02] active:scale-95'}`}
        >
            {loadingType === type ? (
                <SquareGridLoader size="xs" className="text-current -ml-1 mr-2" />
            ) : <DownloadIcon className="mr-2 h-5 w-5" />}
            {label}
        </button>
    );

    const currentOption = LOADING_ANIMATION_OPTIONS.find((opt) => opt.id === loadingAnimation);
    const currentUiOption = UI_THEME_OPTIONS.find((opt) => opt.id === uiTheme);

    return (
        <div className="p-6 md:p-8">
            <h1 className="text-2xl font-bold text-gray-800 mb-5">การตั้งค่า (Settings)</h1>

            <div className="neu-detail-tabs-wrap flex flex-wrap gap-2 border-b border-gray-200 mb-6 w-fit">
                <button
                    type="button"
                    onClick={() => setActiveTab('EXPORT')}
                    className={`neu-detail-tab inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                        activeTab === 'EXPORT'
                            ? 'neu-detail-tab-active border-emerald-600 text-emerald-700 bg-emerald-50/50 rounded-t-lg'
                            : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                >
                    <DownloadIcon className="h-4 w-4" />
                    ส่งออกข้อมูล (Export Data)
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('PROGRAM')}
                    className={`neu-detail-tab inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                        activeTab === 'PROGRAM'
                            ? 'neu-detail-tab-active border-emerald-600 text-emerald-700 bg-emerald-50/50 rounded-t-lg'
                            : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }`}
                >
                    <SettingsIcon className="h-4 w-4" />
                    ตั้งค่าโปรแกรม
                </button>
            </div>

            {activeTab === 'EXPORT' && (
                <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200">
                    <h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
                        <DownloadIcon className="text-emerald-600" />
                        ส่งออกข้อมูล (Export Data)
                    </h2>
                    <p className="text-sm text-gray-500 mb-6">
                        ดาวน์โหลดข้อมูลผู้ป่วยและประวัติการรักษาเป็นไฟล์ Excel (.xlsx) ตามหมวดหมู่ที่ต้องการ
                        <br/>
                        <span className="text-xs text-gray-400">* ข้อมูลจะถูกกรองตามวันที่ที่กำหนด (ถ้ามี)</span>
                    </p>
                    
                    <div className="grid grid-cols-2 gap-4 mb-6 max-w-2xl">
                        <div className="col-span-1">
                            <label className="block text-sm font-medium text-gray-700 mb-1">ตั้งแต่วันที่ (Start)</label>
                            <DateInput 
                                value={startDate} 
                                onChange={(e) => setStartDate(e.target.value)} 
                            />
                        </div>
                        <div className="col-span-1">
                            <label className="block text-sm font-medium text-gray-700 mb-1">ถึงวันที่ (End)</label>
                            <DateInput 
                                value={endDate} 
                                onChange={(e) => setEndDate(e.target.value)} 
                            />
                        </div>
                    </div>

                    <div className="flex justify-start gap-4 items-center mb-6">
                        {(startDate || endDate) && (
                            <button 
                                onClick={() => { setStartDate(''); setEndDate(''); }}
                                className="text-sm text-gray-500 hover:text-gray-700 underline"
                            >
                                ล้างวันที่ (Clear Dates)
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mt-6 pt-6 border-t">
                        <ExportButton label="ข้อมูลทั้งหมด (All)" type="ALL" colorClass="bg-gray-800 hover:bg-gray-900" />
                        <ExportButton label="เฉพาะผู้ป่วย HIV" type="HIV" colorClass="bg-blue-600 hover:bg-blue-700" />
                        <ExportButton label="เฉพาะผู้ป่วย HBV" type="HBV" colorClass="bg-emerald-600 hover:bg-emerald-700" />
                        <ExportButton label="เฉพาะผู้ป่วย HCV" type="HCV" colorClass="bg-orange-500 hover:bg-orange-600" />
                        <ExportButton label="เฉพาะผู้ป่วย TPT" type="TPT" colorClass="bg-amber-500 hover:bg-amber-600" />
                        <ExportButton label="เฉพาะผู้ป่วย STD" type="STD" colorClass="bg-rose-500 hover:bg-rose-600" />
                        <ExportButton label="เฉพาะผู้ป่วย PrEP" type="PrEP" colorClass="bg-indigo-600 hover:bg-indigo-700" />
                        <ExportButton label="เฉพาะผู้ป่วย PEP" type="PEP" colorClass="bg-purple-600 hover:bg-purple-700" />
                    </div>
                </div>
            )}

            {activeTab === 'PROGRAM' && (
                <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 space-y-6">
                    {/* Sub-tabs inside Program Settings */}
                    <div className="neu-subtab-track flex flex-wrap items-center gap-2 bg-gray-100 p-1.5 rounded-xl w-fit">
                        <button
                            type="button"
                            onClick={() => setProgramSubTab('LOADING')}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                                programSubTab === 'LOADING'
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'text-gray-600 hover:text-gray-900 hover:bg-white/70'
                            }`}
                        >
                            Loading Animation
                        </button>
                        <button
                            type="button"
                            onClick={() => setProgramSubTab('UI')}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                                programSubTab === 'UI'
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'text-gray-600 hover:text-gray-900 hover:bg-white/70'
                            }`}
                        >
                            UI
                        </button>
                    </div>

                    {programSubTab === 'LOADING' && (
                        <div>
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 mb-6 border-b border-gray-100">
                                <div>
                                    <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                        <SettingsIcon className="text-emerald-600" />
                                        ตั้งค่า Loading Animation
                                    </h2>
                                    <p className="text-sm text-gray-500 mt-1">
                                        เลือกรูปแบบแอนิเมชันขณะโหลดข้อมูลภายในโปรแกรม บันทึกลงฐานข้อมูลอัตโนมัติเพื่อจดจำค่าเมื่อย้ายเครื่อง
                                    </p>
                                    {saveStatus === 'saving' && (
                                        <p className="text-xs text-emerald-600 mt-1.5 font-medium">
                                            กำลังบันทึกการตั้งค่าลงฐานข้อมูล...
                                        </p>
                                    )}
                                    {saveStatus === 'saved' && (
                                        <p className="text-xs text-emerald-700 mt-1.5 font-medium">
                                            บันทึกการตั้งค่าเรียบร้อยแล้ว (ซิงค์ค่าเมื่อเปิดจากเครื่องอื่น)
                                        </p>
                                    )}
                                    {saveStatus === 'error' && (
                                        <p className="text-xs text-amber-600 mt-1.5 font-medium">
                                            บันทึกเฉพาะเครื่องนี้ชั่วคราว (ไม่สามารถเชื่อมต่อฐานข้อมูลเพื่อซิงค์ได้)
                                        </p>
                                    )}
                                </div>
                                <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 shrink-0">
                                    <SquareGridLoader size="sm" variant={loadingAnimation} className="text-emerald-600" />
                                    <div className="text-left">
                                        <div className="text-[11px] text-emerald-700/80 leading-tight">กำลังใช้งาน</div>
                                        <div className="text-sm font-semibold text-emerald-800 leading-tight">
                                            {currentOption?.name}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                                {LOADING_ANIMATION_OPTIONS.map((option) => {
                                    const isSelected = loadingAnimation === option.id;
                                    return (
                                        <button
                                            key={option.id}
                                            type="button"
                                            onClick={() => setPendingOption(option)}
                                            aria-pressed={isSelected}
                                            className={`relative flex flex-col items-center justify-between p-4 rounded-xl border text-center transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                isSelected
                                                    ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-sm'
                                                    : 'border-gray-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/20 hover:shadow-sm'
                                            }`}
                                        >
                                            {isSelected && (
                                                <span
                                                    aria-hidden="true"
                                                    className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-emerald-600"
                                                />
                                            )}
                                            <div className="h-14 w-full flex items-center justify-center">
                                                <SquareGridLoader
                                                    size="md"
                                                    variant={option.id}
                                                    className="text-emerald-600"
                                                    label={option.name}
                                                />
                                            </div>
                                            <span
                                                className={`mt-2 text-xs sm:text-sm font-medium leading-snug ${
                                                    isSelected ? 'text-emerald-800' : 'text-gray-700'
                                                }`}
                                            >
                                                {option.name}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {programSubTab === 'UI' && (
                        <div>
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 mb-6 border-b border-gray-100">
                                <div>
                                    <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                                        <SettingsIcon className="text-emerald-600" />
                                        ตั้งค่า UI (รูปแบบหน้าตาโปรแกรม)
                                    </h2>
                                    <p className="text-sm text-gray-500 mt-1">
                                        เลือกรูปแบบสไตล์การ์ดและปุ่มของโปรแกรม โดยคงตำแหน่งและฟังก์ชันการทำงานเดิมทั้งหมด รวมถึงโทนสีเขียวเดิม
                                    </p>
                                    {uiSaveStatus === 'saving' && (
                                        <p className="text-xs text-emerald-600 mt-1.5 font-medium">
                                            กำลังบันทึกการตั้งค่า UI ลงฐานข้อมูล...
                                        </p>
                                    )}
                                    {uiSaveStatus === 'saved' && (
                                        <p className="text-xs text-emerald-700 mt-1.5 font-medium">
                                            บันทึกการตั้งค่า UI เรียบร้อยแล้ว (ซิงค์ค่าเมื่อเปิดจากเครื่องอื่น)
                                        </p>
                                    )}
                                    {uiSaveStatus === 'error' && (
                                        <p className="text-xs text-amber-600 mt-1.5 font-medium">
                                            บันทึกเฉพาะเครื่องนี้ชั่วคราว (ไม่สามารถเชื่อมต่อฐานข้อมูลเพื่อซิงค์ได้)
                                        </p>
                                    )}
                                </div>
                                <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 shrink-0">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" />
                                    <div className="text-left">
                                        <div className="text-[11px] text-emerald-700/80 leading-tight">กำลังใช้งาน</div>
                                        <div className="text-sm font-semibold text-emerald-800 leading-tight">
                                            {currentUiOption?.name}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl">
                                {UI_THEME_OPTIONS.map((option) => {
                                    const isSelected = uiTheme === option.id;
                                    return (
                                        <button
                                            key={option.id}
                                            type="button"
                                            onClick={() => setPendingUiOption(option)}
                                            aria-pressed={isSelected}
                                            className={`relative flex flex-col items-stretch p-5 rounded-2xl border text-left transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                isSelected
                                                    ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-sm'
                                                    : 'border-gray-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/20 hover:shadow-sm'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-3">
                                                <div>
                                                    <div
                                                        className={`text-base font-bold ${
                                                            isSelected ? 'text-emerald-800' : 'text-gray-800'
                                                        }`}
                                                    >
                                                        {option.name}
                                                    </div>
                                                    <div className="text-xs text-gray-500 mt-0.5">
                                                        {option.subtitle}
                                                    </div>
                                                </div>
                                                {isSelected && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-600 text-white shrink-0">
                                                        กำลังใช้งาน
                                                    </span>
                                                )}
                                            </div>
                                            <UiThemePreview theme={option.id} compact />
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {pendingOption && (
                <div
                    className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex justify-center items-center p-4"
                    onClick={() => {
                        if (!isConfirmingSave) setPendingOption(null);
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="loading-confirm-title"
                >
                    <div
                        className="bg-white rounded-2xl shadow-xl border border-gray-100 max-w-sm w-full p-6 text-center"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="mx-auto w-20 h-20 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-4">
                            <SquareGridLoader
                                size="lg"
                                variant={pendingOption.id}
                                className="text-emerald-600"
                                label={pendingOption.name}
                            />
                        </div>
                        <h3 id="loading-confirm-title" className="text-lg font-bold text-gray-800">
                            ยืนยันการเปลี่ยน Loading Animation
                        </h3>
                        <p className="text-sm font-semibold text-emerald-700 mt-1.5">
                            {pendingOption.name}
                        </p>
                        <p className="text-xs sm:text-sm text-gray-500 mt-2 leading-relaxed">
                            ต้องการเปลี่ยนแอนิเมชันการโหลดของโปรแกรมเป็นรูปแบบนี้ใช่หรือไม่? (ระบบจะบันทึกและซิงค์ค่าไปยังทุกเครื่อง)
                        </p>
                        <div className="flex gap-3 mt-6">
                            <button
                                type="button"
                                disabled={isConfirmingSave}
                                onClick={() => setPendingOption(null)}
                                className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors disabled:opacity-50"
                            >
                                ยกเลิก
                            </button>
                            <button
                                type="button"
                                disabled={isConfirmingSave}
                                onClick={() => void handleConfirmLoadingAnimation()}
                                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm transition-colors disabled:opacity-70"
                            >
                                {isConfirmingSave ? (
                                    <>
                                        <SquareGridLoader
                                            size="xs"
                                            variant={pendingOption.id}
                                            className="text-white"
                                        />
                                        <span>กำลังบันทึก...</span>
                                    </>
                                ) : (
                                    'ยืนยัน'
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {pendingUiOption && (
                <div
                    className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex justify-center items-center p-4"
                    onClick={() => {
                        if (!isConfirmingUiSave) setPendingUiOption(null);
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="ui-confirm-title"
                >
                    <div
                        className="bg-white rounded-2xl shadow-xl border border-gray-100 max-w-md w-full p-6 text-center"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="mb-4">
                            <UiThemePreview theme={pendingUiOption.id} />
                        </div>
                        <h3 id="ui-confirm-title" className="text-lg font-bold text-gray-800">
                            ยืนยันการเปลี่ยนรูปแบบ UI
                        </h3>
                        <p className="text-sm font-semibold text-emerald-700 mt-1.5">
                            {pendingUiOption.name}
                        </p>
                        <p className="text-xs sm:text-sm text-gray-500 mt-2 leading-relaxed">
                            ต้องการเปลี่ยนหน้าตาการ์ดและปุ่มเป็นรูปแบบนี้ใช่หรือไม่? (ตำแหน่งและฟังก์ชันระบบยังคงเดิมทั้งหมด และบันทึกซิงค์ข้ามเครื่องอัตโนมัติ)
                        </p>
                        <div className="flex gap-3 mt-6">
                            <button
                                type="button"
                                disabled={isConfirmingUiSave}
                                onClick={() => setPendingUiOption(null)}
                                className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors disabled:opacity-50"
                            >
                                ยกเลิก
                            </button>
                            <button
                                type="button"
                                disabled={isConfirmingUiSave}
                                onClick={() => void handleConfirmUiTheme()}
                                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm transition-colors disabled:opacity-70"
                            >
                                {isConfirmingUiSave && (
                                    <SquareGridLoader size="xs" className="text-white" />
                                )}
                                <SwapLabel
                                    text={isConfirmingUiSave ? 'กำลังบันทึก...' : 'ยืนยัน'}
                                    reserveLabels={['กำลังบันทึก...', 'ยืนยัน']}
                                />
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
