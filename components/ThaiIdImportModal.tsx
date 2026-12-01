import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  CameraIcon,
  DownloadIcon,
  IdCardIcon,
  RefreshIcon,
  SmartCardIcon,
  UploadIcon,
  XIcon,
} from './icons';
import { ThaiAddressSelector } from './ThaiAddressSelector';
import { DateInput } from './DateInput';
import { formatThaiCitizenId, inputClass, labelClass } from './utils';
import {
  BwFilterMode,
  extractThaiIdWithOfflineOcr,
  isValidThaiCitizenId,
  renderBlackAndWhitePreview,
} from '../services/thaiIdOcrService';
import {
  DEFAULT_SMARTCARD_BRIDGE_URL,
  downloadWindowsSmartCardBridgeBat,
  getSavedSmartCardBridgeUrl,
  readFromSmartCardBridge,
  readFromWebUsbSmartCard,
  saveSmartCardBridgeUrl,
} from '../services/thaiSmartCardService';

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

type ModalMode = 'choose' | 'smartcard' | 'camera' | 'review';

function resizeSourceToDataUrl(
  source: HTMLImageElement | HTMLVideoElement,
  sourceWidth: number,
  sourceHeight: number
): string {
  const maxDimension = 1800;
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
  return canvas.toDataURL('image/jpeg', 0.92);
}

