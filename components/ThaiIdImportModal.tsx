import React, { useState, useRef, useEffect, useCallback } from 'react';
import { CameraIcon, UploadIcon, IdCardIcon, RefreshIcon, XIcon } from './icons';
import { ThaiAddressSelector, matchThaiAddress } from './ThaiAddressSelector';
import { DateInput } from './DateInput';
import { formatThaiCitizenId, inputClass, labelClass } from './utils';

export interface ThaiIdExtractedData {
  cid: string;
  title: string;
  firstName: string;
  lastName: string;
  dob: string;
  sex: string;
  province: string;
  district: string;
  subdistrict: string;
  address: string;
}

interface ThaiIdImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (data: ThaiIdExtractedData) => void;
  submitLabel?: string;
}

const EMPTY_FORM: ThaiIdExtractedData = {
  cid: '',
  title: '',
  firstName: '',
  lastName: '',
  dob: '',
  sex: '',
  province: '',
  district: '',
  subdistrict: '',
  address: '',
};

type ModalMode = 'choose' | 'camera' | 'review';

function resizeSourceToJpeg(
  source: HTMLImageElement | HTMLVideoElement,
  sourceWidth: number,
  sourceHeight: number
): { dataUrl: string; base64: string; mimeType: 'image/jpeg' } {
  const maxDimension = 1600;
  let targetWidth = sourceWidth;
  let targetHeight = sourceHeight;

  if (targetWidth > maxDimension || targetHeight > maxDimension) {
    const scale = Math.min(maxDimension / targetWidth, maxDimension / targetHeight);
    targetWidth = Math.round(targetWidth * scale);
    targetHeight = Math.round(targetHeight * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetWidth);
  canvas.height = Math.max(1, targetHeight);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ไม่สามารถประมวลผลรูปภาพได้');
  }

  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const base64 = dataUrl.split(',')[1] || '';

  return { dataUrl, base64, mimeType: 'image/jpeg' };
}

function fileToCompressedJpeg(file: File): Promise<{ dataUrl: string; base64: string; mimeType: 'image/jpeg' }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const result = resizeSourceToJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        resolve(result);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ไม่สามารถเปิดไฟล์รูปภาพนี้ได้'));
    };
    img.src = objectUrl;
  });
}

