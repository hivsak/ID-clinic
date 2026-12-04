import React, { useMemo } from 'react';
import { Patient, PatientStatus } from '../types';
import { PatientsIcon } from './icons';
import { calculatePatientStatus } from './utils';
import { useUiThemePreference } from '../services/uiPreference';
import { NeuTickBar } from './NeuTickBar';

interface DashboardProps {
    patients: Patient[];
    onNavigateToPatients: (status?: string) => void;
}

const StatCard = ({ title, value, icon, colorClass, onClick, bgGradient, delay }: any) => (
    <div 
        onClick={onClick} 
        style={{ animationDelay: delay }}
        className={`neu-dash-stat relative overflow-hidden bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center space-x-4 opacity-0 animate-fade-in-up ${onClick ? 'cursor-pointer hover:shadow-md hover:scale-[1.02] active:scale-95 transition-all duration-300' : 'hover:-translate-y-1 transition-transform duration-300'}`}
    >
        <div className={`neu-dash-icon-well p-4 rounded-xl shadow-inner ${colorClass} transition-transform duration-500 hover:rotate-12`}>
            {icon}
        </div>
        <div className="relative z-10 text-left">
            <p className="text-sm font-semibold text-slate-500 uppercase tracking-wide">{title}</p>
            <p className="text-3xl font-bold text-slate-800 mt-1">{value}</p>
        </div>
        {/* Decorative background blob */}
        <div className={`absolute -right-6 -top-6 w-24 h-24 rounded-full opacity-10 ${bgGradient} transform scale-100 hover:scale-150 transition-transform duration-700`}></div>
    </div>
);

