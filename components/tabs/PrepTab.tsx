import React, { useState, useEffect } from 'react';
import { Patient, PrepRecord } from '../../types';
import { PlusIcon, TrashIcon, EditIcon } from '../icons';
import { formatThaiDateBE, labelClass, toLocalISOString } from '../utils';
import { DateInput } from '../DateInput';

interface PrepTabProps {
    patient: Patient;
    onUpdatePatient: (patient: Patient) => void;
}

const EditPrepModal: React.FC<{
    isOpen: boolean;
    record: PrepRecord | null;
    onClose: () => void;
    onSave: (record: PrepRecord) => void;
}> = ({ isOpen, record, onClose, onSave }) => {
    const [date, setDate] = useState('');

    useEffect(() => {
        if (record) {
            setDate(record.dateStart);
        }
    }, [record]);

    if (!isOpen || !record) return null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-[100] flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-md" onClick={e => e.stopPropagation()}>
                <div className="p-4 border-b flex justify-between items-center">
                    <h3 className="font-semibold text-gray-800">แก้ไขข้อมูล PrEP</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">&times;</button>
                </div>
                <div className="p-4 space-y-4">
                    <div>
                        <label className={labelClass}>วันที่มารับยา PrEP</label>
                        <DateInput value={date} onChange={e => setDate(e.target.value)} />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">ยกเลิก</button>
                        <button
                            onClick={() => onSave({ ...record, dateStart: date, dateStop: undefined })}
                            className="px-4 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                        >
                            บันทึก
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export const PrepTab: React.FC<PrepTabProps> = ({ patient, onUpdatePatient }) => {
    const [newDate, setNewDate] = useState(toLocalISOString(new Date()));
    const [editingRecord, setEditingRecord] = useState<PrepRecord | null>(null);

    const handleAddPrepRecord = () => {
        if (!newDate) return;

        const newRecord: PrepRecord = {
            id: `prep-${Date.now()}`,
            dateStart: newDate,
        };

        const updatedRecords = [...(patient.prepInfo?.records || []), newRecord];
        onUpdatePatient({ ...patient, prepInfo: { records: updatedRecords } });
        setNewDate(toLocalISOString(new Date()));
    };

    const handleUpdatePrepRecord = (updatedRecord: PrepRecord) => {
        const updatedRecords = (patient.prepInfo?.records || []).map(r => r.id === updatedRecord.id ? updatedRecord : r);
        onUpdatePatient({ ...patient, prepInfo: { records: updatedRecords } });
        setEditingRecord(null);
    };

    const handleDeleteRecord = (id: string) => {
        if (!window.confirm('คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลนี้?')) return;
        const updatedRecords = (patient.prepInfo?.records || []).filter(r => r.id !== id);
        onUpdatePatient({ ...patient, prepInfo: { records: updatedRecords } });
    };

    const sortedRecords = [...(patient.prepInfo?.records || [])].sort(
        (a, b) => new Date(b.dateStart).getTime() - new Date(a.dateStart).getTime()
    );

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Left Column: Form */}
            <div className="bg-white p-6 rounded-lg shadow-sm border">
                <h3 className="text-xl font-semibold text-gray-800 mb-6">บันทึกประวัติการรับ PrEP</h3>
                <div className="space-y-4">
                    <div>
                        <label htmlFor="prepDate" className={labelClass}>วันที่มารับยา PrEP</label>
                        <DateInput id="prepDate" value={newDate} onChange={e => setNewDate(e.target.value)} />
                    </div>
                    <button
                        onClick={handleAddPrepRecord}
                        className="w-full flex items-center justify-center gap-x-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
                    >
                        <PlusIcon className="h-4 w-4" /> บันทึกข้อมูล
                    </button>
                </div>
            </div>

            {/* Right Column: History */}
            <div className="bg-white p-6 rounded-lg shadow-sm border">
                <h3 className="text-xl font-semibold text-gray-800 mb-6">
                    ประวัติการรับ PrEP ({sortedRecords.length} ครั้ง)
                </h3>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                    {sortedRecords.length > 0 ? (
                        sortedRecords.map(rec => (
                            <div key={rec.id} className="flex justify-between items-center bg-gray-50 p-3 rounded-md text-sm group relative">
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-100 text-emerald-700">
                                            PrEP
                                        </span>
                                    </div>
                                    <p className="text-gray-600">
                                        วันที่มารับยา: <span className="font-medium text-gray-800">{formatThaiDateBE(rec.dateStart)}</span>
                                    </p>
                                </div>
                                <div className="flex items-center">
                                    <button
                                        type="button"
                                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditingRecord(rec); }}
                                        className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors ml-2"
                                        title="แก้ไข"
                                    >
                                        <EditIcon className="h-4 w-4" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDeleteRecord(rec.id); }}
                                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors ml-1 relative z-20"
                                        title="ลบข้อมูล"
                                    >
                                        <TrashIcon className="h-4 w-4 pointer-events-none" />
                                    </button>
                                </div>
                            </div>
                        ))
                    ) : (
                        <p className="text-sm text-gray-400 text-center py-4">ไม่มีประวัติการรับ PrEP</p>
                    )}
                </div>
            </div>

            <EditPrepModal
                isOpen={!!editingRecord}
                record={editingRecord}
                onClose={() => setEditingRecord(null)}
                onSave={handleUpdatePrepRecord}
            />
        </div>
    );
};
