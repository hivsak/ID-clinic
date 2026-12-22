import React, { useEffect, useMemo, useState } from 'react';
import { MedicalEvent, MedicalEventType } from '../../types';
import { DateInput } from '../DateInput';
import { SwapLabel } from '../SwapLabel';
import { inputClass, textareaClass } from '../utils';
import {
  ARV_DRUGS,
  ARV_SHORTCUTS,
  EVENT_TYPE_LABEL_MAP,
  INFECTION_GROUPS,
  ParsedHivEvent,
  TB_TYPES,
  TPT_REGIMENS,
  parseHivHistoryText,
} from './hivTextParser';

interface HivTextImportPanelProps {
  patientHistory: MedicalEvent[];
  existingLastRegimen?: string;
  onSaveEventsBatch: (events: Array<Omit<MedicalEvent, 'id'> | MedicalEvent>) => void;
}

const CompactRegimenEditor: React.FC<{
  value: string;
  onChange: (nextVal: string) => void;
  hasWarning?: boolean;
}> = ({ value, onChange, hasWarning }) => {
  const selectedDrugs = value ? value.split(' + ').filter((d) => d.trim() !== '') : [];
  const availableDrugs = ARV_DRUGS.filter((d) => !selectedDrugs.includes(d));

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        {ARV_SHORTCUTS.map((sc) => (
          <button
            key={sc.label}
            type="button"
            onClick={() => onChange(sc.drugs.join(' + '))}
            className="px-2 py-0.5 text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 transition-colors"
          >
            {sc.label}
          </button>
        ))}
      </div>
      <div
        className={`flex flex-wrap gap-1.5 min-h-[32px] p-1.5 rounded border items-center ${
          hasWarning ? 'bg-amber-50/70 border-amber-400' : 'bg-gray-50 border-gray-300'
        }`}
      >
        {selectedDrugs.length === 0 && (
          <span className="text-xs text-gray-400 italic px-1">ยังไม่ได้เลือกยา...</span>
        )}
        {selectedDrugs.map((drug, idx) => (
          <span
            key={`${drug}-${idx}`}
            className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-200"
          >
            {drug}
            <button
              type="button"
              onClick={() => {
                const next = [...selectedDrugs];
                next.splice(idx, 1);
                onChange(next.join(' + '));
              }}
              className="ml-1 text-emerald-700 hover:text-emerald-950 font-bold leading-none"
            >
              ×
            </button>
          </span>
        ))}
        {selectedDrugs.length < 5 && (
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                onChange([...selectedDrugs, e.target.value].join(' + '));
                e.target.value = '';
              }
            }}
            className="text-xs bg-white border border-gray-300 rounded px-1.5 py-0.5 text-gray-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="" disabled>
              + เพิ่มยา
            </option>
            {availableDrugs.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};

