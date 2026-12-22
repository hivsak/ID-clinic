
import React, { useState, useEffect } from 'react';
import { Patient, PatientStatus } from '../../types';
import {
    DisplayField,
    KEY_POPULATION_PARTNER_HIV_POS,
    KEY_POPULATION_YOUTH,
    PARTNER_HIV_POSITIVE_LABEL,
    calculateAgeBreakdown,
    calculateDobFromAge,
    calculatePatientStatus,
    formatThaiCitizenId,
    formatThaiDateBE,
    formatThaiPhoneNumber,
    getKeyPopulationOptionsBySex,
    inputClass,
    isKeyPopulationOptionDisabled,
    labelClass,
    normalizeKeyPopulation,
    toggleKeyPopulationSelection,
} from '../utils';
import { EditIcon, IdCardIcon } from '../icons';
import { ThaiAddressSelector } from '../ThaiAddressSelector';
import { DateInput } from '../DateInput';
import { HospitalSearchableSelect } from '../HospitalSearchableSelect';
import { HealthcareSchemeSearchableSelect } from '../HealthcareSchemeSearchableSelect';
import { ThaiIdImportModal, ThaiIdExtractedData } from '../ThaiIdImportModal';

interface GeneralInfoTabProps {
  patient: Patient;
  onUpdate: (patient: Patient) => void;
}

type EditSection = 'ID' | 'DEMO' | 'MED' | 'CONTACT' | 'REFER' | null;

