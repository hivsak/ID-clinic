
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Patient, MedicalEventType } from '../types';
import { determineHbvStatus, determineHcvStatus, formatThaiDateBE, getThailandTodayISO } from './utils';
import { SearchIcon, ChevronDownIcon, ChevronLeftIcon } from './icons';
import { DateInput } from './DateInput';
import { useUiThemePreference } from '../services/uiPreference';
import { NeuTickBar } from './NeuTickBar';

interface ReportsProps {
    patients: Patient[];
}

const Card: React.FC<{ title: string; value: number | string; subtitle?: string; className?: string; onClick?: () => void }> = ({ title, value, subtitle, className = "bg-white", onClick }) => (
    <div 
        onClick={onClick}
        className={`p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-center items-center text-center transition-all ${onClick ? 'cursor-pointer hover:shadow-md hover:scale-[1.02] active:scale-95' : ''} ${className}`}
    >
        <h3 className="text-sm font-medium opacity-80 uppercase tracking-wider">{title}</h3>
        <p className="text-3xl font-bold mt-2">{value}</p>
        {subtitle && <p className="text-xs opacity-60 mt-1">{subtitle}</p>}
    </div>
);

// --- Donut Chart Component ---
const DonutChart: React.FC<{
    data: { label: string; count: number; color: string; id?: string }[];
    onSliceClick?: (id: string) => void;
    showCallout?: boolean;
}> = ({ data, onSliceClick, showCallout = false }) => {
    const total = data.reduce((acc, cur) => acc + cur.count, 0);
    const radius = 70;
    const innerRadius = 50;
    const center = 100;
    let accumulatedAngle = 0;

    const donutWrapRef = useRef<HTMLDivElement>(null);
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
    const [wrapRect, setWrapRect] = useState<DOMRect | null>(null);

    const activeIndex = hoveredIndex !== null ? hoveredIndex : pinnedIndex;

    const updateRect = () => {
        if (donutWrapRef.current) {
            setWrapRect(donutWrapRef.current.getBoundingClientRect());
        }
    };

    useEffect(() => {
        setHoveredIndex(null);
        setPinnedIndex(null);
    }, [data.length, total]);

    useEffect(() => {
        if (!showCallout || activeIndex === null) return;
        updateRect();
        const handleReposition = () => updateRect();
        window.addEventListener('scroll', handleReposition, true);
        window.addEventListener('resize', handleReposition);
        return () => {
            window.removeEventListener('scroll', handleReposition, true);
            window.removeEventListener('resize', handleReposition);
        };
    }, [showCallout, activeIndex]);

    useEffect(() => {
        if (!showCallout || pinnedIndex === null) return;
        const handleOutsidePointerDown = (e: PointerEvent) => {
            if (donutWrapRef.current && !donutWrapRef.current.contains(e.target as Node)) {
                setPinnedIndex(null);
            }
        };
        document.addEventListener('pointerdown', handleOutsidePointerDown);
        return () => {
            document.removeEventListener('pointerdown', handleOutsidePointerDown);
        };
    }, [showCallout, pinnedIndex]);

    if (total === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-gray-400 italic">
                ไม่มีข้อมูลในช่วงเวลาที่เลือก
            </div>
        );
    }

    interface SliceMeta {
        index: number;
        item: { label: string; count: number; color: string; id?: string };
        percentage: number;
        isRightSide: boolean;
        yRatio: number;
    }

    const sliceMetas: Record<number, SliceMeta> = {};

    const slices = data.map((item, index) => {
        if (item.count === 0) return null;

        const percentage = item.count / total;
        const startAngle = accumulatedAngle;
        const endAngle = accumulatedAngle + percentage;
        accumulatedAngle += percentage;

        const midFraction = percentage > 0.999 ? 0.25 : (startAngle + endAngle) / 2;
        const midRad = 2 * Math.PI * midFraction - Math.PI / 2;
        const cos = Math.cos(midRad);
        const sin = Math.sin(midRad);
        const isRightSide = cos >= 0;
        const rawYRatio = (center + ((radius + innerRadius) / 2) * sin) / (center * 2);
        const yRatio = Math.min(0.82, Math.max(0.18, rawYRatio));

        sliceMetas[index] = {
            index,
            item,
            percentage,
            isRightSide,
            yRatio,
        };

        const isHovered = showCallout && activeIndex === index;
        const isDimmed = showCallout && activeIndex !== null && activeIndex !== index;

        const handlePointerEnter = (e: React.PointerEvent) => {
            if (!showCallout || e.pointerType === 'touch') return;
            updateRect();
            setHoveredIndex(index);
        };
        const handlePointerLeave = (e: React.PointerEvent) => {
            if (!showCallout || e.pointerType === 'touch') return;
            setHoveredIndex((prev) => (prev === index ? null : prev));
        };
        const handleSliceTap = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (!showCallout) {
                if (item.id) onSliceClick?.(item.id);
                return;
            }
            updateRect();
            setHoveredIndex(null);
            setPinnedIndex((prev) => (prev === index ? null : index));
        };

        if (percentage > 0.999) {
            return (
                <circle
                    key={item.label}
                    cx={center}
                    cy={center}
                    r={(radius + innerRadius) / 2}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={radius - innerRadius}
                    onClick={handleSliceTap}
                    onPointerEnter={handlePointerEnter}
                    onPointerLeave={handlePointerLeave}
                    className="cursor-pointer transition-all duration-200"
                    style={{
                        opacity: isDimmed ? 0.55 : 1,
                        filter: isHovered ? 'drop-shadow(0 4px 10px rgba(0,0,0,0.18))' : undefined,
                    }}
                >
                    {!showCallout && <title>{`${item.label}: ${item.count} (${(percentage * 100).toFixed(1)}%)`}</title>}
                </circle>
            );
        }

        const getCoords = (percent: number, r: number) => {
            const x = center + r * Math.cos(2 * Math.PI * percent - Math.PI / 2);
            const y = center + r * Math.sin(2 * Math.PI * percent - Math.PI / 2);
            return [x, y];
        };

        const [startX, startY] = getCoords(startAngle, radius);
        const [endX, endY] = getCoords(endAngle, radius);
        const [startInnerX, startInnerY] = getCoords(startAngle, innerRadius);
        const [endInnerX, endInnerY] = getCoords(endAngle, innerRadius);

        const largeArcFlag = percentage > 0.5 ? 1 : 0;

        const pathData = [
            `M ${startX} ${startY}`,
            `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endX} ${endY}`,
            `L ${endInnerX} ${endInnerY}`,
            `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${startInnerX} ${startInnerY}`,
            `Z`
        ].join(' ');

        return (
            <path
                key={item.label}
                d={pathData}
                fill={item.color}
                onClick={handleSliceTap}
                onPointerEnter={handlePointerEnter}
                onPointerLeave={handlePointerLeave}
                className={`transition-all duration-200 cursor-pointer ${!showCallout ? 'hover:opacity-80' : ''}`}
                style={{
                    opacity: isDimmed ? 0.52 : 1,
                    transform: isHovered ? 'scale(1.035)' : 'scale(1)',
                    transformOrigin: `${center}px ${center}px`,
                    filter: isHovered ? 'drop-shadow(0 4px 10px rgba(0,0,0,0.18))' : undefined,
                }}
            >
                {!showCallout && <title>{`${item.label}: ${item.count} (${(percentage * 100).toFixed(1)}%)`}</title>}
            </path>
        );
    });

    const activeSlice = showCallout && activeIndex !== null ? sliceMetas[activeIndex] : undefined;

    let calloutNode: React.ReactNode = null;
    if (activeSlice && wrapRect && typeof document !== 'undefined') {
        const vw = window.innerWidth;
        const estimatedWidth = 164;
        const gap = 10;
        let placeRight = activeSlice.isRightSide;

        if (placeRight && wrapRect.right + gap + estimatedWidth > vw - 8 && wrapRect.left - gap - estimatedWidth >= 8) {
            placeRight = false;
        } else if (!placeRight && wrapRect.left - gap - estimatedWidth < 8 && wrapRect.right + gap + estimatedWidth <= vw - 8) {
            placeRight = true;
        }

        const anchorX = placeRight
            ? Math.min(wrapRect.right + gap, vw - estimatedWidth - 8)
            : Math.max(wrapRect.left - gap, estimatedWidth + 8);
        const anchorY = Math.min(window.innerHeight - 44, Math.max(44, wrapRect.top + wrapRect.height * activeSlice.yRatio));

        calloutNode = createPortal(
            <div
                className="donut-chart-callout fixed z-[9999] pointer-events-none transition-all duration-150"
                style={{
                    left: `${anchorX}px`,
                    top: `${anchorY}px`,
                    transform: `translate(${placeRight ? '0%' : '-100%'}, -50%)`,
                }}
            >
                <div
                    className="relative px-3 py-2 rounded-2xl text-white min-w-[148px] max-w-[210px] border border-white/30"
                    style={{
                        background: `linear-gradient(135deg, ${activeSlice.item.color} 0%, ${activeSlice.item.color}dd 100%)`,
                        boxShadow: `0 10px 24px -4px ${activeSlice.item.color}66`,
                    }}
                >
                    <div className="flex items-center gap-2.5">
                        <div
                            className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0 shadow-sm font-extrabold text-xs"
                            style={{ color: activeSlice.item.color }}
                        >
                            {activeSlice.item.count}
                        </div>
                        <div className="leading-tight min-w-0">
                            <p className="text-xs font-bold text-white truncate">{activeSlice.item.label}</p>
                            <p className="text-[10px] text-white/90 whitespace-nowrap">
                                {activeSlice.item.count} ราย ({(activeSlice.percentage * 100).toFixed(1)}%)
                            </p>
                        </div>
                    </div>
                    <div
                        className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 ${
                            placeRight ? '-left-1.5' : '-right-1.5'
                        }`}
                        style={{
                            backgroundColor: placeRight ? activeSlice.item.color : `${activeSlice.item.color}dd`,
                        }}
                    />
                </div>
            </div>,
            document.body
        );
    }

    return (
        <div className="flex flex-col items-center justify-center py-4">
            <div ref={donutWrapRef} className="neu-donut-wrap relative w-48 h-48">
                <svg viewBox="0 0 200 200" className="w-full h-full overflow-visible">
                    {slices}
                </svg>
                <div className="neu-donut-hub absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-3xl font-bold text-gray-700">{total}</span>
                    <span className="text-xs text-gray-500">Cases</span>
                </div>
                {calloutNode}
            </div>
            <div className="mt-6 grid grid-cols-1 gap-y-2 w-full max-w-xs mx-auto">
                {data.map((item, idx) => (
                    <button
                        key={item.label}
                        onClick={() => {
                            setHoveredIndex(null);
                            setPinnedIndex(null);
                            if (item.id) onSliceClick?.(item.id);
                        }}
                        onPointerEnter={(e) => {
                            if (showCallout && item.count > 0 && e.pointerType !== 'touch') {
                                updateRect();
                                setHoveredIndex(idx);
                            }
                        }}
                        onPointerLeave={(e) => {
                            if (showCallout && e.pointerType !== 'touch') {
                                setHoveredIndex((prev) => (prev === idx ? null : prev));
                            }
                        }}
                        className={`neu-donut-legend-btn flex justify-between items-center text-sm p-1.5 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer ${item.count === 0 ? 'opacity-40 grayscale' : ''}`}
                    >
                        <div className="flex items-center overflow-hidden">
                            <span className="w-3 h-3 rounded-full mr-2 flex-shrink-0" style={{ backgroundColor: item.color }}></span>
                            <span className="text-gray-600 truncate" title={item.label}>{item.label}</span>
                        </div>
                        <span className="font-semibold text-gray-800 ml-2">{item.count}</span>
                    </button>
                ))}
            </div>
        </div>
    );
};

// --- Constants & Utils ---
const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const GENERAL_LABELS = ['HIV', 'HBV', 'TPT', 'PrEP', 'PEP'];
const GENERAL_COLORS = { HIV: '#3b82f6', HBV: '#10b981', TPT: '#f97316', PrEP: '#6366f1', PEP: '#a855f7' };
const GENERAL_COLORS_NEU = { HIV: '#0284c7', HBV: '#059669', TPT: '#f59e0b', PrEP: '#0d9488', PEP: '#6366f1' };
const GENERAL_COLORS_GLASS = { HIV: '#0f766e', HBV: '#06b6d4', TPT: '#f59e0b', PrEP: '#a855f7', PEP: '#f43f5e' };
const SYPHILIS_SUBTYPES = ['Primary Syphilis', 'Secondary Syphilis', 'Early Syphilis', 'Late Latent Syphilis', 'Neuro Syphilis', 'Cardiovascular Syphilis', 'Congenital Syphilis', 'Syphilis (ไม่ทราบ)'];
const TB_SUBTYPES = ["Disemminated TB", "TB lung", "TB larynx", "TB lymphadinitis", "TB pleuritis", "TB pericarditis", "TB peritonitis", "Tb colitis", "TB meningitis", "Tuberculoma", "TB spine", "TB arthritis", "TB endophthalmitis", "TB Liver abscess", "TB splenic abscess", "TB muscle abscess", "TB Nephritis"];
const STD_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#f43f5e', '#881337'];

// --- General Trend Chart ---
const GeneralTrendChart: React.FC<{ patients: Patient[] }> = ({ patients }) => {
    const [uiTheme] = useUiThemePreference();
    const chartColors =
        uiTheme === 'glassmorphism'
            ? GENERAL_COLORS_GLASS
            : uiTheme === 'neumorphism'
            ? GENERAL_COLORS_NEU
            : GENERAL_COLORS;
    const dotStroke = uiTheme === 'neumorphism' ? '#f5f9fb' : '#ffffff';
    const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
    const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
    const [hoveredSeries, setHoveredSeries] = useState<string | null>(null);
    const [visibleCategories, setVisibleCategories] = useState<Set<string>>(new Set(GENERAL_LABELS));
    const svgRef = useRef<SVGSVGElement>(null);

    const toggleCategory = (cat: string) => {
        setVisibleCategories(prev => {
            const newSet = new Set(prev);
            if (newSet.has(cat)) newSet.delete(cat);
            else newSet.add(cat);
            return newSet;
        });
    };

    const { years, dataByYear } = useMemo(() => {
        const yrs = new Set<number>();
        const currentY = new Date().getFullYear();
        yrs.add(currentY);
        yrs.add(2025);
        yrs.add(2026); // Ensure 2569 BE is present

        const db: Record<number, Record<number, Record<string, number>>> = {};
        const add = (dateStr: string | undefined, category: string) => {
            if (!dateStr) return;
            const parts = dateStr.split('-');
            let y: number, m: number;
            if (parts.length >= 2) {
                 y = parseInt(parts[0], 10);
                 m = parseInt(parts[1], 10) - 1;
            } else {
                const d = new Date(dateStr);
                y = d.getFullYear();
                m = d.getMonth();
            }
            if (isNaN(y) || isNaN(m)) return;
            yrs.add(y);
            if (!db[y]) db[y] = {};
            if (!db[y][m]) db[y][m] = {};
            db[y][m][category] = (db[y][m][category] || 0) + 1;
        };

        patients.forEach(p => {
            const hivDiag = p.medicalHistory.find(e => e.type === MedicalEventType.DIAGNOSIS);
            if (hivDiag) add(hivDiag.date, 'HIV');
            p.hbvInfo?.hbsAgTests?.forEach(t => { if (t.result === 'Positive') add(t.date, 'HBV'); });
            p.medicalHistory.forEach(e => { if (e.type === MedicalEventType.PROPHYLAXIS && e.details.TPT) add(e.date, 'TPT'); });
            p.prepInfo?.records?.forEach(r => add(r.dateStart, 'PrEP'));
            p.pepInfo?.records?.forEach(r => add(r.date, 'PEP'));
        });
        return { years: Array.from(yrs).sort((a, b) => b - a), dataByYear: db };
    }, [patients]);

    const { monthlyData, maxCount } = useMemo(() => {
        const currentYearData = dataByYear[selectedYear] || {};
        let max = 0;
        const mData = Array.from({ length: 12 }, (_, i) => {
            const counts = currentYearData[i] || {};
            GENERAL_LABELS.forEach(cat => {
                if (visibleCategories.has(cat)) {
                    const c = counts[cat] || 0;
                    if (c > max) max = c;
                }
            });
            return { monthIndex: i, counts };
        });
        return { monthlyData: mData, maxCount: Math.max(max, 4) };
    }, [selectedYear, dataByYear, visibleCategories]);

    const svgHeight = 340;
    const svgWidth = 800;
    const padding = { top: 44, right: 24, bottom: 40, left: 42 };
    const chartWidth = svgWidth - padding.left - padding.right;
    const chartHeight = svgHeight - padding.top - padding.bottom;
    const baselineY = padding.top + chartHeight;
    const getX = (monthIndex: number) => padding.left + (monthIndex * (chartWidth / 11));
    const getY = (count: number) => padding.top + chartHeight - ((count / maxCount) * chartHeight);
    const getPath = (category: string) => {
        let d = '';
        monthlyData.forEach((data, i) => {
            const count = data.counts[category] || 0;
            const x = getX(i);
            const y = getY(count);
            if (i === 0) d += `M ${x} ${y}`;
            else d += ` L ${x} ${y}`;
        });
        return d;
    };
    const getAreaPath = (category: string) => {
        const line = getPath(category);
        if (!line) return '';
        return `${line} L ${getX(11)} ${baselineY} L ${getX(0)} ${baselineY} Z`;
    };

    const visibleList = GENERAL_LABELS.filter(c => visibleCategories.has(c));

    const handleMonthHover = (monthIdx: number, e: React.MouseEvent<SVGRectElement>) => {
        setHoveredMonth(monthIdx);
        if (!svgRef.current || visibleList.length === 0) return;
        const rect = svgRef.current.getBoundingClientRect();
        const svgY = ((e.clientY - rect.top) / rect.height) * svgHeight;
        let closestCat = visibleList[0];
        let bestScore = Infinity;
        visibleList.forEach(cat => {
            const val = monthlyData[monthIdx].counts[cat] || 0;
            const dist = Math.abs(svgY - getY(val));
            const score = val > 0 ? dist - 6 : dist + 10;
            if (score < bestScore) {
                bestScore = score;
                closestCat = cat;
            }
        });
        setHoveredSeries(closestCat);
    };

    const focusedSeries = useMemo(() => {
        if (hoveredMonth === null || visibleList.length === 0) return null;
        if (hoveredSeries && visibleCategories.has(hoveredSeries)) return hoveredSeries;
        const counts = monthlyData[hoveredMonth].counts;
        return visibleList.reduce((best, cat) => ((counts[cat] || 0) > (counts[best] || 0) ? cat : best), visibleList[0]);
    }, [hoveredMonth, hoveredSeries, visibleCategories, visibleList, monthlyData]);

    const focusedColor = focusedSeries ? chartColors[focusedSeries as keyof typeof chartColors] : '#10b981';
    const focusedCount = hoveredMonth !== null && focusedSeries ? (monthlyData[hoveredMonth].counts[focusedSeries] || 0) : 0;
    const otherActiveSeries = hoveredMonth !== null
        ? visibleList.filter(cat => cat !== focusedSeries && (monthlyData[hoveredMonth].counts[cat] || 0) > 0)
        : [];
    const calloutTranslateX = hoveredMonth !== null
        ? hoveredMonth <= 1
            ? '-18%'
            : hoveredMonth >= 10
            ? '-82%'
            : '-50%'
        : '-50%';
    const arrowLeftPct = hoveredMonth !== null
        ? hoveredMonth <= 1
            ? '18%'
            : hoveredMonth >= 10
            ? '82%'
            : '50%'
        : '50%';

    return (
         <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 h-full flex flex-col">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4">
                <h3 className="text-lg font-bold text-gray-800">แนวโน้มรายเดือน (Monthly Trends)</h3>
                {years.length > 0 && (
                    <div className="relative mt-2 sm:mt-0 flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-500 whitespace-nowrap">ปี พ.ศ.</span>
                         <select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))} className="appearance-none bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-emerald-500 focus:border-emerald-500 block w-full p-2.5 pr-8 min-w-[100px]">
                            {years.map(y => <option key={y} value={y}>{y + 543}</option>)}
                        </select>
                        <div className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 flex items-center px-2 text-gray-700 mt-3 sm:mt-0"><ChevronDownIcon /></div>
                    </div>
                )}
            </div>
            <div className="flex flex-wrap gap-2 mb-6">
                {GENERAL_LABELS.map(cat => {
                    const color = chartColors[cat as keyof typeof chartColors];
                    const isActive = visibleCategories.has(cat);
                    return (
                        <button key={cat} onClick={() => toggleCategory(cat)} className={`neu-chart-pill px-3 py-1.5 rounded-full text-xs font-medium transition-all border shadow-sm flex items-center gap-2 ${isActive ? `is-active text-white border-transparent` : 'is-off bg-white text-gray-400 border-gray-200 hover:bg-gray-50'}`} style={{ backgroundColor: isActive ? color : undefined, borderColor: isActive ? color : undefined }}>
                             <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-white' : 'bg-gray-300'}`}></span>{cat}
                        </button>
                    );
                })}
            </div>
            <div className="neu-chart-well relative w-full overflow-visible mt-auto">
                {hoveredMonth !== null && focusedSeries && (
                    <div
                        className="line-chart-callout absolute z-20 pointer-events-none transition-all duration-150"
                        style={{
                            left: `${(getX(hoveredMonth) / svgWidth) * 100}%`,
                            top: `${(getY(focusedCount) / svgHeight) * 100}%`,
                            transform: `translate(${calloutTranslateX}, calc(-100% - 14px))`,
                        }}
                    >
                        <div
                            className="relative px-3.5 py-2 rounded-2xl text-white min-w-[168px] border border-white/30"
                            style={{
                                background: `linear-gradient(135deg, ${focusedColor} 0%, ${focusedColor}dd 100%)`,
                                boxShadow: `0 10px 24px -4px ${focusedColor}66`,
                            }}
                        >
                            <div className="flex items-center gap-2.5">
                                <div
                                    className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0 shadow-sm font-extrabold text-xs"
                                    style={{ color: focusedColor }}
                                >
                                    {focusedCount}
                                </div>
                                <div className="leading-tight min-w-0">
                                    <p className="text-xs font-bold text-white truncate">{focusedSeries}</p>
                                    <p className="text-[10px] text-white/90 whitespace-nowrap">
                                        {THAI_MONTHS[hoveredMonth]} {selectedYear + 543} • {focusedCount} ราย
                                    </p>
                                </div>
                            </div>
                            {otherActiveSeries.length > 0 && (
                                <div className="mt-1.5 pt-1.5 border-t border-white/25 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-white/95">
                                    {otherActiveSeries.map(cat => (
                                        <span key={cat} className="inline-flex items-center gap-1 whitespace-nowrap">
                                            <span
                                                className="w-1.5 h-1.5 rounded-full bg-white/90 shrink-0"
                                                style={{ boxShadow: `0 0 0 1.5px ${chartColors[cat as keyof typeof chartColors]}` }}
                                            />
                                            <span className="font-medium">{cat}:</span>
                                            <span className="font-bold">{monthlyData[hoveredMonth].counts[cat] || 0}</span>
                                        </span>
                                    ))}
                                </div>
                            )}
                            <div
                                className="absolute -bottom-1.5 w-3 h-3 rotate-45 -translate-x-1/2"
                                style={{
                                    left: arrowLeftPct,
                                    backgroundColor: focusedColor,
                                }}
                            />
                        </div>
                    </div>
                )}
                <svg ref={svgRef} viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto font-sans text-xs overflow-visible">
                    <defs>
                        {GENERAL_LABELS.map(cat => {
                            const color = chartColors[cat as keyof typeof chartColors];
                            return (
                                <linearGradient key={`grad-${cat}`} id={`gen-area-${uiTheme}-${cat}`} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor={color} stopOpacity="0.22" />
                                    <stop offset="72%" stopColor={color} stopOpacity="0.06" />
                                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                                </linearGradient>
                            );
                        })}
                    </defs>
                    {Array.from({ length: 6 }).map((_, i) => {
                        const val = (maxCount / 5) * i;
                        const y = getY(val);
                        return (
                            <g key={i}>
                                <line x1={padding.left} y1={y} x2={svgWidth - padding.right} y2={y} stroke="#e5e7eb" strokeWidth="1" strokeDasharray="3 3" className="neu-chart-grid-line" />
                                <text x={padding.left - 10} y={y + 4} textAnchor="end" fill="#9ca3af">{Math.round(val)}</text>
                            </g>
                        );
                    })}
                    {THAI_MONTHS.map((m, i) => <text key={m} x={getX(i)} y={svgHeight - 10} textAnchor="middle" fill={hoveredMonth === i ? '#0f172a' : '#6b7280'} fontWeight={hoveredMonth === i ? '600' : '400'}>{m}</text>)}
                    {hoveredMonth !== null && (
                        <line
                            x1={getX(hoveredMonth)}
                            y1={padding.top}
                            x2={getX(hoveredMonth)}
                            y2={baselineY}
                            stroke="#cbd5e1"
                            strokeWidth="1.25"
                            strokeDasharray="3 3"
                        />
                    )}
                    {visibleList.map(cat => (
                        <path
                            key={`area-${cat}`}
                            d={getAreaPath(cat)}
                            fill={`url(#gen-area-${uiTheme}-${cat})`}
                            className="transition-all duration-300 pointer-events-none"
                        />
                    ))}
                    {visibleList.map(cat => (
                        <path
                            key={cat}
                            d={getPath(cat)}
                            fill="none"
                            stroke={chartColors[cat as keyof typeof chartColors]}
                            strokeWidth={focusedSeries === cat && hoveredMonth !== null ? '2.75' : '2.25'}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="transition-all duration-300 pointer-events-none"
                        />
                    ))}
                    {visibleList.map(cat => {
                        const color = chartColors[cat as keyof typeof chartColors];
                        return (
                            <g key={`dots-${cat}`} className="pointer-events-none">
                                {monthlyData.map((d, i) => {
                                    const val = d.counts[cat] || 0;
                                    const isFocused = hoveredMonth === i && focusedSeries === cat;
                                    const isHoveredCol = hoveredMonth === i && val > 0;
                                    if (!val && !isFocused) return null;
                                    return (
                                        <circle
                                            key={i}
                                            cx={getX(i)}
                                            cy={getY(val)}
                                            r={isFocused ? 4.8 : isHoveredCol ? 4 : 3}
                                            fill={dotStroke}
                                            stroke={color}
                                            strokeWidth={isFocused ? 2.75 : 2}
                                        />
                                    );
                                })}
                            </g>
                        );
                    })}
                    {monthlyData.map((_, i) => (
                        <rect
                            key={`overlay-${i}`}
                            x={getX(i) - (chartWidth / 22)}
                            y={padding.top}
                            width={chartWidth / 11}
                            height={chartHeight}
                            fill="transparent"
                            className="cursor-pointer"
                            onMouseEnter={(e) => handleMonthHover(i, e)}
                            onMouseMove={(e) => handleMonthHover(i, e)}
                            onMouseLeave={() => { setHoveredMonth(null); setHoveredSeries(null); }}
                        />
                    ))}
                </svg>
            </div>
         </div>
    );
};