function captureGuideBoxFromVideo(
  video: HTMLVideoElement,
  guideEl: HTMLDivElement | null
): string {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!guideEl) {
    return resizeSourceToDataUrl(video, vw, vh);
  }

  const videoRect = video.getBoundingClientRect();
  const guideRect = guideEl.getBoundingClientRect();
  if (videoRect.width <= 0 || videoRect.height <= 0 || guideRect.width <= 0 || guideRect.height <= 0) {
    return resizeSourceToDataUrl(video, vw, vh);
  }

  const videoAspect = vw / vh;
  const boxAspect = videoRect.width / videoRect.height;

  let displayedW = videoRect.width;
  let displayedH = videoRect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (videoAspect > boxAspect) {
    displayedH = videoRect.height;
    displayedW = displayedH * videoAspect;
    offsetX = (displayedW - videoRect.width) / 2;
  } else {
    displayedW = videoRect.width;
    displayedH = displayedW / videoAspect;
    offsetY = (displayedH - videoRect.height) / 2;
  }

  const scaleX = vw / displayedW;
  const scaleY = vh / displayedH;

  // Small 1.5% pad around guide box in case card edges slightly touch dashed border
  const padX = guideRect.width * 0.015;
  const padY = guideRect.height * 0.015;

  const sx = Math.max(0, Math.round((guideRect.left - videoRect.left - padX + offsetX) * scaleX));
  const sy = Math.max(0, Math.round((guideRect.top - videoRect.top - padY + offsetY) * scaleY));
  const sw = Math.min(vw - sx, Math.round((guideRect.width + padX * 2) * scaleX));
  const sh = Math.min(vh - sy, Math.round((guideRect.height + padY * 2) * scaleY));

  if (sw < 100 || sh < 60) {
    return resizeSourceToDataUrl(video, vw, vh);
  }

  const maxWidth = 1800;
  const outScale = sw > maxWidth ? maxWidth / sw : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * outScale));
  canvas.height = Math.max(1, Math.round(sh * outScale));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถประมวลผลภาพได้');

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.94);
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const result = resizeSourceToDataUrl(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height
        );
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
  const [extractSource, setExtractSource] = useState<'ocr' | 'smartcard'>('ocr');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [ocrProgressPct, setOcrProgressPct] = useState<number>(0);
  const [ocrStatusText, setOcrStatusText] = useState<string>('');
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isReadingCard, setIsReadingCard] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => getSavedSmartCardBridgeUrl());
  const [error, setError] = useState<string>('');
  const [warning, setWarning] = useState<string>('');
  const [formState, setFormState] = useState<ThaiIdExtractedData>(EMPTY_FORM);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [rawOcrText, setRawOcrText] = useState<string>('');
  const [showRawOcr, setShowRawOcr] = useState<boolean>(false);
  const [liveCameraBw, setLiveCameraBw] = useState<boolean>(true);
  const [bwMode, setBwMode] = useState<BwFilterMode>('adaptive');
  const [thresholdLevel, setThresholdLevel] = useState<number>(135);
  const [bwPreviewUrl, setBwPreviewUrl] = useState<string>('');
  const [showBwPreview, setShowBwPreview] = useState<boolean>(true);
  const [isTightCardCrop, setIsTightCardCrop] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const guideBoxRef = useRef<HTMLDivElement>(null);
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
    setExtractSource('ocr');
    setPreviewUrl('');
    setIsExtracting(false);
    setOcrProgressPct(0);
    setOcrStatusText('');
    setIsCameraStarting(false);
    setIsReadingCard(false);
    setError('');
    setWarning('');
    setFormState(EMPTY_FORM);
    setHasExtracted(false);
    setRawOcrText('');
    setShowRawOcr(false);
    setBwPreviewUrl('');
    setShowBwPreview(true);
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
      setWarning('');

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
        setError('ไม่สามารถเข้าถึงกล้องได้ กรุณาอนุญาตการใช้กล้อง หรือเลือกอัปรูปที่มีอยู่');
      } finally {
        setIsCameraStarting(false);
      }
    },
    [facingMode, stopCamera]
  );

  useEffect(() => {
    if (mode === 'camera' && streamRef.current && videoRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [mode]);

  const processOcrImage = async (
    dataUrl: string,
    overrideMode: BwFilterMode = bwMode,
    overrideThreshold: number = thresholdLevel,
    tightCrop: boolean = isTightCardCrop
  ) => {
    stopCamera();
    setExtractSource('ocr');
    setPreviewUrl(dataUrl);
    setIsTightCardCrop(tightCrop);
    setMode('review');
    setIsExtracting(true);
    setOcrProgressPct(5);
    setOcrStatusText('กำลังแปลงภาพเป็นขาวดำลดแสงสะท้อน...');
    setError('');
    setWarning('');
    setHasExtracted(false);
    setRawOcrText('');
    setShowRawOcr(false);

    try {
      const ocr = await extractThaiIdWithOfflineOcr(
        dataUrl,
        (pct, status) => {
          setOcrProgressPct(pct);
          setOcrStatusText(status);
        },
        { bwMode: overrideMode, thresholdLevel: overrideThreshold, isTightCardCrop: tightCrop }
      );

      if (ocr.processedPreviewUrl) {
        setBwPreviewUrl(ocr.processedPreviewUrl);
      }
      setRawOcrText(ocr.rawText || '');
      setFormState({
        cid: (ocr.cid || '').replace(/\D/g, '').slice(0, 13),
        title: ocr.title || '',
        firstName: ocr.firstName || '',
        lastName: ocr.lastName || '',
        dob: ocr.dob || '',
        sex: ocr.sex || '',
        province: ocr.province || '',
        district: ocr.district || '',
        subdistrict: ocr.subdistrict || '',
        address: ocr.address || '',
      });
      setHasExtracted(true);

      const warnings: string[] = [];
      if (ocr.cid && !isValidThaiCitizenId(ocr.cid)) {
        warnings.push('เลขบัตรประชาชนอาจอ่านคลาดเคลื่อนบางหลัก');
      }
      const missingParts: string[] = [];
      if (!ocr.firstName) missingParts.push('ชื่อ');
      if (!ocr.lastName) missingParts.push('นามสกุล');
      if (!ocr.address && !ocr.province) missingParts.push('ที่อยู่');
      if (missingParts.length > 0) {
        warnings.push(`อ่าน${missingParts.join(', ')}ได้ไม่ครบ`);
      }

      if (warnings.length > 0) {
        setWarning(
          `${warnings.join(' และ ')} — สามารถปรับโหมดขาวดำ/เลื่อนความเข้มด้านซ้ายแล้วกด "สแกนซ้ำจากภาพนี้" หรือแก้ไขช่องข้อมูลได้ทันที`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดในการอ่านข้อมูลบัตรประชาชนด้วย Tesseract OCR'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  useEffect(() => {
    if (mode !== 'review' || extractSource !== 'ocr' || !previewUrl || isExtracting) return;
    let cancelled = false;
    renderBlackAndWhitePreview(previewUrl, bwMode, thresholdLevel)
      .then((url) => {
        if (!cancelled) setBwPreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode, extractSource, previewUrl, bwMode, thresholdLevel, isExtracting]);

  const handleReadSmartCardBridge = async () => {
    setError('');
    setWarning('');
    setIsReadingCard(true);
    saveSmartCardBridgeUrl(bridgeUrl);

    try {
      const cardData = await readFromSmartCardBridge(bridgeUrl);
      setExtractSource('smartcard');
      setPreviewUrl('');
      setFormState(cardData);
      setHasExtracted(true);
      setMode('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถอ่านบัตรจากเครื่องอ่านบัตรได้');
    } finally {
      setIsReadingCard(false);
    }
  };

  const handleReadWebUsb = async () => {
    setError('');
    setWarning('');
    setIsReadingCard(true);

    try {
      const cardData = await readFromWebUsbSmartCard();
      setExtractSource('smartcard');
      setPreviewUrl('');
      setFormState(cardData);
      setHasExtracted(true);
      setMode('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ WebUSB กับเครื่องอ่านบัตรได้');
    } finally {
      setIsReadingCard(false);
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
      const dataUrl = await fileToDataUrl(file);
      await processOcrImage(dataUrl, bwMode, thresholdLevel, false);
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
      const dataUrl = captureGuideBoxFromVideo(video, guideBoxRef.current);
      await processOcrImage(dataUrl, bwMode, thresholdLevel, true);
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

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 backdrop-blur-sm pt-4 sm:pt-8 px-3 sm:px-4 pb-6 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[calc(100vh-2.5rem)] sm:max-h-[calc(100vh-4rem)] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <IdCardIcon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">นำเข้าข้อมูลจากบัตรประชาชน</h3>
              <p className="text-xs text-slate-500">
                รองรับทั้งเครื่องอ่านบัตร USB (แม่นยำ 100%) และระบบอ่านข้อความจากภาพออฟไลน์ (ฟรี ไม่ใช้ AI)
              </p>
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

          {warning && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-start justify-between gap-3">
              <span>{warning}</span>
              <button
                type="button"
                onClick={() => setWarning('')}
                className="text-amber-600 hover:text-amber-800 text-xs font-semibold shrink-0"
              >
                ปิด
              </button>
            </div>
          )}

          {mode === 'choose' && (
            <div className="py-2 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setWarning('');
                    setMode('smartcard');
                  }}
                  className="group relative flex flex-col items-center justify-center gap-3 p-6 rounded-2xl border-2 border-emerald-400 bg-emerald-50/50 hover:border-emerald-600 hover:bg-emerald-50 transition-all text-center"
                >
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                    แนะนำ • แม่นยำ 100%
                  </span>
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100 group-hover:bg-emerald-600 text-emerald-700 group-hover:text-white flex items-center justify-center transition-colors">
                    <SmartCardIcon className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-800">เครื่องเสียบบัตร USB</p>
                    <p className="text-xs text-slate-500 mt-1">
                      อ่านจากชิปบัตรประชาชนโดยตรง (ไม่ใช้ AI • ไม่มีค่าใช้จ่าย)
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="group flex flex-col items-center justify-center gap-3 p-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/40 transition-all text-center"
                >
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                    Tesseract OCR • ฟรี
                  </span>
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 group-hover:bg-emerald-100 text-slate-600 group-hover:text-emerald-700 flex items-center justify-center transition-colors">
                    <UploadIcon className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-800">อัพรูปจากภาพที่มีอยู่</p>
                    <p className="text-xs text-slate-500 mt-1">
                      เลือกไฟล์รูปบัตรประชาชนจากเครื่อง (อ่านออฟไลน์ ไม่ใช้ AI)
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => startCamera('environment')}
                  className="group flex flex-col items-center justify-center gap-3 p-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/40 transition-all text-center"
                >
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                    Tesseract OCR • ฟรี
                  </span>
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 group-hover:bg-emerald-100 text-slate-600 group-hover:text-emerald-700 flex items-center justify-center transition-colors">
                    <CameraIcon className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-slate-800">ถ่ายรูปบัตร</p>
                    <p className="text-xs text-slate-500 mt-1">
                      เปิดกล้องถ่ายภาพบัตรเพื่ออ่านข้อความออฟไลน์บนเครื่อง
                    </p>
                  </div>
                </button>
              </div>

              <div className="text-center">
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

          {mode === 'smartcard' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <SmartCardIcon className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      อ่านข้อมูลจากเครื่องเสียบบัตรประชาชน (USB Smart Card)
                    </h4>
                    <p className="text-xs text-slate-600 mt-0.5">
                      เสียบเครื่องอ่านบัตรและสอดบัตรประชาชนให้เรียบร้อย แล้วกดปุ่มอ่านข้อมูลด้านขวา
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReadSmartCardBridge}
                  disabled={isReadingCard}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 shadow-sm disabled:opacity-60 shrink-0"
                >
                  <SmartCardIcon className="w-4 h-4" />
                  {isReadingCard ? 'กำลังอ่านบัตร...' : 'อ่านข้อมูลจากบัตรที่เสียบอยู่'}
                </button>
              </div>

              {/* Windows Local Bridge Setup Guide */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h5 className="text-sm font-bold text-slate-800">
                      ตัวเชื่อมต่อเครื่องอ่านบัตรสำหรับ Windows (ไม่ต้องติดตั้งโปรแกรมเสริม)
                    </h5>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ใช้ PowerShell ที่มีอยู่แล้วใน Windows อ่านชิปบัตรโดยตรง (ฟรี 100% รองรับ ACR38 / ACR39 และหัวอ่านมาตรฐาน PC/SC ทุกรุ่น)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={downloadWindowsSmartCardBridgeBat}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-700 bg-white border border-emerald-300 rounded-xl hover:bg-emerald-50 shrink-0"
                  >
                    <DownloadIcon className="w-4 h-4" />
                    ดาวน์โหลด ThaiID-SmartCard-Bridge.bat
                  </button>
                </div>

                <ol className="list-decimal list-inside text-xs text-slate-700 space-y-1 bg-white p-3.5 rounded-xl border border-slate-200">
                  <li>กดปุ่ม <b>ดาวน์โหลด ThaiID-SmartCard-Bridge.bat</b> ด้านบน</li>
                  <li>ดับเบิลคลิกเปิดไฟล์ที่โหลดมาบนเครื่องคอมพิวเตอร์ที่เสียบหัวอ่านบัตร (เปิดหน้าต่างสีดำค้างไว้ขณะใช้งาน)</li>
                  <li>สอดบัตรประชาชนเข้าเครื่องอ่าน แล้วกลับมาคลิกปุ่ม <b>อ่านข้อมูลจากบัตรที่เสียบอยู่</b> ด้านบน</li>
                </ol>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
                  <div className="sm:col-span-8">
                    <label htmlFor="smartcard-bridge-url" className="block text-xs font-semibold text-slate-700 mb-1">
                      ที่อยู่ Local Agent (กรณีคลินิกมีโปรแกรมอ่านบัตรของเดิมอยู่แล้ว สามารถเปลี่ยน URL ได้)
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="smartcard-bridge-url"
                        type="text"
                        value={bridgeUrl}
                        onChange={(e) => setBridgeUrl(e.target.value)}
                        className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        placeholder={DEFAULT_SMARTCARD_BRIDGE_URL}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setBridgeUrl(DEFAULT_SMARTCARD_BRIDGE_URL);
                          saveSmartCardBridgeUrl(DEFAULT_SMARTCARD_BRIDGE_URL);
                        }}
                        className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        ค่าเริ่มต้น
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <button
                      type="button"
                      onClick={handleReadWebUsb}
                      disabled={isReadingCard}
                      className="w-full px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50"
                      title="สำหรับเครื่องที่ไม่ได้ล็อกไดรเวอร์ไว้กับระบบ OS"
                    >
                      ลองอ่านผ่าน WebUSB โดยตรง
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('choose');
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                >
                  ย้อนกลับ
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
                  className={`w-full h-full object-cover transition-all ${
                    liveCameraBw ? 'grayscale contrast-150 brightness-105' : ''
                  }`}
                />
                {/* ID Card Guide Overlay */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-3 sm:p-6">
                  <div
                    ref={guideBoxRef}
                    className="w-[92%] max-w-lg aspect-[1.586/1] rounded-xl border-2 border-dashed border-emerald-400/95 shadow-[0_0_0_9999px_rgba(15,23,42,0.5)] flex items-end justify-center pb-2.5"
                  >
                    <span className="bg-slate-900/80 text-white text-xs px-3 py-1 rounded-md">
                      {liveCameraBw
                        ? 'จัดขอบบัตรให้พอดีกรอบเขียว และขยับหลบแสงสะท้อน'
                        : 'จัดขอบบัตรประชาชนให้พอดีกรอบสี่เหลี่ยมสีเขียว'}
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
                <div className="flex flex-wrap items-center gap-2">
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
                  <button
                    type="button"
                    onClick={() => setLiveCameraBw((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                      liveCameraBw
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full border border-current bg-gradient-to-r from-current to-transparent" />
                    {liveCameraBw ? 'ภาพขาวดำ: เปิดอยู่' : 'เปิดภาพขาวดำ'}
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
                {/* Left Column: SmartCard status or OCR Preview */}
                <div className="lg:col-span-5 space-y-3">
                  {extractSource === 'smartcard' ? (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <SmartCardIcon className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-emerald-950">
                            อ่านข้อมูลจากชิปบัตรประชาชนสำเร็จ
                          </p>
                          <p className="text-xs text-emerald-700">
                            ข้อมูลถูกดึงตรงจากหัวอ่าน USB Smart Card (ความถูกต้อง 100%)
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setMode('smartcard')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100"
                        >
                          <RefreshIcon className="w-3.5 h-3.5" />
                          อ่านบัตรอื่น
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode('choose')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          เลือกวิธีอื่น
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[1.586/1] flex items-center justify-center relative">
                        {(showBwPreview && bwPreviewUrl) || previewUrl ? (
                          <img
                            src={showBwPreview && bwPreviewUrl ? bwPreviewUrl : previewUrl}
                            alt="ภาพบัตรประชาชน"
                            className="w-full h-full object-contain"
                          />
                        ) : null}
                        {isExtracting && (
                          <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-[2px] flex flex-col items-center justify-center text-white p-5 text-center">
                            <div className="w-9 h-9 border-3 border-emerald-400 border-t-transparent rounded-full animate-spin mb-3" />
                            <p className="text-sm font-semibold">
                              {ocrStatusText || 'กำลังอ่านข้อความด้วย Tesseract OCR...'}
                            </p>
                            <progress
                              value={ocrProgressPct}
                              max={100}
                              className="w-full max-w-[220px] h-2 mt-2.5 rounded-full overflow-hidden accent-emerald-400"
                            />
                            <p className="text-[11px] text-slate-300 mt-1.5">
                              {ocrProgressPct}% (ประมวลผลเฉพาะภาษาไทยบนเครื่อง ฟรี ไม่ใช้ AI)
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Black & White Anti-Glare Controls */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700">
                            ปรับภาพขาวดำลดแสงสะท้อน
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowBwPreview((prev) => !prev)}
                            className="text-[11px] font-semibold text-emerald-700 hover:underline"
                          >
                            {showBwPreview ? 'ดูภาพสีต้นฉบับ' : 'ดูภาพขาวดำ'}
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={isExtracting}
                            onClick={() => {
                              setBwMode('adaptive');
                              setShowBwPreview(true);
                            }}
                            className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                              bwMode === 'adaptive'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            ขาวดำอัตโนมัติ
                          </button>
                          <button
                            type="button"
                            disabled={isExtracting}
                            onClick={() => {
                              setBwMode('threshold');
                              setShowBwPreview(true);
                            }}
                            className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                              bwMode === 'threshold'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            ขาวดำปรับเอง
                          </button>
                          <button
                            type="button"
                            disabled={isExtracting}
                            onClick={() => {
                              setBwMode('grayscale');
                              setShowBwPreview(true);
                            }}
                            className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                              bwMode === 'grayscale'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            เทาคมชัด
                          </button>
                        </div>

                        {bwMode === 'threshold' && (
                          <div className="space-y-1 pt-0.5">
                            <div className="flex justify-between text-[11px] text-slate-600">
                              <span>ความเข้มตัวอักษร (Threshold)</span>
                              <span className="font-mono font-semibold">{thresholdLevel}</span>
                            </div>
                            <input
                              type="range"
                              min={70}
                              max={200}
                              value={thresholdLevel}
                              onChange={(e) => setThresholdLevel(Number(e.target.value))}
                              disabled={isExtracting}
                              className="w-full accent-slate-800 cursor-pointer"
                            />
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isExtracting || !previewUrl}
                          onClick={() => processOcrImage(previewUrl, bwMode, thresholdLevel)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 rounded-lg hover:bg-slate-900 disabled:opacity-50 transition-colors"
                        >
                          <RefreshIcon className="w-3.5 h-3.5" />
                          สแกนข้อความใหม่จากภาพขาวดำนี้
                        </button>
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
                    </>
                  )}

                  {hasExtracted && !isExtracting && (
                    <div className="space-y-2">
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                        กรุณาตรวจสอบความถูกต้องของข้อมูลด้านขวาให้เรียบร้อยก่อนกดบันทึก (ช่องที่เว้นว่างจะคงข้อมูลเดิมของผู้ป่วยไว้)
                      </div>
                      {extractSource === 'ocr' && rawOcrText && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                          <button
                            type="button"
                            onClick={() => setShowRawOcr((prev) => !prev)}
                            className="text-[11px] font-semibold text-slate-600 hover:text-emerald-700"
                          >
                            {showRawOcr ? 'ซ่อนข้อความดิบที่เครื่องอ่านได้' : 'ดูข้อความดิบที่เครื่องอ่านได้ (RAW OCR)'}
                          </button>
                          {showRawOcr && (
                            <pre className="mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-slate-700 bg-white p-2 rounded border border-slate-200 font-sans">
                              {rawOcrText}
                            </pre>
                          )}
                        </div>
                      )}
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
    </div>,
    document.body
  );
};