export const HivTextImportPanel: React.FC<HivTextImportPanelProps> = ({
  patientHistory,
  existingLastRegimen,
  onSaveEventsBatch,
}) => {
  const [rawText, setRawText] = useState('');
  const [draftEvents, setDraftEvents] = useState<ParsedHivEvent[]>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [expandedOiId, setExpandedOiId] = useState<string | null>(null);

  const existingDiagnosis = useMemo(
    () => patientHistory.find((e) => e.type === MedicalEventType.DIAGNOSIS) || null,
    [patientHistory]
  );

  // Live-parse whenever user pastes or edits rawText
  useEffect(() => {
    if (!rawText.trim()) {
      setDraftEvents([]);
      return;
    }
    const parsed = parseHivHistoryText(rawText, existingLastRegimen);
    setDraftEvents(parsed.events);
  }, [rawText, existingLastRegimen]);

  const selectedEvents = useMemo(
    () => draftEvents.filter((e) => e.selected),
    [draftEvents]
  );

  const updateEvent = (tempId: string, updater: (prev: ParsedHivEvent) => ParsedHivEvent) => {
    setDraftEvents((prev) => prev.map((ev) => (ev.tempId === tempId ? updater(ev) : ev)));
  };

  const updateDetail = (tempId: string, key: string, value: any) => {
    updateEvent(tempId, (ev) => {
      const nextDetails = { ...ev.details, [key]: value };
      const shouldClearDrugWarning =
        (ev.type === MedicalEventType.ART_START && key === 'สูตรยา' && Boolean(String(value || '').trim())) ||
        (ev.type === MedicalEventType.ART_CHANGE && key === 'เป็น' && Boolean(String(value || '').trim()));
      return {
        ...ev,
        details: nextDetails,
        ...(shouldClearDrugWarning
          ? {
              unknownDrugs: [],
              warnings: ev.warnings.filter((w) => !w.includes('ชื่อยา') && !w.includes('สูตรยา')),
            }
          : {}),
      };
    });
  };

  const handleToggleInfection = (tempId: string, infection: string, checked: boolean) => {
    updateEvent(tempId, (ev) => {
      const current: string[] = Array.isArray(ev.details.infections) ? ev.details.infections : [];
      let next = checked
        ? Array.from(new Set([...current, infection]))
        : current.filter((i) => i !== infection);
      if (infection === 'Tuberculosis' && !checked) {
        next = next.filter((i) => !TB_TYPES.includes(i));
      }
      if (TB_TYPES.includes(infection) && checked && !next.includes('Tuberculosis')) {
        next.push('Tuberculosis');
      }
      return {
        ...ev,
        details: { ...ev.details, infections: next },
      };
    });
  };

  const handleSaveImported = () => {
    setFeedback(null);
    if (selectedEvents.length === 0) {
      setFeedback({ type: 'warning', message: 'กรุณาเลือกเหตุการณ์อย่างน้อย 1 รายการก่อนบันทึก' });
      return;
    }

    const missingDateEvent = selectedEvents.find(
      (ev) => !ev.date || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date)
    );
    if (missingDateEvent) {
      setFeedback({
        type: 'error',
        message: `กรุณาระบุวันที่ให้ถูกต้องสำหรับรายการ "${EVENT_TYPE_LABEL_MAP[missingDateEvent.type]}"`,
      });
      return;
    }

    const unknownDrugEvents = selectedEvents.filter((ev) => ev.unknownDrugs.length > 0);
    if (unknownDrugEvents.length > 0) {
      setFeedback({
        type: 'warning',
        message:
          'ยังมีรายการที่พบชื่อยาไม่ตรงกับข้อมูลในระบบ กรุณาตรวจสอบและเลือกสูตรยาด้วยตนเองก่อนบันทึก หรือยกเลิกติ๊กรายการดังกล่าว',
      });
      return;
    }

    const toSave: Array<Omit<MedicalEvent, 'id'> | MedicalEvent> = selectedEvents.map((ev) => {
      const cleanedDetails: Record<string, any> = {};
      Object.entries(ev.details || {}).forEach(([k, v]) => {
        if (v === undefined || v === null) return;
        if (typeof v === 'string' && v.trim() === '') return;
        if (Array.isArray(v) && v.length === 0) return;
        cleanedDetails[k] = typeof v === 'string' ? v.trim() : v;
      });

      const title = EVENT_TYPE_LABEL_MAP[ev.type] || ev.title;

      // Update existing diagnosis instead of creating a duplicate
      if (ev.type === MedicalEventType.DIAGNOSIS && existingDiagnosis) {
        return {
          ...existingDiagnosis,
          date: ev.date,
          title,
          details: {
            ...existingDiagnosis.details,
            ...cleanedDetails,
          },
        };
      }

      return {
        type: ev.type,
        date: ev.date,
        title,
        details: cleanedDetails,
      };
    });

    onSaveEventsBatch(toSave);
    setRawText('');
    setDraftEvents([]);
    setExpandedOiId(null);
    setFeedback({
      type: 'success',
      message: `นำเข้าประวัติ HIV เข้า Timeline เรียบร้อยแล้ว ${toSave.length} รายการ`,
    });
  };

  return (
    <div className="bg-white p-6 rounded-lg shadow-sm border border-emerald-200 mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">
            นำเข้าประวัติ HIV จากข้อความ (Text)
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            วางข้อความประวัติการรักษา ระบบจะแยกหมวดเหตุการณ์ แปลงชื่อย่อยา ARV (เช่น TLD, Kocitaf, Teevir, Gpovir-T, Zilavir, Teno-EM, Alacovir) และจับคู่การติดเชื้อให้อัตโนมัติ
          </p>
        </div>
        {rawText && (
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setDraftEvents([]);
              setExpandedOiId(null);
              setFeedback(null);
            }}
            className="text-xs font-medium text-gray-500 hover:text-rose-600 px-2 py-1 rounded border border-gray-200 hover:border-rose-200 transition-colors"
          >
            ล้างข้อความ
          </button>
        )}
      </div>

      <textarea
        value={rawText}
        onChange={(e) => {
          setRawText(e.target.value);
          if (feedback) setFeedback(null);
        }}
        rows={6}
        placeholder={`ตัวอย่าง:\nCase HIV infection Dx 4/6/2568 ที่โรงพยาบาลพระนครศรีอยุธยา\nตรวจพบจากตรวจเลือดภรรยาตั้งครรภ์\nInitial CD4 = 324(18.86%)\n4/6/2568 Start TLD\n26/11/2568 ย้ายมาโรงพยาบาลมหาสารคาม\n22/12/2569 มาไม่ตรงนัด ไม่ขาดยา\nRM TLD`}
        className={`${textareaClass} text-sm font-sans leading-relaxed`}
      />

      {feedback && (
        <div
          className={`mt-3 px-3 py-2 rounded-lg text-xs font-medium border flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100 font-bold"
          >
            ×
          </button>
        </div>
      )}

      {draftEvents.length > 0 && (
        <div className="mt-4 border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              ตรวจสอบรายการที่ระบบจัดหมวด ({selectedEvents.length}/{draftEvents.length} รายการ)
            </span>
            <button
              type="button"
              onClick={() => {
                const allSelected = draftEvents.every((e) => e.selected);
                setDraftEvents((prev) => prev.map((ev) => ({ ...ev, selected: !allSelected })));
              }}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
            >
              <SwapLabel
                text={draftEvents.every((e) => e.selected) ? 'ยกเลิกเลือกทั้งหมด' : 'เลือกทั้งหมด'}
                reserveLabels={['ยกเลิกเลือกทั้งหมด', 'เลือกทั้งหมด']}
              />
            </button>
          </div>

          <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
            {draftEvents.map((ev) => {
              const hasWarning = ev.warnings.length > 0 || ev.unknownDrugs.length > 0;
              const isDiagUpdate =
                ev.type === MedicalEventType.DIAGNOSIS && Boolean(existingDiagnosis);
              const oiList: string[] = Array.isArray(ev.details.infections)
                ? ev.details.infections
                : [];

              return (
                <div
                  key={ev.tempId}
                  className={`p-3 space-y-2.5 ${
                    !ev.selected
                      ? 'bg-slate-50/70 opacity-60'
                      : hasWarning
                      ? 'bg-amber-50/40'
                      : 'bg-white'
                  }`}
                >
                  {/* Row header: checkbox, date, type selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="checkbox"
                      checked={ev.selected}
                      onChange={(e) =>
                        updateEvent(ev.tempId, (prev) => ({
                          ...prev,
                          selected: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                    />
                    <div className="w-[165px] shrink-0">
                      <DateInput
                        id={`imp-date-${ev.tempId}`}
                        value={ev.date}
                        onChange={(e) =>
                          updateEvent(ev.tempId, (prev) => ({
                            ...prev,
                            date: e.target.value,
                            warnings: e.target.value
                              ? prev.warnings.filter((w) => !w.includes('วันที่'))
                              : prev.warnings,
                          }))
                        }
                      />
                    </div>
                    <select
                      value={ev.type}
                      onChange={(e) => {
                        const nextType = e.target.value as MedicalEventType;
                        updateEvent(ev.tempId, (prev) => ({
                          ...prev,
                          type: nextType,
                          title: EVENT_TYPE_LABEL_MAP[nextType],
                        }));
                      }}
                      className="flex-1 min-w-[140px] px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      {Object.entries(EVENT_TYPE_LABEL_MAP).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                    {isDiagUpdate && (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 rounded-full">
                        อัปเดตผลวินิจฉัยเดิม
                      </span>
                    )}
                    {ev.isRestart && ev.type === MedicalEventType.ART_START && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-full">
                        Restart
                      </span>
                    )}
                  </div>

                  {/* Warnings */}
                  {ev.warnings.length > 0 && (
                    <div className="px-2.5 py-1.5 rounded bg-amber-100/80 border border-amber-300 text-[11px] font-medium text-amber-900">
                      {ev.warnings.map((w, i) => (
                        <div key={i}>⚠ {w}</div>
                      ))}
                    </div>
                  )}

                  {/* Per-type editable details */}
                  <div className="pl-6 space-y-2 text-xs">
                    {ev.type === MedicalEventType.DIAGNOSIS && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-gray-500 mb-0.5">
                              Initial CD4 count
                            </label>
                            <input
                              type="number"
                              value={ev.details['Initial CD4 count'] || ''}
                              onChange={(e) =>
                                updateDetail(ev.tempId, 'Initial CD4 count', e.target.value)
                              }
                              className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-gray-500 mb-0.5">
                              Initial CD4 %
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={ev.details['Initial CD4 %'] || ''}
                              onChange={(e) =>
                                updateDetail(ev.tempId, 'Initial CD4 %', e.target.value)
                              }
                              className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">
                            สาเหตุที่ตรวจพบ
                          </label>
                          <textarea
                            rows={2}
                            value={ev.details['สาเหตุที่ตรวจพบ'] || ''}
                            onChange={(e) =>
                              updateDetail(ev.tempId, 'สาเหตุที่ตรวจพบ', e.target.value)
                            }
                            className={`${textareaClass} !mt-0 !py-1.5 !text-xs`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">
                            สถานที่เริ่มการรักษาครั้งแรก
                          </label>
                          <div className="flex flex-wrap items-center gap-3 mt-1">
                            {(['โรงพยาบาลมหาสารคาม', 'ที่อื่น', ''] as const).map((loc) => (
                              <label key={loc || 'empty'} className="inline-flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                                <input
                                  type="radio"
                                  name={`loc-${ev.tempId}`}
                                  checked={(ev.details['สถานที่เริ่มการรักษาครั้งแรก'] || '') === loc}
                                  onChange={() =>
                                    updateDetail(ev.tempId, 'สถานที่เริ่มการรักษาครั้งแรก', loc)
                                  }
                                  className="h-3.5 w-3.5 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span>{loc || 'ไม่ระบุ'}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </>
                    )}

                    {ev.type === MedicalEventType.ART_START && (
                      <>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-1">สูตรยา</label>
                          <CompactRegimenEditor
                            value={ev.details['สูตรยา'] || ''}
                            onChange={(val) => updateDetail(ev.tempId, 'สูตรยา', val)}
                            hasWarning={ev.unknownDrugs.length > 0 || !ev.details['สูตรยา']}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">เหตุผล</label>
                          <input
                            type="text"
                            value={ev.details['เหตุผล'] || ''}
                            onChange={(e) => updateDetail(ev.tempId, 'เหตุผล', e.target.value)}
                            className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                            placeholder="ไม่บังคับ"
                          />
                        </div>
                      </>
                    )}

                    {ev.type === MedicalEventType.ART_CHANGE && (
                      <>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">จากสูตร</label>
                          <input
                            type="text"
                            value={ev.details['จาก'] || ''}
                            onChange={(e) => updateDetail(ev.tempId, 'จาก', e.target.value)}
                            className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-1">เป็นสูตร</label>
                          <CompactRegimenEditor
                            value={ev.details['เป็น'] || ''}
                            onChange={(val) => updateDetail(ev.tempId, 'เป็น', val)}
                            hasWarning={ev.unknownDrugs.length > 0 || !ev.details['เป็น']}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">เหตุผล</label>
                          <input
                            type="text"
                            value={ev.details['เหตุผล'] || ''}
                            onChange={(e) => updateDetail(ev.tempId, 'เหตุผล', e.target.value)}
                            className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                            placeholder="ไม่บังคับ"
                          />
                        </div>
                      </>
                    )}

                    {ev.type === MedicalEventType.MISSED_MEDS && (
                      <div>
                        <label className="block text-[11px] text-gray-500 mb-0.5">
                          เหตุผล (ขาดยา / Loss F/U)
                        </label>
                        <textarea
                          rows={2}
                          value={ev.details['เหตุผล'] || ''}
                          onChange={(e) => updateDetail(ev.tempId, 'เหตุผล', e.target.value)}
                          className={`${textareaClass} !mt-0 !py-1.5 !text-xs`}
                        />
                      </div>
                    )}

                    {ev.type === MedicalEventType.OPPORTUNISTIC_INFECTION && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {oiList.length === 0 && (
                            <span className="text-xs text-gray-400 italic">ยังไม่ได้เลือกเชื้อ</span>
                          )}
                          {oiList.map((inf) => (
                            <span
                              key={inf}
                              className="inline-flex items-center px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-medium"
                            >
                              {inf}
                              <button
                                type="button"
                                onClick={() => handleToggleInfection(ev.tempId, inf, false)}
                                className="ml-1 text-rose-600 hover:text-rose-900 font-bold leading-none"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOiId((prev) => (prev === ev.tempId ? null : ev.tempId))
                            }
                            className="text-[11px] font-semibold text-emerald-700 hover:underline px-1"
                          >
                            <SwapLabel
                              text={expandedOiId === ev.tempId ? 'ซ่อนตัวเลือกเชื้อ' : '+ แก้ไขรายการเชื้อ'}
                              reserveLabels={['ซ่อนตัวเลือกเชื้อ', '+ แก้ไขรายการเชื้อ']}
                            />
                          </button>
                        </div>
                        {expandedOiId === ev.tempId && (
                          <div className="p-2 bg-slate-50 border border-slate-200 rounded space-y-2 max-h-48 overflow-y-auto">
                            {Object.entries(INFECTION_GROUPS).map(([group, list]) => (
                              <div key={group}>
                                <p className="text-[11px] font-semibold text-slate-700 mb-1">
                                  {group}
                                </p>
                                <div className="grid grid-cols-1 gap-1 pl-2">
                                  {list.map((inf) => (
                                    <div key={inf}>
                                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={oiList.includes(inf)}
                                          onChange={(e) =>
                                            handleToggleInfection(ev.tempId, inf, e.target.checked)
                                          }
                                          className="h-3.5 w-3.5 rounded border-gray-300 text-emerald-600"
                                        />
                                        <span>{inf}</span>
                                      </label>
                                      {inf === 'Tuberculosis' && oiList.includes('Tuberculosis') && (
                                        <div className="pl-5 mt-1 grid grid-cols-2 gap-1 border-l-2 border-emerald-200">
                                          {TB_TYPES.map((tb) => (
                                            <label
                                              key={tb}
                                              className="inline-flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer"
                                            >
                                              <input
                                                type="checkbox"
                                                checked={oiList.includes(tb)}
                                                onChange={(e) =>
                                                  handleToggleInfection(
                                                    ev.tempId,
                                                    tb,
                                                    e.target.checked
                                                  )
                                                }
                                                className="h-3 w-3 rounded border-gray-300 text-emerald-600"
                                              />
                                              <span>{tb}</span>
                                            </label>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {ev.type === MedicalEventType.PROPHYLAXIS && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(ev.details.TPT)}
                              onChange={(e) => updateDetail(ev.tempId, 'TPT', e.target.checked)}
                              className="h-3.5 w-3.5 rounded border-gray-300 text-emerald-600"
                            />
                            <span>ให้ TPT</span>
                          </label>
                          {ev.details.TPT && (
                            <select
                              value={ev.details['สูตร TPT'] || ''}
                              onChange={(e) =>
                                updateDetail(ev.tempId, 'สูตร TPT', e.target.value)
                              }
                              className="px-2 py-0.5 text-xs border border-gray-300 rounded bg-white"
                            >
                              <option value="">-- สูตร TPT --</option>
                              {TPT_REGIMENS.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          )}
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(ev.details['PJP Prophylaxis'])}
                              onChange={(e) =>
                                updateDetail(ev.tempId, 'PJP Prophylaxis', e.target.checked)
                              }
                              className="h-3.5 w-3.5 rounded border-gray-300 text-emerald-600"
                            />
                            <span>PJP Prophylaxis</span>
                          </label>
                        </div>
                        <input
                          type="text"
                          value={ev.details['อื่นๆ'] || ''}
                          onChange={(e) => updateDetail(ev.tempId, 'อื่นๆ', e.target.value)}
                          placeholder="อื่นๆ"
                          className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                        />
                      </div>
                    )}

                    {ev.type === MedicalEventType.LAB_RESULT && (
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">CD4</label>
                          <input
                            type="number"
                            value={ev.details.CD4 || ''}
                            onChange={(e) => updateDetail(ev.tempId, 'CD4', e.target.value)}
                            className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">CD4 %</label>
                          <input
                            type="number"
                            step="0.01"
                            value={ev.details['CD4 %'] || ''}
                            onChange={(e) => updateDetail(ev.tempId, 'CD4 %', e.target.value)}
                            className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-gray-500 mb-0.5">
                            Viral load
                          </label>
                          <input
                            type="text"
                            value={ev.details['Viral load'] || ''}
                            onChange={(e) =>
                              updateDetail(ev.tempId, 'Viral load', e.target.value)
                            }
                            className={`${inputClass} !mt-0 !py-1.5 !text-xs`}
                          />
                        </div>
                      </div>
                    )}

                    {ev.type === MedicalEventType.OTHER && (
                      <div>
                        <label className="block text-[11px] text-gray-500 mb-0.5">รายละเอียด</label>
                        <textarea
                          rows={2}
                          value={ev.details['รายละเอียด'] || ''}
                          onChange={(e) =>
                            updateDetail(ev.tempId, 'รายละเอียด', e.target.value)
                          }
                          className={`${textareaClass} !mt-0 !py-1.5 !text-xs`}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleSaveImported}
              disabled={selectedEvents.length === 0}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              บันทึกประวัติเข้า Timeline ({selectedEvents.length} รายการ)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