// --- STD Chart Component ---
const StdLineChart: React.FC<{ patients: Patient[] }> = ({ patients }) => {
    const [uiTheme] = useUiThemePreference();
    const dotStroke = uiTheme === 'neumorphism' ? '#f5f9fb' : '#ffffff';
    const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
    const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
    const [hoveredDisease, setHoveredDisease] = useState<string | null>(null);
    const [visibleDiseases, setVisibleDiseases] = useState<Set<string>>(new Set());
    const svgRef = useRef<SVGSVGElement>(null);

    const { years, dataByYear, allFoundDiseases } = useMemo(() => {
        const yrs = new Set<number>();
        const currentY = new Date().getFullYear();
        yrs.add(currentY);
        yrs.add(2025);
        yrs.add(2026); // Ensure 2569 BE is present

        const db: Record<number, Record<number, Record<string, number>>> = {};
        const diseaseSet = new Set<string>();

        patients.forEach(p => {
            p.stdInfo?.records?.forEach(r => {
                if (!r.date) return;
                const d = new Date(r.date);
                const y = d.getFullYear(), m = d.getMonth();
                if (isNaN(y) || isNaN(m)) return;
                yrs.add(y);
                if (!db[y]) db[y] = {};
                if (!db[y][m]) db[y][m] = {};
                r.diseases.forEach(disease => {
                    let dName = disease;
                    if (SYPHILIS_SUBTYPES.includes(disease)) dName = 'Syphilis';
                    db[y][m][dName] = (db[y][m][dName] || 0) + 1;
                    diseaseSet.add(dName);
                });
            });
        });
        return { 
            years: Array.from(yrs).sort((a, b) => b - a), 
            dataByYear: db,
            allFoundDiseases: Array.from(diseaseSet).sort()
        };
    }, [patients]);

    const { monthlyData } = useMemo(() => {
        const currentYearData = dataByYear[selectedYear] || {};
        const mData = Array.from({ length: 12 }, (_, i) => {
            return { monthIndex: i, details: currentYearData[i] || {} };
        });
        
        // Initial setup: Show all diseases by default if none are hidden yet
        if (visibleDiseases.size === 0 && allFoundDiseases.length > 0) {
            setVisibleDiseases(new Set(allFoundDiseases));
        }

        return { monthlyData: mData };
    }, [selectedYear, dataByYear, allFoundDiseases]);

    const toggleDisease = (d: string) => {
        setVisibleDiseases(prev => {
            const next = new Set(prev);
            if (next.has(d)) next.delete(d);
            else next.add(d);
            return next;
        });
    };

    const maxCount = useMemo(() => {
        let max = 0;
        monthlyData.forEach(m => {
             allFoundDiseases.forEach(d => {
                 if (visibleDiseases.has(d)) {
                    const count = m.details[d] || 0;
                    if (count > max) max = count;
                 }
             });
        });
        return Math.max(max, 4);
    }, [monthlyData, allFoundDiseases, visibleDiseases]);

    const svgHeight = 340;
    const svgWidth = 800;
    const padding = { top: 44, right: 24, bottom: 40, left: 42 };
    const chartWidth = svgWidth - padding.left - padding.right;
    const chartHeight = svgHeight - padding.top - padding.bottom;
    const baselineY = padding.top + chartHeight;

    const getX = (monthIndex: number) => padding.left + (monthIndex * (chartWidth / 11));
    const getY = (count: number) => padding.top + chartHeight - ((count / maxCount) * chartHeight);

    const visibleDiseaseList = allFoundDiseases.filter(d => visibleDiseases.has(d));

    const handleMonthHover = (monthIdx: number, e: React.MouseEvent<SVGRectElement>) => {
        setHoveredMonth(monthIdx);
        if (!svgRef.current || visibleDiseaseList.length === 0) return;
        const rect = svgRef.current.getBoundingClientRect();
        const svgY = ((e.clientY - rect.top) / rect.height) * svgHeight;
        let closestDisease = visibleDiseaseList[0];
        let bestScore = Infinity;
        visibleDiseaseList.forEach(d => {
            const val = monthlyData[monthIdx].details[d] || 0;
            const dist = Math.abs(svgY - getY(val));
            const score = val > 0 ? dist - 6 : dist + 10;
            if (score < bestScore) {
                bestScore = score;
                closestDisease = d;
            }
        });
        setHoveredDisease(closestDisease);
    };

    const focusedDisease = useMemo(() => {
        if (hoveredMonth === null || visibleDiseaseList.length === 0) return null;
        if (hoveredDisease && visibleDiseases.has(hoveredDisease)) return hoveredDisease;
        const details = monthlyData[hoveredMonth].details;
        return visibleDiseaseList.reduce((best, d) => ((details[d] || 0) > (details[best] || 0) ? d : best), visibleDiseaseList[0]);
    }, [hoveredMonth, hoveredDisease, visibleDiseases, visibleDiseaseList, monthlyData]);

    const focusedColor = focusedDisease
        ? STD_COLORS[allFoundDiseases.indexOf(focusedDisease) % STD_COLORS.length]
        : '#ef4444';
    const focusedCount = hoveredMonth !== null && focusedDisease ? (monthlyData[hoveredMonth].details[focusedDisease] || 0) : 0;
    const otherActiveDiseases = hoveredMonth !== null
        ? visibleDiseaseList.filter(d => d !== focusedDisease && (monthlyData[hoveredMonth].details[d] || 0) > 0)
        : [];
    const calloutTranslateX = hoveredMonth !== null
        ? hoveredMonth <= 1
            ? '-18%'
            : hoveredMonth >= 10
            ? '-82%'
            : '-50%'
        : '-50%';
    const arrowLeftPct = hoveredMonth !== null
        ? hoveredMonth <= 1
            ? '18%'
            : hoveredMonth >= 10
            ? '82%'
            : '50%'
        : '50%';

    return (
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 h-full flex flex-col">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4">
                <h3 className="text-lg font-bold text-gray-800">แนวโน้มโรคติดต่อทางเพศสัมพันธ์ (STD Trend)</h3>
                {years.length > 0 && (
                    <div className="relative mt-2 sm:mt-0 flex items-center gap-2">
                         <span className="text-sm font-medium text-gray-500 whitespace-nowrap">ปี พ.ศ.</span>
                         <select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))} className="appearance-none bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-emerald-500 focus:border-emerald-500 block w-full p-2.5 pr-8 min-w-[100px]">
                            {years.map(y => <option key={y} value={y}>{y + 543}</option>)}
                        </select>
                        <div className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 flex items-center px-2 text-gray-700 mt-3 sm:mt-0"><ChevronDownIcon /></div>
                    </div>
                )}
            </div>

            {allFoundDiseases.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-6">
                    {allFoundDiseases.map((d, idx) => {
                        const color = STD_COLORS[idx % STD_COLORS.length];
                        const isActive = visibleDiseases.has(d);
                        return (
                            <button 
                                key={d} 
                                onClick={() => toggleDisease(d)} 
                                className={`neu-chart-pill px-3 py-1.5 rounded-full text-xs font-medium transition-all border shadow-sm flex items-center gap-2 ${isActive ? `is-active text-white border-transparent` : 'is-off bg-white text-gray-400 border-gray-200 hover:bg-gray-50'}`} 
                                style={{ backgroundColor: isActive ? color : undefined, borderColor: isActive ? color : undefined }}
                            >
                                <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-white' : 'bg-gray-300'}`}></span>{d}
                            </button>
                        );
                    })}
                </div>
            )}

            {allFoundDiseases.length === 0 ? <div className="h-64 flex items-center justify-center text-gray-400 italic bg-gray-50 rounded-xl border border-dashed mt-auto">ไม่มีข้อมูล STD ในฐานข้อมูล</div> : (
                <div className="neu-chart-well relative overflow-visible mt-auto">
                    {hoveredMonth !== null && focusedDisease && (
                        <div
                            className="line-chart-callout absolute z-20 pointer-events-none transition-all duration-150"
                            style={{
                                left: `${(getX(hoveredMonth) / svgWidth) * 100}%`,
                                top: `${(getY(focusedCount) / svgHeight) * 100}%`,
                                transform: `translate(${calloutTranslateX}, calc(-100% - 14px))`,
                            }}
                        >
                            <div
                                className="relative px-3.5 py-2 rounded-2xl text-white min-w-[174px] border border-white/30"
                                style={{
                                    background: `linear-gradient(135deg, ${focusedColor} 0%, ${focusedColor}dd 100%)`,
                                    boxShadow: `0 10px 24px -4px ${focusedColor}66`,
                                }}
                            >
                                <div className="flex items-center gap-2.5">
                                    <div
                                        className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0 shadow-sm font-extrabold text-xs"
                                        style={{ color: focusedColor }}
                                    >
                                        {focusedCount}
                                    </div>
                                    <div className="leading-tight min-w-0">
                                        <p className="text-xs font-bold text-white truncate">{focusedDisease}</p>
                                        <p className="text-[10px] text-white/90 whitespace-nowrap">
                                            {THAI_MONTHS[hoveredMonth]} {selectedYear + 543} • {focusedCount} ราย
                                        </p>
                                    </div>
                                </div>
                                {otherActiveDiseases.length > 0 && (
                                    <div className="mt-1.5 pt-1.5 border-t border-white/25 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-white/95">
                                        {otherActiveDiseases.map(d => {
                                            const dColor = STD_COLORS[allFoundDiseases.indexOf(d) % STD_COLORS.length];
                                            return (
                                                <span key={d} className="inline-flex items-center gap-1 whitespace-nowrap">
                                                    <span
                                                        className="w-1.5 h-1.5 rounded-full bg-white/90 shrink-0"
                                                        style={{ boxShadow: `0 0 0 1.5px ${dColor}` }}
                                                    />
                                                    <span className="font-medium">{d}:</span>
                                                    <span className="font-bold">{monthlyData[hoveredMonth].details[d] || 0}</span>
                                                </span>
                                            );
                                        })}
                                    </div>
                                )}
                                <div
                                    className="absolute -bottom-1.5 w-3 h-3 rotate-45 -translate-x-1/2"
                                    style={{
                                        left: arrowLeftPct,
                                        backgroundColor: focusedColor,
                                    }}
                                />
                            </div>
                        </div>
                    )}
                    <svg ref={svgRef} viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto font-sans text-xs overflow-visible">
                        <defs>
                            {allFoundDiseases.map((disease, idx) => {
                                const color = STD_COLORS[idx % STD_COLORS.length];
                                return (
                                    <linearGradient key={`std-grad-${idx}`} id={`std-area-${idx}`} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={color} stopOpacity="0.22" />
                                        <stop offset="72%" stopColor={color} stopOpacity="0.06" />
                                        <stop offset="100%" stopColor={color} stopOpacity="0" />
                                    </linearGradient>
                                );
                            })}
                        </defs>
                        {Array.from({ length: 6 }).map((_, i) => {
                             const val = (maxCount / 5) * i;
                             const y = getY(val);
                             return (
                                <g key={i}>
                                    <line x1={padding.left} y1={y} x2={svgWidth - padding.right} y2={y} stroke="#e5e7eb" strokeWidth="1" strokeDasharray="3 3" className="neu-chart-grid-line" />
                                    <text x={padding.left - 10} y={y + 4} textAnchor="end" fill="#9ca3af">{Math.round(val)}</text>
                                </g>
                             );
                        })}
                        {THAI_MONTHS.map((m, i) => <text key={m} x={getX(i)} y={svgHeight - 10} textAnchor="middle" fill={hoveredMonth === i ? '#0f172a' : '#6b7280'} fontWeight={hoveredMonth === i ? '600' : '400'}>{m}</text>)}
                        {hoveredMonth !== null && (
                            <line
                                x1={getX(hoveredMonth)}
                                y1={padding.top}
                                x2={getX(hoveredMonth)}
                                y2={baselineY}
                                stroke="#cbd5e1"
                                strokeWidth="1.25"
                                strokeDasharray="3 3"
                            />
                        )}
                        {allFoundDiseases.map((disease, idx) => {
                            if (!visibleDiseases.has(disease)) return null;
                            const color = STD_COLORS[idx % STD_COLORS.length];
                            const linePath = monthlyData.map((m, i) => (i === 0 ? 'M' : 'L') + ` ${getX(i)} ${getY(m.details[disease] || 0)}`).join(' ');
                            const areaPath = `${linePath} L ${getX(11)} ${baselineY} L ${getX(0)} ${baselineY} Z`;
                            return (
                                <g key={disease} className="pointer-events-none">
                                    <path
                                        d={areaPath}
                                        fill={`url(#std-area-${idx})`}
                                        className="transition-all duration-500"
                                    />
                                    <path 
                                        d={linePath} 
                                        fill="none" 
                                        stroke={color} 
                                        strokeWidth={focusedDisease === disease && hoveredMonth !== null ? '2.75' : '2.25'} 
                                        strokeLinecap="round" 
                                        strokeLinejoin="round" 
                                        className="transition-all duration-500" 
                                    />
                                    {monthlyData.map((m, i) => {
                                        const val = m.details[disease] || 0;
                                        const isFocused = hoveredMonth === i && focusedDisease === disease;
                                        const isHoveredCol = hoveredMonth === i && val > 0;
                                        if (!val && !isFocused) return null;
                                        return (
                                            <circle
                                                key={i}
                                                cx={getX(i)}
                                                cy={getY(val)}
                                                r={isFocused ? 4.8 : isHoveredCol ? 4 : 3.2}
                                                fill={dotStroke}
                                                stroke={color}
                                                strokeWidth={isFocused ? 2.75 : 2}
                                            />
                                        );
                                    })}
                                </g>
                            );
                        })}
                        {monthlyData.map((_, i) => (
                            <rect
                                key={`overlay-${i}`}
                                x={getX(i) - (chartWidth / 22)}
                                y={padding.top}
                                width={chartWidth / 11}
                                height={chartHeight}
                                fill="transparent"
                                className="cursor-pointer"
                                onMouseEnter={(e) => handleMonthHover(i, e)}
                                onMouseMove={(e) => handleMonthHover(i, e)}
                                onMouseLeave={() => { setHoveredMonth(null); setHoveredDisease(null); }}
                            />
                        ))}
                    </svg>
                </div>
            )}
        </div>
    );
};