export const ThaiIdImportModal: React.FC<ThaiIdImportModalProps> = ({
  isOpen,
  onClose,
  onApply,
  submitLabel = 'บันทึกข้อมูลลงประวัติผู้ป่วย',
}) => {
  const [mode, setMode] = useState<ModalMode>('choose');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [error, setError] = useState<string>('');
  const [formState, setFormState] = useState<ThaiIdExtractedData>(EMPTY_FORM);
  const [hasExtracted, setHasExtracted] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetAll = useCallback(() => {
    stopCamera();
    setMode('choose');
    setPreviewUrl('');
    setIsExtracting(false);
    setIsCameraStarting(false);
    setError('');
    setFormState(EMPTY_FORM);
    setHasExtracted(false);
  }, [stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      resetAll();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, resetAll, stopCamera]);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setError('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('เบราว์เซอร์ไม่รองรับการเปิดกล้องโดยตรง สามารถใช้ปุ่มถ่ายรูปผ่านกล้องอุปกรณ์ด้านล่างแทนได้');
        return;
      }

      setIsCameraStarting(true);
      setMode('camera');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        stopCamera();
        setMode('choose');
        setError('ไม่สามารถเข้าถึงกล้องได้ กรุณาอนุญาตการใช้กล้อง หรือเลือกถ่ายภาพผ่านอุปกรณ์ / อัปรูปที่มีอยู่');
      } finally {
        setIsCameraStarting(false);
      }
    },
    [facingMode, stopCamera]
  );

  // Attach active stream once video element mounts
  useEffect(() => {
    if (mode === 'camera' && streamRef.current && videoRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [mode]);

  const processOcrImage = async (dataUrl: string, base64: string, mimeType: 'image/jpeg') => {
    stopCamera();
    setPreviewUrl(dataUrl);
    setMode('review');
    setIsExtracting(true);
    setError('');
    setHasExtracted(false);

    try {
      const response = await fetch('/api/ocr/thai-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
        }),
      });

      const rawResponseText = await response.text();
      let payload: { data?: ThaiIdExtractedData; error?: string } = {};
      if (rawResponseText) {
        try {
          payload = JSON.parse(rawResponseText) as { data?: ThaiIdExtractedData; error?: string };
        } catch {
          payload = { error: `ไม่สามารถอ่านคำตอบจากเซิร์ฟเวอร์ (HTTP ${response.status})` };
        }
      }

      if (!response.ok || !payload.data) {
        throw new Error(payload.error || `ไม่สามารถอ่านข้อมูลจากบัตรประชาชนได้ (HTTP ${response.status})`);
      }

      const ocr = payload.data;
      const matchedAddr = await matchThaiAddress({
        province: ocr.province,
        district: ocr.district,
        subdistrict: ocr.subdistrict,
      });

      setFormState({
        cid: (ocr.cid || '').replace(/\D/g, '').slice(0, 13),
        title: ocr.title || '',
        firstName: ocr.firstName || '',
        lastName: ocr.lastName || '',
        dob: ocr.dob || '',
        sex: ocr.sex || '',
        province: matchedAddr.province || '',
        district: matchedAddr.district || '',
        subdistrict: matchedAddr.subdistrict || '',
        address: ocr.address || '',
      });
      setHasExtracted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการอ่านข้อมูลบัตรประชาชน');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('กรุณาเลือกไฟล์รูปภาพเท่านั้น');
      return;
    }

    try {
      setError('');
      const compressed = await fileToCompressedJpeg(file);
      await processOcrImage(compressed.dataUrl, compressed.base64, compressed.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดรูปภาพได้');
    }
  };

  const handleCaptureFromVideo = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('กล้องยังไม่พร้อมใช้งาน กรุณารอสักครู่แล้วลองใหม่');
      return;
    }

    try {
      const captured = resizeSourceToJpeg(video, video.videoWidth, video.videoHeight);
      await processOcrImage(captured.dataUrl, captured.base64, captured.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถถ่ายภาพได้');
    }
  };

  const handleSwitchCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    startCamera(nextFacing);
  };

  const handleFieldChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement> | { target: { name: string; value: string } }
  ) => {
    const { name, value } = e.target;
    setFormState((prev) => {
      const updates: Partial<ThaiIdExtractedData> = { [name]: value };
      if (name === 'cid') {
        updates.cid = value.replace(/\D/g, '').slice(0, 13);
      } else if (name === 'title') {
        if (value === 'นาย') updates.sex = 'ชาย';
        else if (value === 'นาง' || value === 'นางสาว') updates.sex = 'หญิง';
      } else if (name === 'sex') {
        if (value === 'ชาย') updates.title = 'นาย';
        else if (value === 'หญิง' && prev.title === 'นาย') updates.title = 'นางสาว';
      }
      return { ...prev, ...updates };
    });
  };

  const handleAddressChange = (key: 'subdistrict' | 'district' | 'province', value: string) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCid = formState.cid.replace(/\D/g, '').slice(0, 13);
    if (cleanCid && cleanCid.length !== 13) {
      setError('เลขบัตรประชาชนต้องมี 13 หลัก หรือเว้นว่างไว้หากต้องการคงค่าเดิม');
      return;
    }
    onApply({ ...formState, cid: cleanCid });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <IdCardIcon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">นำเข้าข้อมูลจากบัตรประชาชน</h3>
              <p className="text-xs text-slate-500">อัปโหลดรูปหรือถ่ายภาพบัตรประชาชนเพื่อกรอกข้อมูลอัตโนมัติ</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-lg transition-colors"
            title="ปิดหน้าต่าง"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          className="hidden"
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelected}
          className="hidden"
        />

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError('')}
                className="text-rose-500 hover:text-rose-700 text-xs font-semibold shrink-0"
              >
                ปิด
              </button>
            </div>
          )}

          {mode === 'choose' && (
            <div className="py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="group flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/50 transition-all text-center"
                >
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 group-hover:bg-emerald-100 text-slate-600 group-hover:text-emerald-700 flex items-center justify-center transition-colors">
                    <UploadIcon className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-800">อัพรูปจากภาพที่มีอยู่</p>
                    <p className="text-xs text-slate-500 mt-1">เลือกไฟล์ภาพบัตรประชาชนจากเครื่อง (JPG, PNG, WEBP)</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => startCamera('environment')}
                  className="group flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/30 hover:border-emerald-600 hover:bg-emerald-50 transition-all text-center"
                >
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100 group-hover:bg-emerald-600 text-emerald-700 group-hover:text-white flex items-center justify-center transition-colors">
                    <CameraIcon className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-800">ถ่ายรูป</p>
                    <p className="text-xs text-slate-500 mt-1">เปิดกล้องเพื่อถ่ายภาพบัตรประชาชนและกรอกข้อมูลทันที</p>
                  </div>
                </button>
              </div>

              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="text-xs text-slate-500 hover:text-emerald-700 underline"
                >
                  หรือเปิดแอปกล้องของอุปกรณ์โดยตรง
                </button>
              </div>
            </div>
          )}

          {mode === 'camera' && (
            <div className="space-y-4">
              <div className="relative bg-slate-950 rounded-2xl overflow-hidden aspect-[4/3] sm:aspect-video flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {/* ID Card Guide Overlay */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 sm:p-12">
                  <div className="w-full max-w-md aspect-[1.586/1] rounded-xl border-2 border-dashed border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] flex items-end justify-center pb-3">
                    <span className="bg-slate-900/75 text-white text-xs px-3 py-1 rounded-md">
                      วางบัตรประชาชนให้อยู่ในกรอบ และให้ตัวอักษรชัดเจน
                    </span>
                  </div>
                </div>
                {isCameraStarting && (
                  <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center text-white text-sm">
                    กำลังเปิดกล้อง...
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setMode('choose');
                    }}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    ย้อนกลับ
                  </button>
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                  >
                    <RefreshIcon className="w-4 h-4" />
                    สลับกล้อง
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCaptureFromVideo}
                  disabled={isCameraStarting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 shadow-sm disabled:opacity-50"
                >
                  <CameraIcon className="w-4 h-4" />
                  ถ่ายภาพบัตร
                </button>
              </div>
            </div>
          )}

          {mode === 'review' && (
            <form id="thai-id-import-form" onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Image Preview & Re-capture */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[1.586/1] flex items-center justify-center relative">
                    {previewUrl ? (
                      <img src={previewUrl} alt="ภาพบัตรประชาชน" className="w-full h-full object-contain" />
                    ) : null}
                    {isExtracting && (
                      <div className="absolute inset-0 bg-slate-900/65 backdrop-blur-[2px] flex flex-col items-center justify-center text-white p-4 text-center">
                        <div className="w-9 h-9 border-3 border-emerald-400 border-t-transparent rounded-full animate-spin mb-3" />
                        <p className="text-sm font-semibold">กำลังอ่านข้อมูลจากบัตรประชาชน...</p>
                        <p className="text-xs text-slate-300 mt-1">ระบบกำลังกรอกข้อมูลให้อัตโนมัติ</p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => startCamera(facingMode)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <CameraIcon className="w-4 h-4" />
                      ถ่ายรูปใหม่
                    </button>
                    <button
                      type="button"
                      disabled={isExtracting}
                      onClick={() => uploadInputRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                    >
                      <UploadIcon className="w-4 h-4" />
                      เลือกรูปอื่น
                    </button>
                  </div>

                  {hasExtracted && !isExtracting && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                      อ่านข้อมูลสำเร็จแล้ว กรุณาตรวจสอบความถูกต้องก่อนบันทึก (ช่องที่เว้นว่างจะคงข้อมูลเดิมของผู้ป่วยไว้)
                    </div>
                  )}
                </div>

                {/* Auto-filled Fields */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label htmlFor="ocr-cid" className={labelClass}>เลขบัตรประชาชน</label>
                      <input
                        id="ocr-cid"
                        name="cid"
                        type="text"
                        inputMode="numeric"
                        value={formatThaiCitizenId(formState.cid)}
                        onChange={handleFieldChange}
                        className={inputClass}
                        placeholder="x-xxxx-xxxxx-xx-x"
                        maxLength={17}
                        disabled={isExtracting}
                      />
                    </div>

                    <div>
                      <label htmlFor="ocr-title" className={labelClass}>คำนำหน้า</label>
                      <select
                        id="ocr-title"
                        name="title"
                        value={formState.title}
                        onChange={handleFieldChange}
                        className={inputClass}
                        disabled={isExtracting}
                      >
                        <option value="">-- เลือก --</option>
                        <option value="นาย">นาย</option>
                        <option value="นาง">นาง</option>
                        <option value="นางสาว">นางสาว</option>
                        <option value="อื่นๆ">อื่นๆ</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ocr-sex" className={labelClass}>เพศ</label>
                      <select
                        id="ocr-sex"
                        name="sex"
                        value={formState.sex}
                        onChange={handleFieldChange}
                        className={inputClass}
                        disabled={isExtracting}
                      >
                        <option value="">-- เลือก --</option>
                        <option value="ชาย">ชาย</option>
                        <option value="หญิง">หญิง</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ocr-firstName" className={labelClass}>ชื่อ</label>
                      <input
                        id="ocr-firstName"
                        name="firstName"
                        type="text"
                        value={formState.firstName}
                        onChange={handleFieldChange}
                        className={inputClass}
                        disabled={isExtracting}
                      />
                    </div>

                    <div>
                      <label htmlFor="ocr-lastName" className={labelClass}>นามสกุล</label>
                      <input
                        id="ocr-lastName"
                        name="lastName"
                        type="text"
                        value={formState.lastName}
                        onChange={handleFieldChange}
                        className={inputClass}
                        disabled={isExtracting}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="ocr-dob" className={labelClass}>วันเกิด (พ.ศ.)</label>
                      <DateInput
                        id="ocr-dob"
                        name="dob"
                        value={formState.dob}
                        onChange={handleFieldChange}
                        disabled={isExtracting}
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-4">
                    <ThaiAddressSelector
                      province={formState.province}
                      district={formState.district}
                      subdistrict={formState.subdistrict}
                      onChange={handleAddressChange}
                    />

                    <div>
                      <label htmlFor="ocr-address" className={labelClass}>ที่อยู่ (บ้านเลขที่ หมู่ ซอย ถนน)</label>
                      <input
                        id="ocr-address"
                        name="address"
                        type="text"
                        value={formState.address}
                        onChange={handleFieldChange}
                        className={inputClass}
                        disabled={isExtracting}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
          >
            ยกเลิก
          </button>
          {mode === 'review' && (
            <button
              type="submit"
              form="thai-id-import-form"
              disabled={isExtracting}
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 shadow-sm disabled:opacity-50"
            >
              {submitLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
