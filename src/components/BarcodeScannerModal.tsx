import {
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  PackageCheck,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { CURRENCY_META, formatCurrency, formatLocalizedDate, getDaysRemainingClient } from '../i18n';
import { apiRequest } from '../lib/api';
import { parseScannedPayload } from '../lib/qrBarcodeParser';
import { estimateShelfLife } from '../lib/shelfLife';
import type { FoodCategory, StorageLocation, SupportedCurrency, SupportedLanguage } from '../types';

export interface BarcodeLookupResult {
  found: boolean;
  barcode: string;
  name?: string;
  category?: FoodCategory;
  quantity?: number;
  unit?: string;
  weightKg?: number;
  estimatedValueUsd?: number;
  imageUrl?: string;
  source?: string;
  suggestedLocation?: StorageLocation;
  estimatedShelfLifeDays?: number;
  estimatedExpiryDate?: string;
  expiryReason?: string;
}

interface BarcodeScannerModalProps {
  open: boolean;
  currency?: SupportedCurrency;
  language?: SupportedLanguage;
  onClose: () => void;
  onDetected: (result: BarcodeLookupResult) => void;
  onQuickAdd?: (result: BarcodeLookupResult) => Promise<void>;
}

type PermissionStateStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported';

interface CameraOption {
  id: string;
  label: string;
}

const SAMPLE_SCANS = [
  { code: '0041220576197', label: 'Baby Spinach', kind: 'barcode' as const },
  { code: '0894700010045', label: 'Greek Yogurt', kind: 'barcode' as const },
  { code: '8901262010016', label: 'Amul Paneer', kind: 'barcode' as const },
  { code: '0011110085689', label: 'Oat Milk', kind: 'barcode' as const },
  {
    code: '{"name":"Amul Taaza Toned Milk","barcode":"8901262150118","category":"Dairy","storageLocation":"Refrigerator","weightKg":1,"unit":"carton"}',
    label: 'Milk QR Label',
    kind: 'qr' as const,
  },
];

export function BarcodeScannerModal({
  open,
  currency = 'INR',
  language = 'en',
  onClose,
  onDetected,
  onQuickAdd,
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<PermissionStateStatus>('idle');
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [quickAdding, setQuickAdding] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [scannedPreview, setScannedPreview] = useState<BarcodeLookupResult | null>(null);

  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const scanLockRef = useRef(false);
  const fileScanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      void stopCamera();
      setCameraError(null);
      setLookupStatus(null);
      setScannedPreview(null);
      scanLockRef.current = false;
      return;
    }

    scanLockRef.current = false;
    void checkCameraPermission();

    return () => {
      void stopCamera();
    };
  }, [open]);

  async function checkCameraPermission() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionStatus('unsupported');
      return;
    }
    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (perm.state === 'granted') setPermissionStatus('granted');
        else if (perm.state === 'denied') setPermissionStatus('denied');
        else setPermissionStatus('idle');
      }
    } catch {
      // Safari / browsers without permissions.query('camera')
      setPermissionStatus('idle');
    }
  }

  async function stopCamera() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // Ignore stop cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }

  async function processScannedInput(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    setLookingUp(true);
    setLookupStatus(null);
    setCameraError(null);

    try {
      const parsed = parseScannedPayload(trimmed);
      let apiResult: BarcodeLookupResult | null = null;

      if (parsed.barcode) {
        try {
          apiResult = await apiRequest<BarcodeLookupResult>(`/api/barcode/${parsed.barcode}`);
        } catch {
          apiResult = { found: false, barcode: parsed.barcode };
        }
      }

      const finalName = parsed.name || (apiResult?.found ? apiResult.name : undefined);
      const prelim = estimateShelfLife({
        name: finalName,
        category: parsed.category || apiResult?.category,
        storageLocation: parsed.storageLocation || apiResult?.suggestedLocation,
      });

      const finalCategory: FoodCategory =
        parsed.category || apiResult?.category || prelim.suggestedCategory || 'Pantry Staples';
      const finalLocation: StorageLocation =
        parsed.storageLocation || apiResult?.suggestedLocation || prelim.suggestedLocation || 'Pantry';

      const finalEst = estimateShelfLife({
        name: finalName,
        category: finalCategory,
        storageLocation: finalLocation,
      });

      const finalExpiryDate = parsed.expiryDate || apiResult?.estimatedExpiryDate || finalEst.expiryDate;
      const finalDaysAhead = parsed.expiryDate
        ? getDaysRemainingClient(parsed.expiryDate)
        : apiResult?.estimatedShelfLifeDays ?? finalEst.daysAhead;

      const expiryReason =
        parsed.expirySource === 'qr-embedded' && parsed.expiryDate
          ? 'Printed expiry read from QR code'
          : apiResult?.expiryReason || finalEst.reason;

      const weightKg = parsed.weightKg || apiResult?.weightKg || 0.5;
      const resolved: BarcodeLookupResult = {
        found: Boolean(finalName || apiResult?.found),
        barcode: parsed.barcode || apiResult?.barcode || (parsed.kind !== 'barcode' ? 'QR-LABEL' : trimmed),
        name: finalName,
        category: finalCategory,
        quantity: parsed.quantity || 1,
        unit: parsed.unit || apiResult?.unit || 'pack',
        weightKg,
        estimatedValueUsd: apiResult?.estimatedValueUsd ?? 2.5,
        imageUrl: apiResult?.imageUrl,
        source: apiResult?.found ? apiResult.source : parsed.kind,
        suggestedLocation: finalLocation,
        estimatedShelfLifeDays: finalDaysAhead,
        estimatedExpiryDate: finalExpiryDate,
        expiryReason,
      };

      await stopCamera();

      if (resolved.found && resolved.name) {
        setScannedPreview(resolved);
      } else {
        setLookupStatus(
          `Code "${parsed.barcode || trimmed}" wasn't found in Open Food Facts. You can fill in the product name and save with predicted expiry.`
        );
        onDetected(resolved);
      }
    } catch (err) {
      scanLockRef.current = false;
      setLookupStatus(err instanceof Error ? err.message : 'Unable to process scanned code.');
    } finally {
      setLookingUp(false);
    }
  }

  async function requestPermissionAndStartCamera(preferredDeviceId?: string) {
    setCameraError(null);
    setLookupStatus(null);
    setScannedPreview(null);
    scanLockRef.current = false;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionStatus('unsupported');
      setCameraError('Browser camera API is unavailable here. Use "Scan From Image" or manual input below.');
      return;
    }

    setPermissionStatus('requesting');

    try {
      // Request explicit browser camera permission first (with fallback for laptop webcams)
      let probeStream: MediaStream;
      try {
        probeStream = await navigator.mediaDevices.getUserMedia({
          video: preferredDeviceId ? { deviceId: { exact: preferredDeviceId } } : { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        probeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      probeStream.getTracks().forEach((track) => track.stop());
      setPermissionStatus('granted');

      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      const availableCameras = await Html5Qrcode.getCameras().catch(() => []);
      setCameras(availableCameras);

      // Prefer rear camera automatically on first launch
      const rearCamera = availableCameras.find((c) => /back|rear|environment/i.test(c.label));
      const targetCameraId = preferredDeviceId || rearCamera?.id || availableCameras[0]?.id;
      if (targetCameraId) {
        setSelectedCameraId(targetCameraId);
      }

      await stopCamera();

      const instance = new Html5Qrcode('foodwise-qr-reader', {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.DATA_MATRIX,
        ],
        useBarCodeDetectorIfSupported: true,
      });

      scannerRef.current = instance;
      setCameraActive(true);

      const cameraConfig: string | MediaTrackConstraints = targetCameraId
        ? targetCameraId
        : { facingMode: 'environment' };

      await instance.start(
        cameraConfig,
        {
          fps: 12,
          qrbox: (vw, vh) => {
            const width = Math.min(280, Math.max(180, Math.floor(vw * 0.72)));
            const height = Math.min(200, Math.max(140, Math.floor(vh * 0.6)));
            return { width, height };
          },
          aspectRatio: 1.5,
        },
        (decodedText) => {
          if (scanLockRef.current) return;
          scanLockRef.current = true;
          void processScannedInput(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      await stopCamera();
      const errName = err instanceof DOMException ? err.name : '';
      const errMsg = err instanceof Error ? err.message : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || /denied|permission/i.test(errMsg)) {
        setPermissionStatus('denied');
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser site settings, or scan from an image / manual code below.'
        );
      } else if (errName === 'NotFoundError' || /no.*device|not found/i.test(errMsg)) {
        setPermissionStatus('unsupported');
        setCameraError('No camera hardware detected on this device. Use "Scan From Image" or enter a code below.');
      } else {
        setPermissionStatus('idle');
        setCameraError(
          errMsg
            ? `Unable to start camera (${errMsg}). Try "Scan From Image" or manual entry below.`
            : 'Camera unavailable. Try "Scan From Image" or manual entry below.'
        );
      }
    }
  }

  async function handleScanImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    setLookupStatus(null);
    setLookingUp(true);
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      const fileScanner = new Html5Qrcode('foodwise-qr-file-probe', {
        verbose: false,
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
        ],
      });
      const decodedText = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      await processScannedInput(decodedText);
    } catch {
      setLookingUp(false);
      setLookupStatus('No QR code or barcode was detected in that image. Try a clearer photo or enter the code manually.');
    } finally {
      if (fileScanInputRef.current) fileScanInputRef.current.value = '';
    }
  }

  async function handleQuickAddClick() {
    if (!scannedPreview || !onQuickAdd) return;
    setQuickAdding(true);
    try {
      await onQuickAdd(scannedPreview);
      onClose();
    } catch (err) {
      setLookupStatus(err instanceof Error ? err.message : 'Unable to add scanned item.');
    } finally {
      setQuickAdding(false);
    }
  }

  const currencyMeta = CURRENCY_META[currency] || CURRENCY_META.INR;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#102A1E]/45 dark:bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto glass-panel rounded-2xl p-6 space-y-5 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/60 dark:border-[#244031] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#E9F0EA] dark:bg-[#1E3B2C] flex items-center justify-center">
                  <ScanBarcode className="w-5 h-5 text-[#1B4332] dark:text-[#84A98C]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
                    QR & Barcode Camera Scanner
                  </h3>
                  <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                    Auto-fetch product details & predict expiry dates
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-[#5E6D63] dark:text-[#9BB0A3] hover:text-[#1A241E] dark:hover:text-[#EDF3EE] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg transition-colors cursor-pointer"
                aria-label="Close scanner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Hidden probe container for file-based QR/barcode scanning */}
            <div id="foodwise-qr-file-probe" className="hidden" />

            {/* Scanned Product Preview Card */}
            {scannedPreview ? (
              <div className="bg-[#FBF9F4] dark:bg-[#13241B] border border-[#C6D8C9] dark:border-[#345C46] rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] dark:text-[#9FD3B2]">
                    <PackageCheck className="w-4 h-4" />
                    <span>Product Detected · Ready to Add</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#6B7A70] dark:text-[#9BB0A3]">
                    {scannedPreview.source === 'openfoodfacts'
                      ? 'Open Food Facts'
                      : scannedPreview.source === 'catalog'
                        ? 'FoodWise Catalog'
                        : 'QR Label'}
                  </span>
                </div>

                <div className="flex items-start gap-3.5">
                  {scannedPreview.imageUrl ? (
                    <img
                      src={scannedPreview.imageUrl}
                      alt={scannedPreview.name || 'Scanned item'}
                      className="w-16 h-16 rounded-xl object-cover border border-[#DED8C9] dark:border-[#2C4B3A] shrink-0 bg-white"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-[#E9F0EA] dark:bg-[#1E3B2C] flex items-center justify-center shrink-0">
                      <QrCode className="w-6 h-6 text-[#2D6A4F] dark:text-[#84A98C]" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    <h4 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] truncate">
                      {scannedPreview.name}
                    </h4>
                    <p className="text-xs text-[#4A5A4F] dark:text-[#B6C7BC]">
                      {scannedPreview.category} · {scannedPreview.suggestedLocation} · {scannedPreview.weightKg} kg (
                      {scannedPreview.unit})
                    </p>
                    <p className="text-xs font-mono text-[#6B7A70] dark:text-[#9BB0A3] tabular-nums">
                      Est. Value: {formatCurrency(scannedPreview.estimatedValueUsd ?? 2.5, currency)} (
                      {currencyMeta.symbol}) · #{scannedPreview.barcode}
                    </p>
                  </div>
                </div>

                <div className="bg-[#E9F0EA]/75 dark:bg-[#1E3B2C]/75 border border-[#C6D8C9] dark:border-[#345C46] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] dark:text-[#CBE3D2]">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Predicted Expiry:{' '}
                        {scannedPreview.estimatedExpiryDate
                          ? formatLocalizedDate(scannedPreview.estimatedExpiryDate, language)
                          : 'Auto'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#52796F] dark:text-[#9BB0A3] truncate mt-0.5">
                      {scannedPreview.expiryReason}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#1B4332] dark:text-[#9FD3B2] whitespace-nowrap tabular-nums">
                    +{scannedPreview.estimatedShelfLifeDays ?? 7}d
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setScannedPreview(null);
                      scanLockRef.current = false;
                    }}
                    className="px-3 py-2 text-xs font-medium text-[#526056] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Scan Another</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDetected(scannedPreview)}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#1E3529] dark:hover:bg-[#274636] text-[#1A241E] dark:text-[#EDF3EE] rounded-lg cursor-pointer"
                    >
                      Review & Edit
                    </button>
                    {onQuickAdd && (
                      <button
                        type="button"
                        disabled={quickAdding}
                        onClick={() => void handleQuickAddClick()}
                        className="px-4 py-2 text-xs font-semibold bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] rounded-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
                      >
                        {quickAdding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span>{quickAdding ? 'Adding...' : 'Quick Add to Pantry'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Camera Viewport & Permission Bar */}
                <div className="bg-[#EFEAE0]/60 dark:bg-[#14271D]/75 border border-[#DED8C9] dark:border-[#2C4B3A] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#4A5A4F] dark:text-[#B6C7BC]">
                      {permissionStatus === 'granted' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] dark:text-[#84A98C]" />
                          <span>Camera permission granted</span>
                        </>
                      ) : permissionStatus === 'denied' ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FCD34D]" />
                          <span>Camera permission blocked</span>
                        </>
                      ) : permissionStatus === 'unsupported' ? (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5 text-[#6B7A70] dark:text-[#9BB0A3]" />
                          <span>Camera unavailable in this browser</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5 text-[#52796F] dark:text-[#84A98C]" />
                          <span>Supports QR Codes, EAN-13, EAN-8, UPC-A & Code-128</span>
                        </>
                      )}
                    </span>

                    {cameras.length > 1 && cameraActive && (
                      <select
                        value={selectedCameraId}
                        onChange={(e) => void requestPermissionAndStartCamera(e.target.value)}
                        aria-label="Select camera"
                        className="px-2 py-1 text-[11px] bg-white/80 dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-md max-w-[160px]"
                      >
                        {cameras.map((cam, idx) => (
                          <option key={cam.id} value={cam.id}>
                            {cam.label || `Camera ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="relative">
                    <div
                      id="foodwise-qr-reader"
                      className={`w-full overflow-hidden rounded-lg bg-[#143325]/5 dark:bg-black/25 ${
                        cameraActive ? 'min-h-[230px]' : 'h-0'
                      }`}
                    />
                    {lookingUp && cameraActive && (
                      <div className="absolute inset-0 bg-[#102A1E]/60 backdrop-blur-xs rounded-lg flex flex-col items-center justify-center gap-2 text-[#FBF9F4]">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-xs font-medium">Fetching product details & predicting expiry...</span>
                      </div>
                    )}
                  </div>

                  {!cameraActive && (
                    <div className="py-4 text-center space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-[#E9F0EA] dark:bg-[#1E3B2C] flex items-center justify-center mx-auto">
                        <Camera className="w-5 h-5 text-[#1B4332] dark:text-[#84A98C]" />
                      </div>
                      <p className="text-xs text-[#526056] dark:text-[#9BB0A3] max-w-sm mx-auto">
                        Grant camera permission to scan grocery barcodes or food QR labels and auto-fill product info and predicted expiry dates.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          disabled={permissionStatus === 'requesting'}
                          onClick={() => void requestPermissionAndStartCamera()}
                          className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          {permissionStatus === 'requesting' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Camera className="w-3.5 h-3.5" />
                          )}
                          <span>{permissionStatus === 'requesting' ? 'Requesting Permission...' : 'Enable Camera & Scan'}</span>
                        </button>

                        <input
                          ref={fileScanInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleScanImageFile(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={lookingUp}
                          onClick={() => fileScanInputRef.current?.click()}
                          className="px-3.5 py-2 bg-white/80 hover:bg-white dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>Scan From Image</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {cameraActive && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#5E6D63] dark:text-[#9BB0A3]">
                        Hold barcode or QR code steady inside frame
                      </span>
                      <button
                        type="button"
                        onClick={() => void stopCamera()}
                        className="px-3.5 py-1.5 bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#1E3529] dark:hover:bg-[#274636] text-[#1A241E] dark:text-[#EDF3EE] text-xs font-medium rounded-lg cursor-pointer"
                      >
                        Stop Camera
                      </button>
                    </div>
                  )}

                  {cameraError && (
                    <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#3B181A] border border-[#FECACA] dark:border-[#991B1B] rounded-lg px-3 py-2">
                      {cameraError}
                    </p>
                  )}
                </div>

                {/* Manual Barcode / QR Text Lookup */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void processScannedInput(manualCode);
                  }}
                  className="space-y-2"
                >
                  <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC]">
                    Manual Barcode Number or QR Payload
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="e.g. 8901262010016 or QR text"
                      className="flex-1 px-3.5 py-2 text-sm font-mono bg-[#FBF9F4] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]"
                    />
                    <button
                      type="submit"
                      disabled={lookingUp || !manualCode.trim()}
                      className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {lookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      <span>Lookup</span>
                    </button>
                  </div>
                </form>

                {lookupStatus && (
                  <p className="text-xs text-[#526056] dark:text-[#9BB0A3] bg-[#EFEAE0] dark:bg-[#1E3529] rounded-lg px-3 py-2">
                    {lookupStatus}
                  </p>
                )}

                {/* Quick Test Barcodes & QR Sample */}
                <div className="border-t border-[#EFEAE0] dark:border-[#244031] pt-4 space-y-2">
                  <p className="text-xs font-medium text-[#5E6D63] dark:text-[#9BB0A3]">
                    Quick Sample Barcodes & QR Labels
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SAMPLE_SCANS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        disabled={lookingUp}
                        onClick={() => {
                          setManualCode(sample.kind === 'qr' ? sample.label : sample.code);
                          void processScannedInput(sample.code);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        {sample.kind === 'qr' && <QrCode className="w-3 h-3" />}
                        <span>{sample.label}</span>
                        {sample.kind === 'barcode' && <span className="font-mono">· {sample.code.slice(-4)}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
