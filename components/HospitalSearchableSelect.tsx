
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { labelClass, inputClass } from './utils';
import { ChevronDownIcon, XIcon } from './icons';

export const HOSPITALS = [
    'โรงพยาบาลกันทรวิชัย',
    'โรงพยาบาลกุดรัง',
    'โรงพยาบาลแกดำ',
    'โรงพยาบาลโกสุมพิสัย',
    'โรงพยาบาลชื่นชม',
    'โรงพยาบาลเชียงยืน',
    'โรงพยาบาลนาเชือก',
    'โรงพยาบาลนาดูน',
    'โรงพยาบาลบรบือ',
    'โรงพยาบาลพยัคฆภูมิพิสัย',
    'โรงพยาบาลยางสีสุราช',
    'โรงพยาบาลวาปีปทุม',
    'โรงพยาบาลสุทธาเวช',
    'โรงพยาบาลร้อยเอ็ด',
    'โรงพยาบาลขอนแก่น',
    'โรงพยาบาลศรีนครินทร์'
];

interface HospitalSearchableSelectProps {
    label: string;
    selectedValue: string;
    onSelect: (value: string) => void;
    placeholder?: string;
}

export const HospitalSearchableSelect: React.FC<HospitalSearchableSelectProps> = ({ 
    label, 
    selectedValue, 
    onSelect, 
    placeholder = "ค้นหาหรือเลือกโรงพยาบาล..." 
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [isManualMode, setIsManualMode] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);

    // ตรวจสอบว่าค่าปัจจุบันคือค่าที่มีในรายการหรือไม่
    const isInList = useMemo(() => HOSPITALS.includes(selectedValue), [selectedValue]);

    useEffect(() => {
        if (selectedValue !== '' && !isInList) {
            setIsManualMode(true);
            setSearchTerm('อื่นๆ ระบุ');
        } else if (selectedValue !== '') {
            setIsManualMode(false);
            setSearchTerm(selectedValue);
        } else if (!isManualMode) {
            setSearchTerm('');
        }
    }, [selectedValue, isInList, isManualMode]);

    const handleClear = () => {
        setIsManualMode(false);
        setSearchTerm('');
        setIsOpen(false);
        onSelect('');
    };

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                // ถ้าผู้ใช้ลบข้อความในช่องค้นหาจนว่าง ให้ล้างค่าที่เลือกออกเลย
                if (searchTerm.trim() === '' && (selectedValue !== '' || isManualMode)) {
                    setIsManualMode(false);
                    onSelect('');
                    setSearchTerm('');
                    return;
                }
                // คืนค่า searchTerm ให้ตรงกับสิ่งที่เลือกอยู่
                setSearchTerm(isManualMode ? 'อื่นๆ ระบุ' : selectedValue);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [selectedValue, isManualMode, searchTerm, onSelect]);

    const options = useMemo(() => [...HOSPITALS, 'อื่นๆ ระบุ'], []);

    const filteredOptions = useMemo(() => {
        if (!searchTerm || searchTerm === selectedValue || (isManualMode && searchTerm === 'อื่นๆ ระบุ')) return options;
        return options.filter(opt => opt.toLowerCase().includes(searchTerm.toLowerCase()));
    }, [options, searchTerm, selectedValue, isManualMode]);

    const handleOptionClick = (opt: string) => {
        if (opt === 'อื่นๆ ระบุ') {
            setIsManualMode(true);
            setSearchTerm('อื่นๆ ระบุ');
            onSelect(''); // ล้างค่าเดิมเพื่อให้เริ่มกรอกใหม่
        } else {
            setIsManualMode(false);
            setSearchTerm(opt);
            onSelect(opt);
        }
        setIsOpen(false);
    };

    const hasValueOrDraft = selectedValue !== '' || isManualMode || searchTerm !== '';

    return (
        <div className="space-y-2" ref={wrapperRef}>
            <div className="relative">
                <label className={labelClass}>{label}</label>
                <div className="relative mt-1">
                    <input
                        type="text"
                        className={inputClass + ` ${hasValueOrDraft ? 'pr-16' : 'pr-10'} neu-dropdown-input`}
                        placeholder={placeholder}
                        value={searchTerm}
                        onChange={(e) => {
                            setSearchTerm(e.target.value);
                            setIsOpen(true);
                        }}
                        onFocus={() => setIsOpen(true)}
                        autoComplete="off"
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-2.5">
                        {hasValueOrDraft && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleClear();
                                }}
                                title="ล้างข้อมูล (ไม่เลือก)"
                                aria-label="ล้างข้อมูล"
                                className="p-0.5 rounded-full text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                                <XIcon className="h-3.5 w-3.5" />
                            </button>
                        )}
                        <ChevronDownIcon className="h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>
                </div>

                {isOpen && (
                    <ul className="neu-dropdown-menu absolute z-50 w-full bg-white shadow-xl max-h-60 rounded-xl py-1 text-sm ring-1 ring-black ring-opacity-5 overflow-auto focus:outline-none mt-1 border border-slate-100">
                        {(selectedValue !== '' || isManualMode) && (
                            <li
                                className="neu-dropdown-item cursor-pointer select-none relative py-2.5 px-4 text-slate-500 hover:bg-rose-50 hover:text-rose-600 border-b border-slate-100 italic transition-colors"
                                onClick={handleClear}
                            >
                                -- ไม่เลือก (ล้างค่า) --
                            </li>
                        )}
                        {filteredOptions.length === 0 ? (
                            <li className="px-4 py-2 text-slate-400 italic">ไม่พบตัวเลือก</li>
                        ) : (
                            filteredOptions.map((opt, idx) => {
                                const isOptSelected = (opt === 'อื่นๆ ระบุ' && isManualMode) || (opt === selectedValue && !isManualMode);
                                return (
                                    <li
                                        key={`${opt}-${idx}`}
                                        className={`neu-dropdown-item cursor-pointer select-none relative py-2.5 px-4 hover:bg-emerald-50 transition-colors ${isOptSelected ? 'neu-dropdown-item-active bg-emerald-50 text-emerald-700 font-bold' : 'text-slate-700'}`}
                                        onClick={() => handleOptionClick(opt)}
                                    >
                                        {opt}
                                    </li>
                                );
                            })
                        )}
                    </ul>
                )}
            </div>

            {isManualMode && (
                <div className="animate-in fade-in slide-in-from-top-1 duration-200 p-3 bg-emerald-50/50 rounded-xl border border-emerald-100 ring-1 ring-emerald-500/10">
                    <label className="text-[10px] font-bold text-emerald-600 uppercase mb-1.5 block px-1 tracking-wider">โปรดระบุชื่อโรงพยาบาล</label>
                    <input
                        type="text"
                        className={inputClass + " border-emerald-200 focus:ring-emerald-500/30 focus:border-emerald-500 bg-white"}
                        placeholder="ระบุชื่อโรงพยาบาลที่นี่..."
                        value={selectedValue}
                        onChange={(e) => onSelect(e.target.value)}
                        autoFocus
                    />
                </div>
            )}
        </div>
    );
};