// --- Patient List View for Reports ---
const PatientGroupList: React.FC<{ title: string; patients: any[]; onBack: () => void; type?: string }> = ({ title, patients, onBack, type }) => (
    <div className="space-y-6 animate-fade-in-up">
        <div className="flex items-center justify-between bg-white p-4 rounded-xl shadow-sm border border-gray-100">
             <div className="flex items-center gap-3">
                <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500">
                    <ChevronLeftIcon />
                </button>
                <h3 className="text-xl font-bold text-gray-800">{title} ({patients.length} ราย)</h3>
            </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 uppercase font-semibold">
                    <tr>
                        <th className="px-6 py-4">HN</th>
                        <th className="px-6 py-4">ชื่อ-นามสกุล</th>
                        {type === 'HBV' ? (
                            <>
                                <th className="px-6 py-4">วันตรวจ HBsAg</th>
                                <th className="px-6 py-4 text-center">ผลตรวจ</th>
                            </>
                        ) : type === 'TPT' ? (
                            <>
                                <th className="px-6 py-4">วันเริ่ม TPT</th>
                                <th className="px-6 py-4">สูตรยา</th>
                            </>
                        ) : type === 'STD' ? (
                            <>
                                <th className="px-6 py-4">วันที่วินิจฉัย</th>
                                <th className="px-6 py-4">โรคที่พบ</th>
                            </>
                        ) : type === 'PREP' || type === 'PEP' ? (
                            <>
                                <th className="px-6 py-4">วันที่รับบริการ</th>
                                <th className="px-6 py-4">ประเภท/รายละเอียด</th>
                            </>
                        ) : (
                            <>
                                <th className="px-6 py-4">วันวินิจฉัย HIV</th>
                                <th className="px-6 py-4">วันเริ่มยา ART</th>
                                <th className="px-6 py-4 text-center">ระยะเวลา (วัน)</th>
                                <th className="px-6 py-4">สถานะ OI</th>
                            </>
                        )}
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                    {patients.map((p, idx) => (
                        <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                            <td className="px-6 py-4 font-medium text-emerald-700">{p.hn}</td>
                            <td className="px-6 py-4 font-semibold text-gray-800">{p.name}</td>
                            {type === 'HBV' ? (
                                <>
                                    <td className="px-6 py-4 text-gray-600">{formatThaiDateBE(p.date)}</td>
                                    <td className="px-6 py-4 text-center"><span className="px-2 py-1 rounded bg-red-50 text-red-700 font-bold text-xs">{p.result}</span></td>
                                </>
                            ) : type === 'TPT' ? (
                                <>
                                    <td className="px-6 py-4 text-gray-600">{formatThaiDateBE(p.date)}</td>
                                    <td className="px-6 py-4 font-medium text-blue-700">{p.regimen}</td>
                                </>
                            ) : type === 'STD' ? (
                                <>
                                    <td className="px-6 py-4 text-gray-600">{formatThaiDateBE(p.date)}</td>
                                    <td className="px-6 py-4 text-gray-800">{p.diseases?.join(', ')}</td>
                                </>
                            ) : type === 'PREP' || type === 'PEP' ? (
                                <>
                                    <td className="px-6 py-4 text-gray-600">{formatThaiDateBE(p.date)}</td>
                                    <td className="px-6 py-4 font-medium text-indigo-700">{p.detail}</td>
                                </>
                            ) : (
                                <>
                                    <td className="px-6 py-4 text-gray-600">{formatThaiDateBE(p.diagDate)}</td>
                                    <td className="px-6 py-4 text-gray-600">{formatThaiDateBE(p.startDate)}</td>
                                    <td className="px-6 py-4 text-center font-bold text-gray-900 bg-gray-50/50">{p.diffDays}</td>
                                    <td className="px-6 py-4">
                                        {p.hasOi ? (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-700">มีประวัติ OI</span>
                                        ) : (
                                            <span className="text-gray-400 text-xs">ไม่มี OI</span>
                                        )}
                                    </td>
                                </>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    </div>
);

// --- MAIN COMPONENT ---
export const Reports: React.FC<ReportsProps> = ({ patients }) => {
    const [uiTheme] = useUiThemePreference();
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [activeGroup, setActiveGroup] = useState<{ title: string; patients: any[]; type?: string } | null>(null);

    const stats = useMemo(() => {
        const s = {
            totalPatients: patients.length,
            lists: {
                hivNew: [] as any[],
                hbv: [] as any[],
                tpt: [] as any[],
                prep: [] as any[],
                pep: [] as any[],
                std: [] as any[],
                hcv: {} as Record<string, any[]>,
                syphilis: {} as Record<string, any[]>,
                oi: {} as Record<string, any[]>,
                tb: {} as Record<string, any[]>
            },
            totalHiv: 0,
            hbv: { positive: 0 },
            hcv: { waitForTest: 0, clearedSpontaneously: 0, treating: 0, treatmentFailed: 0, cured: 0, activeHcv: 0, totalPositiveDiagnostic: 0 },
            tpt: 0,
            std: { totalDiagnoses: 0, syphilisBreakdown: {} as Record<string, number> },
            tbBreakdown: {} as Record<string, number>,
            oiBreakdown: {} as Record<string, number>,
            prep: 0,
            pep: 0,
            earlyArt: {
                totalDays: 0,
                validCount: 0,
                groups: {
                    early: [] as any[],
                    lateWithOi: [] as any[],
                    lateTrue: [] as any[], // Late without OIs
                    elsewhere: [] as any[]
                },
                sums: {
                    earlyDays: 0,
                    lateWithOiDays: 0,
                    lateTrueDays: 0
                }
            },
            referredElsewhere: [] as any[]
        };

        const isInRange = (dateStr?: string) => {
            if (!dateStr) return false;
            const d = new Date(dateStr).getTime();
            const start = startDate ? new Date(startDate).getTime() : -Infinity;
            const endFinal = endDate ? new Date(endDate).setHours(23,59,59,999) : Infinity;
            return d >= start && d <= endFinal;
        };

        patients.forEach(p => {
            const hivDiagEvent = p.medicalHistory.find(e => e.type === MedicalEventType.DIAGNOSIS);
            const firstArtEvent = [...p.medicalHistory].filter(e => e.type === MedicalEventType.ART_START).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
            const hasOiHistory = p.medicalHistory.some(e => e.type === MedicalEventType.OPPORTUNISTIC_INFECTION);

            if (hivDiagEvent && isInRange(hivDiagEvent.date)) {
                s.totalHiv++;
                const pData = { hn: p.hn, name: `${p.firstName} ${p.lastName}`, diagDate: hivDiagEvent.date, startDate: firstArtEvent?.date || '', diffDays: '-', hasOi: hasOiHistory };
                
                // Check if treatment started elsewhere
                if (p.สถานที่เริ่มการรักษาครั้งแรก === 'ที่อื่น') {
                    s.earlyArt.groups.elsewhere.push(pData);
                    s.referredElsewhere.push(pData);
                } else {
                    // Treatment at Mahasarakham (or not specified yet, default to Mahasarakham)
                    const isMhs = p.สถานที่เริ่มการรักษาครั้งแรก === 'โรงพยาบาลมหาสารคาม' || !p.สถานที่เริ่มการรักษาครั้งแรก;

                    if (isMhs && firstArtEvent) {
                        const diagDate = new Date(hivDiagEvent.date), startDateObj = new Date(firstArtEvent.date);
                        const diffTime = startDateObj.getTime() - diagDate.getTime();
                        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                        pData.diffDays = diffDays.toString();

                        if (diffDays >= 0) {
                            s.earlyArt.totalDays += diffDays;
                            s.earlyArt.validCount++;

                            // Calculate category automatically
                            // 1. Early (MHS): <= 7 days
                            // 2. Late (OIs) (MHS): > 7 days AND had OI before or on ART start date
                            // 3. Late (No OIs) (MHS): > 7 days AND no OI before or on ART start date
                            
                            const hasOiAtInitiation = p.medicalHistory.some(e => 
                                e.type === MedicalEventType.OPPORTUNISTIC_INFECTION && 
                                new Date(e.date).getTime() <= startDateObj.getTime()
                            );

                            if (diffDays <= 7) {
                                s.earlyArt.groups.early.push(pData);
                                s.earlyArt.sums.earlyDays += diffDays;
                            } else if (hasOiAtInitiation) {
                                s.earlyArt.groups.lateWithOi.push(pData);
                                s.earlyArt.sums.lateWithOiDays += diffDays;
                            } else {
                                s.earlyArt.groups.lateTrue.push(pData);
                                s.earlyArt.sums.lateTrueDays += diffDays;
                            }
                        }
                    }
                }
                s.lists.hivNew.push(pData);
            }

            const hbvTestsInRange = p.hbvInfo?.hbsAgTests?.filter(t => t.result === 'Positive' && isInRange(t.date)) || [];
            if (determineHbvStatus(p).text === 'เป็น HBV' && (hbvTestsInRange.length > 0 || (!startDate && !endDate))) {
                s.hbv.positive++;
                const latestTest = [...(p.hbvInfo?.hbsAgTests || [])].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
                s.lists.hbv.push({ hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: latestTest?.date || '', result: latestTest?.result || 'Positive' });
            }
            
            const hcvStatus = determineHcvStatus(p);
            let countThisHcv = !startDate && !endDate;
            if (!countThisHcv) {
                const latestTest = [...(p.hcvInfo?.hcvTests || [])].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
                if (latestTest && isInRange(latestTest.date)) countThisHcv = true;
            }
            if (countThisHcv && hcvStatus.text !== 'ไม่มีข้อมูล' && hcvStatus.text !== 'ไม่เป็น HCV') {
                s.hcv.totalPositiveDiagnostic++;
                const pData = { hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: '-', result: hcvStatus.text };
                const latestTest = [...(p.hcvInfo?.hcvTests || [])].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
                if (latestTest) pData.date = latestTest.date;

                if (hcvStatus.text === 'รอการตรวจเพิ่มเติม') { s.hcv.waitForTest++; (s.lists.hcv['รอการตรวจเพิ่มเติม'] = s.lists.hcv['รอการตรวจเพิ่มเติม'] || []).push(pData); }
                else if (hcvStatus.text === 'เคยเป็น HCV หายเอง') { s.hcv.clearedSpontaneously++; (s.lists.hcv['เคยเป็น HCV หายเอง'] = s.lists.hcv['เคยเป็น HCV หายเอง'] || []).push(pData); }
                else if (hcvStatus.text === 'กำลังรักษา HCV') { s.hcv.treating++; (s.lists.hcv['กำลังรักษา HCV'] = s.lists.hcv['กำลังรักษา HCV'] || []).push(pData); }
                else if (hcvStatus.text === 'เป็น HCV รักษาแล้วไม่หาย') { s.hcv.treatmentFailed++; (s.lists.hcv['เป็น HCV รักษาแล้วไม่หาย'] = s.lists.hcv['เป็น HCV รักษาแล้วไม่หาย'] || []).push(pData); }
                else if (hcvStatus.text === 'เคยเป็น HCV รักษาหายแล้ว') { s.hcv.cured++; (s.lists.hcv['เคยเป็น HCV รักษาหายแล้ว'] = s.lists.hcv['เคยเป็น HCV รักษาหายแล้ว'] || []).push(pData); }
                else if (hcvStatus.text === 'เป็น HCV') { s.hcv.activeHcv++; (s.lists.hcv['เป็น HCV'] = s.lists.hcv['เป็น HCV'] || []).push(pData); }
            }

            const tptEventsInRange = p.medicalHistory.filter(e => e.type === MedicalEventType.PROPHYLAXIS && e.details.TPT && isInRange(e.date));
            if (tptEventsInRange.length > 0) {
                s.tpt += tptEventsInRange.length;
                tptEventsInRange.forEach(e => {
                    s.lists.tpt.push({ hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: e.date, regimen: e.details['สูตร TPT'] || 'ได้รับ TPT' });
                });
            }

            p.medicalHistory.filter(e => e.type === MedicalEventType.OPPORTUNISTIC_INFECTION && isInRange(e.date)).forEach(e => {
                const infections = e.details.infections || []; if (e.details.โรค) infections.push(e.details.โรค);
                const uniqueInfs = new Set(infections);
                const pData = { hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: e.date, diseases: infections };
                uniqueInfs.forEach((inf: any) => {
                    if (TB_SUBTYPES.includes(inf)) {
                        s.tbBreakdown[inf] = (s.tbBreakdown[inf] || 0) + 1;
                        (s.lists.tb[inf] = s.lists.tb[inf] || []).push(pData);
                    }
                    if (TB_SUBTYPES.includes(inf) || inf === 'Tuberculosis') {
                        s.oiBreakdown['Tuberculosis'] = (s.oiBreakdown['Tuberculosis'] || 0) + 1;
                        (s.lists.oi['Tuberculosis'] = s.lists.oi['Tuberculosis'] || []).push(pData);
                    } else {
                        s.oiBreakdown[inf] = (s.oiBreakdown[inf] || 0) + 1;
                        (s.lists.oi[inf] = s.lists.oi[inf] || []).push(pData);
                    }
                });
            });

            const stdRecordsInRange = p.stdInfo?.records?.filter(rec => isInRange(rec.date)) || [];
            if (stdRecordsInRange.length > 0) {
                stdRecordsInRange.forEach(rec => {
                    s.std.totalDiagnoses += rec.diseases.length;
                    const pData = { hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: rec.date, diseases: rec.diseases };
                    rec.diseases.forEach(d => { 
                        if (SYPHILIS_SUBTYPES.includes(d)) {
                            s.std.syphilisBreakdown[d] = (s.std.syphilisBreakdown[d] || 0) + 1; 
                            (s.lists.syphilis[d] = s.lists.syphilis[d] || []).push(pData);
                        }
                    });
                    s.lists.std.push(pData);
                });
            }

            const prepInRange = p.prepInfo?.records?.filter(r => isInRange(r.dateStart)) || [];
            if (prepInRange.length > 0) {
                s.prep += prepInRange.length;
                prepInRange.forEach(r => s.lists.prep.push({ hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: r.dateStart, detail: 'มารับยา PrEP' }));
            }

            const pepInRange = p.pepInfo?.records?.filter(r => isInRange(r.date)) || [];
            if (pepInRange.length > 0) {
                s.pep += pepInRange.length;
                pepInRange.forEach(r => s.lists.pep.push({ hn: p.hn, name: `${p.firstName} ${p.lastName}`, date: r.date, detail: `ได้รับ PEP (${r.type || 'N/A'})` }));
            }
        });

        return s;
    }, [patients, startDate, endDate]);

    const clearFilter = () => { setStartDate(''); setEndDate(''); setActiveGroup(null); };

    const { currentYearStartIso, oneYearAgoIso, todayIso } = useMemo(() => {
        const today = getThailandTodayISO();
        const [y, m, d] = today.split('-').map(Number);
        const maxDayPrevYear = new Date(y - 1, m, 0).getDate();
        const prevYearDate = `${y - 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, maxDayPrevYear)).padStart(2, '0')}`;
        return {
            currentYearStartIso: `${y}-01-01`,
            oneYearAgoIso: prevYearDate,
            todayIso: today,
        };
    }, []);

    const isCurrentYearActive = startDate === currentYearStartIso && endDate === todayIso;
    const isPastOneYearActive = startDate === oneYearAgoIso && endDate === todayIso;

    const handleSelectCurrentYear = () => {
        setStartDate(currentYearStartIso);
        setEndDate(todayIso);
        setActiveGroup(null);
    };

    const handleSelectPastOneYear = () => {
        setStartDate(oneYearAgoIso);
        setEndDate(todayIso);
        setActiveGroup(null);
    };

    const avg = {
        total: stats.earlyArt.validCount > 0 ? (stats.earlyArt.totalDays / stats.earlyArt.validCount).toFixed(1) : '-',
        early: stats.earlyArt.groups.early.length > 0 ? (stats.earlyArt.sums.earlyDays / stats.earlyArt.groups.early.length).toFixed(1) : '-',
        lateWithOi: stats.earlyArt.groups.lateWithOi.length > 0 ? (stats.earlyArt.sums.lateWithOiDays / stats.earlyArt.groups.lateWithOi.length).toFixed(1) : '-',
        lateTrue: stats.earlyArt.groups.lateTrue.length > 0 ? (stats.earlyArt.sums.lateTrueDays / stats.earlyArt.groups.lateTrue.length).toFixed(1) : '-',
    };

    const adjustedDenominator = stats.earlyArt.groups.early.length + stats.earlyArt.groups.lateTrue.length;
    const achievementRate = adjustedDenominator > 0 ? ((stats.earlyArt.groups.early.length / adjustedDenominator) * 100).toFixed(0) : 0;

    const earlyArtChartData = [
        { label: 'ภายใน 7 วัน (Early)', count: stats.earlyArt.groups.early.length, color: uiTheme === 'glassmorphism' ? '#0d9488' : uiTheme === 'neumorphism' ? '#059669' : '#10b981', id: 'early' },
        { label: 'เกิน 7 วัน (มี OIs)', count: stats.earlyArt.groups.lateWithOi.length, color: uiTheme === 'glassmorphism' ? '#c084fc' : uiTheme === 'neumorphism' ? '#f59e0b' : '#f97316', id: 'lateWithOi' },
        { label: 'เกิน 7 วัน (Late จริง)', count: stats.earlyArt.groups.lateTrue.length, color: uiTheme === 'glassmorphism' ? '#f43f5e' : '#ef4444', id: 'lateTrue' },
        { label: 'เริ่มรักษาที่อื่น (Elsewhere)', count: stats.earlyArt.groups.elsewhere.length, color: '#94a3b8', id: 'elsewhere' },
    ].sort((a, b) => b.count - a.count);

    const handleSliceClick = (id: string) => {
        let groupTitle = "";
        let patientsList = [];
        let type = "";

        if (id === 'early') { groupTitle = "กลุ่มเริ่มยา ART ภายใน 7 วัน (Early)"; patientsList = stats.earlyArt.groups.early; }
        else if (id === 'lateWithOi') { groupTitle = "กลุ่มเริ่มยา ART เกิน 7 วัน (เนื่องจากพบ OIs)"; patientsList = stats.earlyArt.groups.lateWithOi; }
        else if (id === 'lateTrue') { groupTitle = "กลุ่มเริ่มยา ART เกิน 7 วัน (Late จริง/ไม่มี OIs)"; patientsList = stats.earlyArt.groups.lateTrue; }
        else if (id === 'elsewhere') { groupTitle = "กลุ่มที่เริ่มการรักษาที่อื่น"; patientsList = stats.earlyArt.groups.elsewhere; }
        else if (id.startsWith('hcv_')) {
            const label = id.replace('hcv_', '');
            groupTitle = `สรุปสถานการณ์ HCV: ${label}`;
            patientsList = stats.lists.hcv[label] || [];
            type = 'HBV'; // Reuse HBV table style for HCV (date/result)
        }
        else if (id.startsWith('syphilis_')) {
            const label = id.replace('syphilis_', '');
            groupTitle = `สรุปสถานการณ์ Syphilis: ${label}`;
            patientsList = stats.lists.syphilis[label] || [];
            type = 'STD';
        }
        else if (id.startsWith('oi_')) {
            const label = id.replace('oi_', '');
            groupTitle = `สรุปการติดเชื้อฉวยโอกาส (OI): ${label}`;
            patientsList = stats.lists.oi[label] || [];
            type = 'STD';
        }
        else if (id.startsWith('tb_')) {
            const label = id.replace('tb_', '');
            groupTitle = `รายละเอียดประเภทวัณโรค (TB): ${label}`;
            patientsList = stats.lists.tb[label] || [];
            type = 'STD';
        }

        setActiveGroup({ title: groupTitle, patients: patientsList, type });
    };

    const handleCardClick = (type: string, title: string, list: any[]) => {
        setActiveGroup({ title, patients: list, type });
    };

    if (activeGroup) return <div className="p-6 md:p-8"><PatientGroupList title={activeGroup.title} patients={activeGroup.patients} type={activeGroup.type} onBack={() => setActiveGroup(null)} /></div>;

    return (
        <div className="p-6 md:p-8 space-y-8 animate-fade-in-up">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800">รายงานสรุป (Clinic Reports)</h1>
                    <p className="text-gray-500">{startDate || endDate ? `ข้อมูลวินิจฉัยระหว่างวันที่ ${startDate || '...'} ถึง ${endDate || '...'}` : 'ข้อมูลทั้งหมด (Cumulative)'}</p>
                </div>
                <div className="bg-white p-3 rounded-lg shadow-sm border border-gray-200 w-full md:w-auto space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={handleSelectCurrentYear}
                            className={`px-3 py-1 text-xs font-semibold rounded-md border transition-colors ${
                                isCurrentYearActive
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300'
                            }`}
                        >
                            ปีปัจจุบัน
                        </button>
                        <button
                            type="button"
                            onClick={handleSelectPastOneYear}
                            className={`px-3 py-1 text-xs font-semibold rounded-md border transition-colors ${
                                isPastOneYearActive
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300'
                            }`}
                        >
                            ย้อนหลัง 1 ปี
                        </button>
                    </div>
                     <div className="flex flex-row gap-2 items-end">
                        <div className="flex-1 min-w-0"><label className="block text-xs font-medium text-gray-500 mb-1 truncate">จากวันวินิจฉัย</label><DateInput value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
                        <div className="flex-1 min-w-0"><label className="block text-xs font-medium text-gray-500 mb-1 truncate">ถึงวันวินิจฉัย</label><DateInput value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
                        {(startDate || endDate) && <button onClick={clearFilter} className="px-3 py-1.5 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-md border border-red-200 h-[38px]">ล้าง</button>}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <Card title="ผู้ป่วย HIV ใหม่" value={stats.totalHiv} onClick={() => handleCardClick('HIV_NEW', 'รายชื่อผู้ป่วย HIV ใหม่', stats.lists.hivNew)} className="neu-kpi-card bg-blue-50 border-blue-100 text-blue-900" />
                <Card title="ตรวจพบ HBV" value={stats.hbv.positive} onClick={() => handleCardClick('HBV', 'รายชื่อผู้ป่วยตรวจพบ HBV', stats.lists.hbv)} className="neu-kpi-card bg-emerald-50 border-emerald-100 text-emerald-900" />
                <Card title="ได้รับ TPT" value={stats.tpt} onClick={() => handleCardClick('TPT', 'รายชื่อผู้ป่วยได้รับ TPT', stats.lists.tpt)} className="neu-kpi-card bg-orange-50 border-orange-100 text-orange-900" />
                <Card title="เริ่ม PrEP" value={stats.prep} onClick={() => handleCardClick('PREP', 'รายชื่อผู้ป่วยเริ่ม PrEP', stats.lists.prep)} className="neu-kpi-card bg-indigo-50 border-indigo-100 text-indigo-900" />
                <Card title="ได้รับ PEP" value={stats.pep} onClick={() => handleCardClick('PEP', 'รายชื่อผู้ป่วยได้รับ PEP', stats.lists.pep)} className="neu-kpi-card bg-purple-50 border-purple-100 text-purple-900" />
                <Card title="วินิจฉัย STD" value={stats.std.totalDiagnoses} onClick={() => handleCardClick('STD', 'รายชื่อการวินิจฉัย STD', stats.lists.std)} className="neu-kpi-card bg-pink-50 border-pink-100 text-pink-900" />
            </div>

            <div className="space-y-6">
                <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-emerald-500"></div>
                    <h2 className="text-xl font-bold text-gray-800 tracking-tight">การเริ่มยาต้านไวรัส (Early ART Analysis)</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                    <div className="neu-early-hero bg-slate-800 text-white p-6 rounded-2xl shadow-sm flex flex-col justify-center items-center text-center">
                        <p className="text-xs uppercase tracking-widest opacity-60">เฉลี่ยรวมทั้งหมด</p>
                        <p className="text-5xl font-bold mt-2">{avg.total}</p>
                        <p className="text-sm mt-1 opacity-70">วัน</p>
                    </div>
                    <div onClick={() => handleSliceClick('early')} className="neu-early-card bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-center items-center text-center cursor-pointer hover:bg-emerald-50 transition-colors">
                        <p className="text-xs font-bold text-emerald-600 uppercase tracking-widest">เฉลี่ยกลุ่ม Early</p>
                        <p className="text-4xl font-bold text-gray-800 mt-2">{avg.early}</p>
                        <p className="text-sm text-gray-400 mt-1">วัน (≤ 7 วัน)</p>
                    </div>
                    <div onClick={() => handleSliceClick('lateWithOi')} className="neu-early-card bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-center items-center text-center cursor-pointer hover:bg-orange-50 transition-colors">
                        <p className="text-xs font-bold text-orange-600 uppercase tracking-widest">เฉลี่ยกลุ่ม Late (มี OIs)</p>
                        <p className="text-4xl font-bold text-gray-800 mt-2">{avg.lateWithOi}</p>
                        <p className="text-sm text-gray-400 mt-1">วัน (ความล่าช้าจากอาการ)</p>
                    </div>
                    <div onClick={() => handleSliceClick('lateTrue')} className="neu-early-card bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-center items-center text-center cursor-pointer hover:bg-red-50 transition-colors">
                        <p className="text-xs font-bold text-red-600 uppercase tracking-widest">เฉลี่ยกลุ่ม Late จริง</p>
                        <p className="text-4xl font-bold text-gray-800 mt-2">{avg.lateTrue}</p>
                        <p className="text-sm text-gray-400 mt-1">วัน (ไม่มี OIs)</p>
                    </div>
                    <div onClick={() => handleSliceClick('elsewhere')} className="neu-early-card bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-center items-center text-center cursor-pointer hover:bg-slate-50 transition-colors">
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">เริ่มรักษาที่อื่น</p>
                        <p className="text-4xl font-bold text-gray-800 mt-2">{stats.referredElsewhere.length}</p>
                        <p className="text-sm text-gray-400 mt-1">ราย (Elsewhere)</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                     <div className="lg:col-span-2 bg-white p-8 rounded-2xl shadow-sm border border-gray-100 relative overflow-hidden">
                        <h3 className="text-lg font-bold text-gray-800 mb-6 flex items-center justify-between">
                            <span>สัดส่วนระยะเวลาเริ่มยา (Early vs Late)</span>
                            <span className="text-xs font-normal text-gray-400 italic">คลิกที่รายการสีเพื่อดูรายชื่อ</span>
                        </h3>
                        <DonutChart data={earlyArtChartData} onSliceClick={handleSliceClick} showCallout />
                     </div>
                     <div className="neu-perf-goal bg-emerald-600 text-white p-8 rounded-2xl shadow-lg flex flex-col items-start justify-between">
                        <div>
                             <h3 className="text-xl font-bold">Performance Goal</h3>
                             <p className="mt-2 text-emerald-100 text-sm leading-relaxed">
                                วัดประสิทธิภาพการเริ่มยาต้านไวรัสโดยเปรียบเทียบสัดส่วนระหว่างกลุ่ม Early กับกลุ่ม Late จริง 
                                <br/><span className="text-xs font-bold opacity-80 underline">(ไม่นับรวมกลุ่มที่มี OIs)</span>
                             </p>
                        </div>
                        <div className="w-full mt-8">
                            <div className="flex justify-between text-xs font-bold mb-2"><span>ACHIEVEMENT RATE (Adjusted)</span><span>{achievementRate}%</span></div>
                            {uiTheme === 'neumorphism' ? (
                                <NeuTickBar
                                    percentage={Number(achievementRate)}
                                    variant="knob"
                                    fillGradient="linear-gradient(90deg, #10b981 0%, #059669 100%)"
                                    delayMs={250}
                                    onDarkGreen
                                />
                            ) : (
                                <div className="neu-perf-track w-full bg-emerald-700/50 rounded-full h-3"><div className="bg-white h-3 rounded-full transition-all duration-1000 shadow-sm" style={{ width: `${achievementRate}%` }}></div></div>
                            )}
                            <p className="text-[10px] mt-4 opacity-70 italic font-medium">* Achievement = Early / (Early + Late จริง)</p>
                        </div>
                     </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <GeneralTrendChart patients={patients} />
                <StdLineChart patients={patients} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="text-lg font-bold text-gray-800 mb-6 pb-2 border-b flex items-center justify-between">
                        <span>สรุปสถานการณ์ HCV</span>
                        <span className="text-[10px] font-normal text-gray-400 italic">คลิกที่รายการสีเพื่อดูรายชื่อ</span>
                    </h3>
                    <DonutChart 
                        data={[
                            { label: 'รอตรวจเพิ่ม', count: stats.hcv.waitForTest, color: '#fbbf24', id: 'hcv_รอการตรวจเพิ่มเติม' }, 
                            { label: 'หายเอง', count: stats.hcv.clearedSpontaneously, color: uiTheme === 'glassmorphism' ? '#2dd4bf' : '#34d399', id: 'hcv_เคยเป็น HCV หายเอง' }, 
                            { label: 'กำลังรักษา', count: stats.hcv.treating, color: uiTheme === 'glassmorphism' ? '#c084fc' : '#3b82f6', id: 'hcv_กำลังรักษา HCV' }, 
                            { label: 'รักษาไม่หาย', count: stats.hcv.treatmentFailed, color: uiTheme === 'glassmorphism' ? '#f43f5e' : '#ef4444', id: 'hcv_เป็น HCV รักษาแล้วไม่หาย' }, 
                            { label: 'หายแล้ว', count: stats.hcv.cured, color: uiTheme === 'glassmorphism' ? '#0f766e' : '#059669', id: 'hcv_เคยเป็น HCV รักษาหายแล้ว' }, 
                            { label: 'Active (ไม่รักษา)', count: stats.hcv.activeHcv, color: '#f87171', id: 'hcv_เป็น HCV' }
                        ].filter(d => d.count > 0).sort((a, b) => b.count - a.count)} 
                        onSliceClick={handleSliceClick}
                        showCallout
                    />
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="text-lg font-bold text-gray-800 mb-6 pb-2 border-b flex items-center justify-between">
                        <span>สรุปสถานการณ์ Syphilis</span>
                        <span className="text-[10px] font-normal text-gray-400 italic">คลิกที่รายการสีเพื่อดูรายชื่อ</span>
                    </h3>
                    <DonutChart 
                        data={Object.entries(stats.std.syphilisBreakdown).map(([label, count], index) => ({ 
                            label, 
                            count: count as number, 
                            color: STD_COLORS[index % STD_COLORS.length],
                            id: `syphilis_${label}`
                        })).filter(d => d.count > 0)} 
                        onSliceClick={handleSliceClick}
                        showCallout
                    />
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="text-lg font-bold text-gray-800 mb-6 pb-2 border-b flex items-center justify-between">
                        <span>สรุปการติดเชื้อฉวยโอกาส (OI)</span>
                        <span className="text-[10px] font-normal text-gray-400 italic">คลิกที่รายการสีเพื่อดูรายชื่อ</span>
                    </h3>
                    <DonutChart 
                        data={Object.entries(stats.oiBreakdown)
                            .filter(([, count]) => (count as number) > 0)
                            .sort((a, b) => (b[1] as number) - (a[1] as number))
                            .map(([label, count], index) => ({ 
                                label, 
                                count: count as number, 
                                color: STD_COLORS[(index + 5) % STD_COLORS.length],
                                id: `oi_${label}`
                            }))} 
                        onSliceClick={handleSliceClick}
                        showCallout
                    />
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                    <h3 className="text-lg font-bold text-gray-800 mb-6 pb-2 border-b flex items-center justify-between">
                        <span>รายละเอียดประเภทวัณโรค (TB)</span>
                        <span className="text-[10px] font-normal text-gray-400 italic">คลิกที่รายการสีเพื่อดูรายชื่อ</span>
                    </h3>
                    <DonutChart 
                        data={Object.entries(stats.tbBreakdown)
                            .filter(([, count]) => (count as number) > 0)
                            .sort((a, b) => (b[1] as number) - (a[1] as number))
                            .map(([label, count], index) => ({ 
                                label, 
                                count: count as number, 
                                color: STD_COLORS[(index + 3) % STD_COLORS.length],
                                id: `tb_${label}`
                            }))} 
                        onSliceClick={handleSliceClick}
                        showCallout
                    />
                </div>
            </div>
        </div>
    );
};