export const GeneralInfoTab: React.FC<GeneralInfoTabProps> = ({ patient, onUpdate }) => {
    const [editSection, setEditSection] = useState<EditSection>(null);
    const [formData, setFormData] = useState<Patient>(patient);
    const [age, setAge] = useState({ years: '', months: '', days: '' });
    const [isDeceased, setIsDeceased] = useState(false);
    const [isIdImportOpen, setIsIdImportOpen] = useState(false);
    const [idImportNotice, setIdImportNotice] = useState<string>('');
    
    useEffect(() => {
        if (editSection === null) {
            setFormData(patient);
        } else {
            setFormData(prev => {
                const next = { ...prev };
                if (!next.referralType) {
                    next.referralType = 'มหาสารคาม';
                }
                next.keyPopulation = normalizeKeyPopulation(
                    next.keyPopulation,
                    next.sex,
                    next.dob,
                    next.medicalHistory
                );
                if (next.keyPopulation.includes(KEY_POPULATION_PARTNER_HIV_POS)) {
                    next.partnerHivStatus = PARTNER_HIV_POSITIVE_LABEL;
                }
                return next;
            });
            setAge(calculateAgeBreakdown(patient.dob));
            setIsDeceased(!!patient.deathDate);
        }
    }, [patient, editSection]);

    // Auto-calculate status when relevant dates change in edit mode
    useEffect(() => {
        if (editSection !== null) {
            const computedStatus = calculatePatientStatus(formData);
            const newStatus = computedStatus || PatientStatus.ACTIVE;
            if (formData.status !== newStatus) {
                setFormData(prev => ({ ...prev, status: newStatus }));
            }
        }
    }, [formData.deathDate, formData.referOutDate, formData.nextAppointmentDate, editSection]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement> | { target: { name: string; value: string } }) => {
        const { name, value } = e.target;
        
        let updates: Partial<Patient> = { [name]: value };

        if (name === 'cid') {
            const numericValue = value.replace(/\D/g, '').slice(0, 13);
            updates.cid = numericValue;
        } else if (name === 'phone') {
            const numericValue = value.replace(/\D/g, '').slice(0, 10);
            updates.phone = numericValue;
        }

        if (name === 'title') {
            if (value === 'นาย') {
                updates.sex = 'ชาย';
            } else if (value === 'นาง' || value === 'นางสาว') {
                updates.sex = 'หญิง';
            }
        } else if (name === 'sex') {
            if (value === 'ชาย') {
                updates.title = 'นาย';
            } else if (value === 'หญิง') {
                if (formData.title === 'นาย') {
                    updates.title = 'นางสาว';
                }
            }
        } else if (name === 'referralType' && value === 'มหาสารคาม') {
            updates.referredFrom = '';
            updates.referralDate = undefined;
        }

        const effectiveSex = updates.sex !== undefined ? updates.sex : formData.sex;
        if (updates.sex !== undefined) {
            updates.keyPopulation = normalizeKeyPopulation(
                formData.keyPopulation,
                effectiveSex,
                formData.dob,
                formData.medicalHistory
            );
        }

        setFormData(prev => ({ ...prev, ...updates }));
    };

    const handleKeyPopulationToggle = (value: string, checked: boolean) => {
        setFormData(prev => {
            const nextKeyPop = toggleKeyPopulationSelection(
                prev.keyPopulation,
                value,
                checked,
                prev.sex,
                prev.dob,
                prev.medicalHistory
            );
            const hasPartnerHivPos = nextKeyPop.includes(KEY_POPULATION_PARTNER_HIV_POS);
            return {
                ...prev,
                keyPopulation: nextKeyPop,
                ...(hasPartnerHivPos ? { partnerHivStatus: PARTNER_HIV_POSITIVE_LABEL } : {}),
            };
        });
    };

    const handleHospitalSelect = (field: 'referredFrom' | 'referOutLocation', value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleSchemeSelect = (value: string) => {
        setFormData(prev => ({ ...prev, healthcareScheme: value }));
    };

    const handleAddressSelectorChange = (key: 'subdistrict' | 'district' | 'province', value: string) => {
        setFormData(prev => ({ ...prev, [key]: value }));
    };

    const handleDobChange = (e: { target: { value: string } }) => {
        const val = e.target.value;
        setFormData(prev => ({
            ...prev,
            dob: val,
            keyPopulation: normalizeKeyPopulation(prev.keyPopulation, prev.sex, val, prev.medicalHistory),
        }));
        setAge(calculateAgeBreakdown(val));
    };

    const handleAgeChange = (field: 'years' | 'months' | 'days', val: string) => {
        const newAge = { ...age, [field]: val };
        setAge(newAge);
        const dob = calculateDobFromAge(newAge.years, newAge.months, newAge.days);
        setFormData(prev => ({
            ...prev,
            dob,
            keyPopulation: normalizeKeyPopulation(prev.keyPopulation, prev.sex, dob, prev.medicalHistory),
        }));
    };

    const handleDeceasedChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const checked = e.target.checked;
        setIsDeceased(checked);
        if (!checked) {
            setFormData(prev => ({ ...prev, deathDate: undefined, causeOfDeath: undefined }));
        }
    };

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        const cleanCid = (formData.cid || '').replace(/\D/g, '').slice(0, 13);
        if (cleanCid && cleanCid.length !== 13) {
            alert("เลขบัตรประชาชนต้องมี 13 หลัก");
            return;
        }
        const cleanPhone = (formData.phone || '').replace(/\D/g, '').slice(0, 10);
        const normalizedKeyPopulation = normalizeKeyPopulation(
            formData.keyPopulation,
            formData.sex,
            formData.dob,
            formData.medicalHistory
        );
        const hasPartnerHivPos = normalizedKeyPopulation.includes(KEY_POPULATION_PARTNER_HIV_POS);
        onUpdate({
            ...formData,
            cid: cleanCid,
            phone: cleanPhone,
            keyPopulation: normalizedKeyPopulation,
            partnerHivStatus: hasPartnerHivPos ? PARTNER_HIV_POSITIVE_LABEL : formData.partnerHivStatus,
            partnerHn: hasPartnerHivPos ? (formData.partnerHn || '').trim() : '',
        });
        setEditSection(null);
    };
    
    const handleCancel = () => {
        setEditSection(null);
        setFormData(patient);
    };

    const handleApplyThaiIdImport = (imported: ThaiIdExtractedData) => {
        const base = editSection !== null ? formData : patient;
        const cleanCid = (imported.cid || base.cid || '').replace(/\D/g, '').slice(0, 13);
        const cleanPhone = (base.phone || '').replace(/\D/g, '').slice(0, 10);

        const nextSex = imported.sex || base.sex || '';
        const nextDob = imported.dob || base.dob || '';
        const merged: Patient = {
            ...base,
            cid: cleanCid,
            title: imported.title || base.title || '',
            firstName: imported.firstName || base.firstName || '',
            lastName: imported.lastName || base.lastName || '',
            dob: nextDob,
            sex: nextSex,
            keyPopulation: normalizeKeyPopulation(base.keyPopulation, nextSex, nextDob, base.medicalHistory),
            province: imported.province || base.province || '',
            district: imported.district || base.district || '',
            subdistrict: imported.subdistrict || base.subdistrict || '',
            address: imported.address || base.address || '',
            phone: cleanPhone,
        };

        setFormData(merged);
        setAge(calculateAgeBreakdown(merged.dob));

        if (editSection === null) {
            onUpdate(merged);
            setIdImportNotice('นำเข้าและบันทึกข้อมูลจากบัตรประชาชนเรียบร้อยแล้ว');
        } else {
            setIdImportNotice('กรอกข้อมูลจากบัตรประชาชนลงในแบบฟอร์มแล้ว กรุณากดบันทึกในส่วนที่กำลังแก้ไข');
        }
    };

    const currentCalculatedStatus = calculatePatientStatus(patient);
    const displayStatus = currentCalculatedStatus || '-';

    const SectionHeader = ({ title, section }: { title: string, section: EditSection }) => (
        <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
            {editSection === null && (
                <button 
                    onClick={() => setEditSection(section)}
                    className="text-gray-400 hover:text-emerald-600 p-1 rounded-full hover:bg-emerald-50 transition-colors"
                    title="แก้ไขข้อมูล"
                >
                    <EditIcon className="w-4 h-4" />
                </button>
            )}
        </div>
    );

    const ActionButtons = () => (
        <div className="flex justify-end gap-4 mt-6 pt-4 border-t">
            <button type="button" onClick={handleCancel} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
                ยกเลิก
            </button>
            <button type="submit" onClick={handleSave} className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700">
                บันทึก
            </button>
        </div>
    );

    return (
        <div className="space-y-6">
            {/* Thai ID Card Import Bar */}
            <div className="bg-white p-4 sm:px-6 rounded-lg shadow-sm border border-emerald-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                        <IdCardIcon className="w-5 h-5" />
                    </div>
                    <div>
                        <p className="text-sm font-semibold text-gray-800">นำเข้าข้อมูลผู้ป่วยจากบัตรประชาชน</p>
                        <p className="text-xs text-gray-500">อ่านจากเครื่องเสียบบัตร USB หรือถ่ายภาพ/อัปรูปบัตรประชาชน</p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setIsIdImportOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 shadow-sm transition-colors shrink-0"
                >
                    <IdCardIcon className="w-4 h-4" />
                    นำเข้าข้อมูลจากบัตรประชาชน
                </button>
            </div>

            {idImportNotice && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg text-sm flex items-center justify-between gap-3">
                    <span>{idImportNotice}</span>
                    <button
                        type="button"
                        onClick={() => setIdImportNotice('')}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                    >
                        ปิด
                    </button>
                </div>
            )}

            <ThaiIdImportModal
                isOpen={isIdImportOpen}
                onClose={() => setIsIdImportOpen(false)}
                onApply={handleApplyThaiIdImport}
                submitLabel={editSection === null ? 'บันทึกข้อมูลลงประวัติผู้ป่วย' : 'นำเข้าข้อมูลลงแบบฟอร์ม'}
            />

            {/* 1. Identification Section */}
            <div className="bg-white p-6 rounded-lg shadow-sm">
                <SectionHeader title="ข้อมูลระบุตัวตนผู้ป่วย (Patient Identification)" section="ID" />
                {editSection === 'ID' ? (
                    <form>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                            <div>
                                <label htmlFor="hn" className={labelClass}>HN (Hospital Number)</label>
                                <input type="text" name="hn" id="hn" value={formData.hn} onChange={handleChange} className={inputClass} required />
                            </div>
                            <div>
                                <label htmlFor="cid" className={labelClass}>เลขบัตรประชาชน</label>
                                <input 
                                    type="text" 
                                    inputMode="numeric"
                                    name="cid" 
                                    id="cid" 
                                    value={formatThaiCitizenId(formData.cid)} 
                                    onChange={handleChange} 
                                    className={inputClass} 
                                    placeholder="x-xxxx-xxxxx-xx-x"
                                    maxLength={17}
                                />
                            </div>
                            <div>
                                <label htmlFor="napId" className={labelClass}>NAP ID</label>
                                <input type="text" name="napId" id="napId" value={formData.napId} onChange={handleChange} className={inputClass} />
                            </div>
                             <div>
                                <label className={labelClass}>สถานะ (คำนวณอัตโนมัติ)</label>
                                <input 
                                    type="text" 
                                    disabled 
                                    value={calculatePatientStatus(formData) || '-'} 
                                    className={`${inputClass} bg-gray-100 text-gray-500 cursor-not-allowed`} 
                                />
                            </div>
                        </div>
                        <ActionButtons />
                    </form>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                        <DisplayField label="HN (Hospital Number)" value={patient.hn} />
                        <DisplayField label="เลขบัตรประชาชน" value={formatThaiCitizenId(patient.cid)} />
                        <DisplayField label="NAP ID" value={patient.napId} />
                        <DisplayField label="สถานะ (ปัจจุบัน)" value={displayStatus} />
                    </div>
                )}
            </div>

            {/* 2. Demographic Section */}
            <div className="bg-white p-6 rounded-lg shadow-sm">
                <SectionHeader title="ข้อมูลประชากร (Demographic Information)" section="DEMO" />
                {editSection === 'DEMO' ? (
                    <form>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                             <div>
                                <label htmlFor="title" className={labelClass}>คำนำหน้า</label>
                                <select name="title" id="title" value={formData.title} onChange={handleChange} className={inputClass}>
                                    <option value="">-- เลือก --</option>
                                    <option>นาย</option>
                                    <option>นาง</option>
                                    <option>นางสาว</option>
                                    <option>อื่นๆ</option>
                                </select>
                            </div>
                            <div>
                                <label htmlFor="firstName" className={labelClass}>ชื่อ</label>
                                <input type="text" name="firstName" id="firstName" value={formData.firstName} onChange={handleChange} className={inputClass} required />
                            </div>
                            <div>
                                <label htmlFor="lastName" className={labelClass}>นามสกุล</label>
                                <input type="text" name="lastName" id="lastName" value={formData.lastName} onChange={handleChange} className={inputClass} required />
                            </div>
                             <div>
                                <label htmlFor="dob" className={labelClass}>วันเกิด</label>
                                <DateInput name="dob" id="dob" value={formData.dob} onChange={handleDobChange} />
                            </div>
                            <div>
                                <label className={labelClass}>อายุ (คำนวณอัตโนมัติ)</label>
                                <div className="flex space-x-2 mt-1">
                                    <div className="flex-1 relative">
                                        <input 
                                            type="number" 
                                            min="0"
                                            placeholder="ปี" 
                                            value={age.years} 
                                            onChange={(e) => handleAgeChange('years', e.target.value)} 
                                            className="block w-full px-2 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-emerald-500 focus:border-emerald-500 sm:text-sm" 
                                        />
                                        <span className="absolute right-2 top-2 text-xs text-gray-400">ปี</span>
                                    </div>
                                    <div className="flex-1 relative">
                                        <input 
                                            type="number" 
                                            min="0"
                                            max="11"
                                            placeholder="เดือน" 
                                            value={age.months} 
                                            onChange={(e) => handleAgeChange('months', e.target.value)} 
                                            className="block w-full px-2 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-emerald-500 focus:border-emerald-500 sm:text-sm" 
                                        />
                                        <span className="absolute right-2 top-2 text-xs text-gray-400">ด</span>
                                    </div>
                                    <div className="flex-1 relative">
                                        <input 
                                            type="number" 
                                            min="0"
                                            max="31"
                                            placeholder="วัน" 
                                            value={age.days} 
                                            onChange={(e) => handleAgeChange('days', e.target.value)} 
                                            className="block w-full px-2 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-emerald-500 focus:border-emerald-500 sm:text-sm" 
                                        />
                                        <span className="absolute right-2 top-2 text-xs text-gray-400">ว</span>
                                    </div>
                                </div>
                            </div>
                            <div>
                                <label htmlFor="sex" className={labelClass}>เพศ</label>
                                <select name="sex" id="sex" value={formData.sex} onChange={handleChange} className={inputClass}>
                                    <option value="">-- เลือก --</option>
                                    <option>ชาย</option>
                                    <option>หญิง</option>
                                </select>
                            </div>
                            <div>
                                <label htmlFor="occupation" className={labelClass}>อาชีพ/สถานศึกษา</label>
                                <input type="text" name="occupation" id="occupation" value={formData.occupation} onChange={handleChange} className={inputClass} />
                            </div>
                        </div>
                        <ActionButtons />
                    </form>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <DisplayField label="คำนำหน้า" value={patient.title} />
                        <DisplayField label="ชื่อ" value={patient.firstName} />
                        <DisplayField label="นามสกุล" value={patient.lastName} />
                        <DisplayField label="วันเกิด" value={formatThaiDateBE(patient.dob || '')} />
                        <DisplayField label="เพศ" value={patient.sex} />
                        <DisplayField label="อาชีพ/สถานศึกษา" value={patient.occupation} />
                    </div>
                )}
            </div>

            {/* 3. Medical & Behavioral Section */}
            <div className="bg-white p-6 rounded-lg shadow-sm">
                <SectionHeader title="ข้อมูลทางการแพทย์และพฤติกรรม (Medical & Behavioral Information)" section="MED" />
                {editSection === 'MED' ? (() => {
                    const availableOptions = getKeyPopulationOptionsBySex(formData.sex);
                    const selectedList = normalizeKeyPopulation(
                        formData.keyPopulation,
                        formData.sex,
                        formData.dob,
                        formData.medicalHistory
                    );
                    const hasPartnerHivPos = selectedList.includes(KEY_POPULATION_PARTNER_HIV_POS);

                    return (
                        <form>
                            <div className={`grid grid-cols-1 gap-6 ${hasPartnerHivPos ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'}`}>
                                <div>
                                    <label htmlFor="partnerStatus" className={labelClass}>สถานะคู่นอน</label>
                                    <select name="partnerStatus" id="partnerStatus" value={formData.partnerStatus} onChange={handleChange} className={inputClass}>
                                        <option value="">-- เลือก --</option>
                                        <option>ไม่มี</option>
                                        <option>มีคู่นอน</option>
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="partnerHivStatus" className={labelClass}>ผลเลือดของคู่นอน</label>
                                    <select
                                        name="partnerHivStatus"
                                        id="partnerHivStatus"
                                        value={hasPartnerHivPos ? PARTNER_HIV_POSITIVE_LABEL : formData.partnerHivStatus}
                                        onChange={handleChange}
                                        disabled={hasPartnerHivPos}
                                        className={`${inputClass} ${hasPartnerHivPos ? 'bg-gray-100 text-gray-600 cursor-not-allowed' : ''}`}
                                    >
                                        <option value="">-- เลือก --</option>
                                        <option>ไม่ทราบ</option>
                                        <option>บวก (Positive)</option>
                                        <option>ลบ (Negative)</option>
                                    </select>
                                    {hasPartnerHivPos && (
                                        <p className="mt-1 text-xs text-emerald-700">ตั้งค่าอัตโนมัติจาก Key population</p>
                                    )}
                                </div>
                                {hasPartnerHivPos && (
                                    <div>
                                        <label htmlFor="partnerHn" className={labelClass}>HN ของ Partner</label>
                                        <input
                                            type="text"
                                            name="partnerHn"
                                            id="partnerHn"
                                            value={formData.partnerHn || ''}
                                            onChange={handleChange}
                                            placeholder="ระบุ HN ของคู่นอน"
                                            className={inputClass}
                                        />
                                    </div>
                                )}
                                <div>
                                    <label htmlFor="riskBehavior" className={labelClass}>พฤติกรรมเสี่ยง</label>
                                    <select name="riskBehavior" id="riskBehavior" value={formData.riskBehavior} onChange={handleChange} className={inputClass}>
                                        <option value="">-- เลือก --</option>
                                        <option value="MSM insertive">MSM insertive</option>
                                        <option value="MSM receptive">MSM receptive</option>
                                        <option value="MSM both">MSM both</option>
                                        <option value="Bisexual">Bisexual</option>
                                        <option value="Transgender">Transgender</option>
                                        <option value="Sex worker">Sex worker</option>
                                        <option value="IDU">IDU</option>
                                        <option value="Heterosexual">Heterosexual</option>
                                        <option value="Other">Other</option>
                                    </select>
                                </div>
                            </div>

                            <div className="mt-6 pt-5 border-t border-slate-200/80">
                                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                                    <label className={labelClass}>Key population</label>
                                    <span className="text-xs text-slate-500">
                                        เลือกได้มากกว่า 1 ข้อ (11. Youth คำนวณอัตโนมัติจากวันเกิดและวันที่วินิจฉัย HIV)
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {availableOptions.map((opt) => {
                                        const isChecked = selectedList.includes(opt.value);
                                        const isYouthOpt = opt.value === KEY_POPULATION_YOUTH;
                                        const isDisabled = !isYouthOpt && isKeyPopulationOptionDisabled(selectedList, opt.value);

                                        if (isYouthOpt) {
                                            return (
                                                <label
                                                    key={opt.value}
                                                    onClick={(e) => e.preventDefault()}
                                                    title="คำนวณอัตโนมัติจากวันเกิดและวันที่วินิจฉัย HIV"
                                                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md border text-sm transition-colors cursor-default select-none ${
                                                        isChecked
                                                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-medium'
                                                            : 'border-slate-200/90 text-slate-700 bg-white'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        readOnly
                                                        tabIndex={-1}
                                                        aria-disabled="true"
                                                        onClick={(e) => e.preventDefault()}
                                                        onChange={() => {}}
                                                        className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-0 shrink-0 pointer-events-none"
                                                    />
                                                    <span className="leading-snug">{opt.label}</span>
                                                </label>
                                            );
                                        }

                                        return (
                                            <label
                                                key={opt.value}
                                                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md border text-sm transition-colors ${
                                                    isDisabled
                                                        ? 'opacity-45 cursor-not-allowed bg-slate-100/70 border-slate-200 text-slate-400'
                                                        : isChecked
                                                        ? 'cursor-pointer bg-emerald-50 border-emerald-400 text-emerald-900 font-medium'
                                                        : 'cursor-pointer border-slate-200/90 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    disabled={isDisabled}
                                                    onChange={(e) => handleKeyPopulationToggle(opt.value, e.target.checked)}
                                                    className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 shrink-0 disabled:cursor-not-allowed"
                                                />
                                                <span className="leading-snug">{opt.label}</span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>

                            <ActionButtons />
                        </form>
                    );
                })() : (() => {
                    const list = normalizeKeyPopulation(
                        patient.keyPopulation,
                        patient.sex,
                        patient.dob,
                        patient.medicalHistory
                    );
                    const hasPartnerHivPos = list.includes(KEY_POPULATION_PARTNER_HIV_POS);
                    const showPartnerHn = hasPartnerHivPos || Boolean(patient.partnerHn);

                    return (
                        <div className={`grid grid-cols-1 gap-6 ${showPartnerHn ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'}`}>
                            <DisplayField label="สถานะคู่นอน" value={patient.partnerStatus} />
                            <DisplayField
                                label="ผลเลือดของคู่นอน"
                                value={hasPartnerHivPos ? PARTNER_HIV_POSITIVE_LABEL : patient.partnerHivStatus}
                            />
                            {showPartnerHn && (
                                <DisplayField label="HN ของ Partner" value={patient.partnerHn || '-'} />
                            )}
                            <DisplayField label="พฤติกรรมเสี่ยง" value={patient.riskBehavior} />
                            <div className={showPartnerHn ? 'md:col-span-2 lg:col-span-4' : 'md:col-span-3'}>
                                <DisplayField
                                    label="Key population"
                                    value={list.length > 0 ? list.join(', ') : '-'}
                                />
                            </div>
                        </div>
                    );
                })()}
            </div>

            {/* 4. Contact & Eligibility Section */}
            <div className="bg-white p-6 rounded-lg shadow-sm">
                <SectionHeader title="ข้อมูลการติดต่อและสิทธิ์ (Contact & Eligibility)" section="CONTACT" />
                {editSection === 'CONTACT' ? (
                    <form>
                        <div className="grid grid-cols-1 gap-6">
                             {/* Thai Address Selector */}
                             <ThaiAddressSelector 
                                province={formData.province || ''}
                                district={formData.district || ''}
                                subdistrict={formData.subdistrict || ''}
                                onChange={handleAddressSelectorChange}
                            />

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <div className="md:col-span-3">
                                    <label htmlFor="address" className={labelClass}>ที่อยู่ (รายละเอียด)</label>
                                    <input type="text" name="address" id="address" value={formData.address} onChange={handleChange} className={inputClass} />
                                </div>
                                <div>
                                    <label htmlFor="phone" className={labelClass}>เบอร์โทรศัพท์</label>
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        name="phone"
                                        id="phone"
                                        value={formatThaiPhoneNumber(formData.phone)}
                                        onChange={handleChange}
                                        className={inputClass}
                                        placeholder="xxx-xxx-xxxx"
                                        maxLength={12}
                                    />
                                </div>
                                <div>
                                    <HealthcareSchemeSearchableSelect 
                                        label="สิทธิการรักษา" 
                                        selectedValue={formData.healthcareScheme || ''} 
                                        onSelect={handleSchemeSelect} 
                                    />
                                </div>
                                 <div>
                                    <label htmlFor="nextAppointmentDate" className={labelClass}>วันนัดหมายครั้งถัดไป</label>
                                    <DateInput name="nextAppointmentDate" id="nextAppointmentDate" value={formData.nextAppointmentDate || ''} onChange={handleChange} />
                                </div>
                            </div>
                        </div>
                        <ActionButtons />
                    </form>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <DisplayField label="จังหวัด" value={patient.province} />
                        <DisplayField label="อำเภอ" value={patient.district} />
                        <DisplayField label="ตำบล" value={patient.subdistrict} />
                         <div className="md:col-span-3">
                            <DisplayField label="ที่อยู่ (รายละเอียด)" value={patient.address} />
                        </div>
                        <DisplayField label="เบอร์โทรศัพท์" value={formatThaiPhoneNumber(patient.phone)} />
                        <DisplayField label="สิทธิการรักษา" value={patient.healthcareScheme} />
                        <DisplayField label="วันนัดหมายครั้งถัดไป" value={formatThaiDateBE(patient.nextAppointmentDate || '')} />
                    </div>
                )}
            </div>

            {/* 5. Referral Information Section */}
             <div className="bg-white p-6 rounded-lg shadow-sm">
                <SectionHeader title="ข้อมูลการส่งตัว (Referral Information)" section="REFER" />
                {editSection === 'REFER' ? (
                    <form>
                         {/* Refer In Section */}
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 pb-6 border-b">
                            <div className="md:col-span-2">
                                <label className={labelClass}>การส่งตัวเข้า (Refer In)</label>
                                <div className="mt-2 flex gap-x-6">
                                    <div className="flex items-center">
                                        <input
                                            id="referralTypeMahasarakhamDetail"
                                            name="referralType"
                                            type="radio"
                                            value="มหาสารคาม"
                                            checked={formData.referralType === 'มหาสารคาม'}
                                            onChange={handleChange}
                                            className="h-4 w-4 border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                        />
                                        <label htmlFor="referralTypeMahasarakhamDetail" className="ml-2 block text-sm font-medium text-gray-700">
                                            ผู้ป่วยมหาสารคาม
                                        </label>
                                    </div>
                                    <div className="flex items-center">
                                        <input
                                            id="referralTypeOtherDetail"
                                            name="referralType"
                                            type="radio"
                                            value="ที่อื่น"
                                            checked={formData.referralType === 'ที่อื่น'}
                                            onChange={handleChange}
                                            className="h-4 w-4 border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                        />
                                        <label htmlFor="referralTypeOtherDetail" className="ml-2 block text-sm font-medium text-gray-700">
                                            ผู้ป่วยที่อื่น
                                        </label>
                                    </div>
                                </div>
                            </div>
                            {formData.referralType === 'ที่อื่น' && (
                                <>
                                    <div>
                                        <label htmlFor="referralDate" className={labelClass}>วันที่ส่งตัว</label>
                                        <DateInput name="referralDate" id="referralDate" value={formData.referralDate || ''} onChange={handleChange} />
                                    </div>
                                    <div>
                                        <HospitalSearchableSelect 
                                            label="ส่งตัวมาจาก" 
                                            selectedValue={formData.referredFrom || ''} 
                                            onSelect={(val) => handleHospitalSelect('referredFrom', val)} 
                                        />
                                    </div>
                                </>
                            )}
                         </div>

                         {/* Refer Out Section */}
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 pb-6 border-b">
                            <div className="md:col-span-2">
                                <label className="block text-sm font-semibold text-gray-800">การส่งตัวออก (Refer Out)</label>
                            </div>
                            <div>
                                <label htmlFor="referOutDate" className={labelClass}>วันที่ส่งตัวออก</label>
                                <DateInput name="referOutDate" id="referOutDate" value={formData.referOutDate || ''} onChange={handleChange} />
                            </div>
                             <div>
                                <HospitalSearchableSelect 
                                    label="ส่งตัวไปที่" 
                                    selectedValue={formData.referOutLocation || ''} 
                                    onSelect={(val) => handleHospitalSelect('referOutLocation', val)} 
                                />
                            </div>
                         </div>

                         {/* Death Section */}
                         <div>
                            <div className="flex items-center">
                                 <input 
                                    type="checkbox" 
                                    id="isDeceasedCheckDetail" 
                                    checked={isDeceased} 
                                    onChange={handleDeceasedChange} 
                                    className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500" 
                                />
                                 <label htmlFor="isDeceasedCheckDetail" className="ml-2 text-sm font-semibold text-gray-800">เสียชีวิต (Deceased)</label>
                            </div>
                            {isDeceased && (
                               <div className="mt-4 pl-6 space-y-4">
                                   <div>
                                       <label htmlFor="deathDate" className={labelClass}>วันที่เสียชีวิต</label>
                                       <DateInput name="deathDate" id="deathDate" value={formData.deathDate || ''} onChange={handleChange} />
                                   </div>
                                   <div>
                                        <label className={labelClass}>สาเหตุการเสียชีวิต</label>
                                        <div className="flex items-center space-x-4 mt-2">
                                                <label className="inline-flex items-center">
                                                    <input 
                                                        type="radio" 
                                                        name="causeOfDeath" 
                                                        value="HIV-related" 
                                                        checked={formData.causeOfDeath === 'HIV-related'} 
                                                        onChange={handleChange} 
                                                        className="h-4 w-4 border-gray-300 text-emerald-600 focus:ring-emerald-500" 
                                                    />
                                                    <span className="ml-2 text-sm text-gray-700">HIV related death</span>
                                                </label>
                                                <label className="inline-flex items-center">
                                                    <input 
                                                        type="radio" 
                                                        name="causeOfDeath" 
                                                        value="Non-HIV-related" 
                                                        checked={formData.causeOfDeath === 'Non-HIV-related'} 
                                                        onChange={handleChange} 
                                                        className="h-4 w-4 border-gray-300 text-emerald-600 focus:ring-emerald-500" 
                                                    />
                                                    <span className="ml-2 text-sm text-gray-700">Non-HIV related death</span>
                                                </label>
                                        </div>
                                    </div>
                               </div>
                            )}
                         </div>
                         <ActionButtons />
                    </form>
                ) : (
                    <div>
                        {/* Compact Grid for Refer In and Refer Out */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            {/* Refer In */}
                            <div className="bg-emerald-50 p-4 rounded-md border border-emerald-100">
                                <p className="text-sm font-bold text-emerald-800 mb-2">Refer In</p>
                                <div className="flex flex-wrap gap-x-4 gap-y-2">
                                    {patient.referralType === 'ที่อื่น' ? (
                                        <>
                                            <div className="flex flex-col">
                                                <span className="text-xs text-gray-500">วันที่ส่งตัว</span>
                                                <span className="text-sm font-medium">{formatThaiDateBE(patient.referralDate || '')}</span>
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-xs text-gray-500">ประเภท</span>
                                                <span className="text-sm font-medium">{patient.referralType}</span>
                                            </div>
                                            <div className="flex flex-col">
                                                <span className="text-xs text-gray-500">ส่งตัวมาจาก</span>
                                                <span className="text-sm font-medium">{patient.referredFrom || '-'}</span>
                                            </div>
                                        </>
                                    ) : (
                                         <div className="flex flex-col">
                                            <span className="text-xs text-gray-500">ประเภท</span>
                                            <span className="text-sm font-medium">{patient.referralType || '-'}</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Refer Out */}
                            <div className="bg-red-50 p-4 rounded-md border border-red-100">
                                <p className="text-sm font-bold text-red-800 mb-2">Refer Out</p>
                                <div className="flex flex-wrap gap-x-4 gap-y-2">
                                    <div className="flex flex-col">
                                        <span className="text-xs text-gray-500">วันที่ส่งตัวออก</span>
                                        <span className="text-sm font-medium">{formatThaiDateBE(patient.referOutDate || '')}</span>
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-xs text-gray-500">ส่งตัวไปที่</span>
                                        <span className="text-sm font-medium">{patient.referOutLocation || '-'}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 pt-4 border-t">
                             <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                 <DisplayField label="สถานะ" value={patient.deathDate ? 'เสียชีวิต' : 'มีชีวิตอยู่'} />
                                 {patient.deathDate && (
                                     <>
                                        <DisplayField label="วันที่เสียชีวิต" value={formatThaiDateBE(patient.deathDate)} />
                                        <DisplayField label="สาเหตุการเสียชีวิต" value={patient.causeOfDeath === 'HIV-related' ? 'HIV related death' : (patient.causeOfDeath === 'Non-HIV-related' ? 'Non-HIV related death' : '-')} />
                                     </>
                                 )}
                             </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