export const Dashboard: React.FC<DashboardProps> = ({ patients, onNavigateToPatients }) => {
    const [uiTheme] = useUiThemePreference();

    const stats = useMemo(() => {
        const s = {
            total: patients.length,
            active: 0,
            ltfu: 0,
            transferred: 0,
            expired: 0,
            restart: 0,
            male: 0,
            female: 0,
            nap: 0
        };

        patients.forEach(p => {
            // Use calculated status to ensure real-time accuracy. 
            const status = calculatePatientStatus(p);

            if (status === PatientStatus.ACTIVE) s.active++;
            else if (status === PatientStatus.LTFU) s.ltfu++;
            else if (status === PatientStatus.TRANSFERRED) s.transferred++;
            else if (status === PatientStatus.EXPIRED) s.expired++;
            else if (status === PatientStatus.RESTART) s.restart++;

            if (p.sex === 'ชาย') s.male++;
            else if (p.sex === 'หญิง') s.female++;

            if (p.napId) s.nap++;
        });
        return s;
    }, [patients]);

    // Calculate percentages for bars
    const getPercent = (val: number) => stats.total > 0 ? (val / stats.total) * 100 : 0;

    return (
        <div className="p-6 md:p-10 max-w-7xl mx-auto space-y-10">
            <div className="animate-fade-in-up">
                <h1 className="text-3xl font-bold text-slate-800 tracking-tight">Dashboard</h1>
                <p className="text-slate-500 mt-2 text-lg">ภาพรวมข้อมูลผู้ป่วยในคลินิก</p>
            </div>

            {/* Key Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <StatCard 
                    title="ผู้ป่วยทั้งหมด" 
                    value={stats.total} 
                    icon={<PatientsIcon className="h-6 w-6 text-blue-600" />} 
                    colorClass="bg-blue-50"
                    bgGradient="bg-blue-500"
                    onClick={() => onNavigateToPatients()}
                    delay="0ms"
                />
                <StatCard 
                    title="กำลังรักษา (Active)" 
                    value={stats.active + stats.restart} 
                    icon={<div className="h-6 w-6 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/30" />} 
                    colorClass="bg-emerald-50"
                    bgGradient="bg-emerald-500"
                    onClick={() => onNavigateToPatients(PatientStatus.ACTIVE)}
                    delay="100ms"
                />
                <StatCard 
                    title="ขาดนัด (LTFU)" 
                    value={stats.ltfu} 
                    icon={<div className="h-6 w-6 rounded-full bg-red-500 shadow-lg shadow-red-500/30" />}
                    colorClass="bg-red-50"
                    bgGradient="bg-red-500"
                    onClick={() => onNavigateToPatients(PatientStatus.LTFU)}
                    delay="200ms"
                />
                <StatCard 
                    title="เสียชีวิต" 
                    value={stats.expired} 
                    icon={<div className="h-6 w-6 rounded-full bg-slate-800 shadow-lg" />}
                    colorClass="bg-slate-100"
                    bgGradient="bg-slate-800"
                    onClick={() => onNavigateToPatients(PatientStatus.EXPIRED)}
                    delay="300ms"
                />
            </div>

            {/* Detailed Charts / Lists */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                
                {/* Status Breakdown */}
                <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100 opacity-0 animate-fade-in-up hover:shadow-lg transition-shadow duration-300" style={{ animationDelay: '400ms' }}>
                    <h3 className="text-xl font-bold text-slate-800 mb-6">สถานะการรักษา</h3>
                    <div className="space-y-6">
                        {[
                            { label: 'Active (กำลังรักษา)', value: stats.active, color: 'bg-emerald-500', neuGradient: 'linear-gradient(90deg, #10b981 0%, #059669 100%)', status: PatientStatus.ACTIVE },
                            { label: 'Restart (เริ่มยาใหม่)', value: stats.restart, color: 'bg-emerald-400', neuGradient: 'linear-gradient(90deg, #34d399 0%, #10b981 100%)', status: PatientStatus.RESTART },
                            { label: 'LTFU (ขาดนัด)', value: stats.ltfu, color: 'bg-red-500', neuGradient: 'linear-gradient(90deg, #14b8a6 0%, #0f766e 100%)', status: PatientStatus.LTFU },
                            { label: 'Transferred (ย้ายออก)', value: stats.transferred, color: 'bg-orange-400', neuGradient: 'linear-gradient(90deg, #4ade80 0%, #16a34a 100%)', status: PatientStatus.TRANSFERRED },
                            { label: 'Expired (เสียชีวิต)', value: stats.expired, color: 'bg-slate-600', neuGradient: 'linear-gradient(90deg, #059669 0%, #064e3b 100%)', status: PatientStatus.EXPIRED },
                        ].map((item, idx) => (
                            <div 
                                key={item.label} 
                                onClick={() => onNavigateToPatients(item.status)}
                                className="neu-dash-row group cursor-pointer p-2 -m-2 rounded-xl hover:bg-slate-50 transition-colors"
                            >
                                <div className="flex justify-between text-sm font-medium mb-2">
                                    <span className="text-slate-600 group-hover:text-emerald-700 font-semibold transition-colors">{item.label}</span>
                                    <span className="text-slate-900">{item.value} <span className="text-slate-400 text-xs ml-1">({getPercent(item.value).toFixed(1)}%)</span></span>
                                </div>
                                {uiTheme === 'neumorphism' ? (
                                    <NeuTickBar
                                        percentage={getPercent(item.value)}
                                        variant="needle"
                                        fillGradient={item.neuGradient}
                                        delayMs={350 + idx * 90}
                                    />
                                ) : (
                                    <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden">
                                        <div className={`h-3 rounded-full ${item.color} shadow-sm transform origin-left scale-x-0 animate-[scaleX_1s_ease-out_forwards]`} style={{ width: `${getPercent(item.value)}%`, animationDelay: `${500 + (idx * 100)}ms` }}></div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Demographics */}
                <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100 flex flex-col opacity-0 animate-fade-in-up hover:shadow-lg transition-shadow duration-300" style={{ animationDelay: '500ms' }}>
                    <h3 className="text-xl font-bold text-slate-800 mb-6">ข้อมูลประชากร</h3>
                    <div className="grid grid-cols-2 gap-6 mb-8">
                        <div className="neu-dash-demo-male bg-indigo-50 p-6 rounded-2xl text-center border border-indigo-100 hover:scale-105 transition-transform duration-300">
                            <p className="text-sm font-semibold text-indigo-600 uppercase tracking-wide mb-1">ชาย</p>
                            <p className="text-4xl font-bold text-indigo-900">{stats.male}</p>
                        </div>
                        <div className="neu-dash-demo-female bg-pink-50 p-6 rounded-2xl text-center border border-pink-100 hover:scale-105 transition-transform duration-300">
                            <p className="text-sm font-semibold text-pink-600 uppercase tracking-wide mb-1">หญิง</p>
                            <p className="text-4xl font-bold text-pink-900">{stats.female}</p>
                        </div>
                    </div>
                    <div className="mt-auto p-6 bg-slate-50 rounded-2xl border border-slate-200">
                        <div className="flex justify-between items-center mb-3">
                            <span className="text-slate-600 font-medium">ผู้ป่วย HIV ที่มี NAP ID</span>
                            <span className="font-bold text-slate-800 text-lg">{stats.nap} ราย</span>
                        </div>
                        {uiTheme === 'neumorphism' ? (
                            <NeuTickBar
                                percentage={getPercent(stats.nap)}
                                variant="knob"
                                fillGradient="linear-gradient(90deg, #10b981 0%, #047857 100%)"
                                delayMs={500}
                            />
                        ) : (
                            <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                                 <div className={`h-3 rounded-full ${uiTheme === 'original' ? 'bg-emerald-600' : 'bg-blue-600'} shadow-sm transform origin-left scale-x-0 animate-[scaleX_1s_ease-out_forwards]`} style={{ width: `${getPercent(stats.nap)}%`, animationDelay: '800ms' }}></div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            <style>{`
                @keyframes scaleX {
                    from { transform: scaleX(0); }
                    to { transform: scaleX(1); }
                }
            `}</style>
        </div>
    );
};
