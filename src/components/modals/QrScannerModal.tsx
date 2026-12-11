'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, ImageUp, RefreshCw, X, AlertCircle, ShieldCheck } from 'lucide-react';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (rawValue: string) => void;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats: string[] }) => NativeBarcodeDetector;

function getNativeQrDetector(): NativeBarcodeDetector | null {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
    return new Ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

let jsQrPromise: Promise<typeof import('jsqr').default> | null = null;
function loadJsQr() {
  // Code-split jsQR so browsers with native BarcodeDetector never download it
  jsQrPromise ??= import('jsqr').then((m) => m.default ?? (m as unknown as typeof import('jsqr').default));
  return jsQrPromise;
}

/**
 * Decodes a QR code from a canvas 2D frame using jsQR fallback.
 */
async function decodeCanvasWithJsQr(canvas: HTMLCanvasElement): Promise<string | null> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const jsQR = await loadJsQr();
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'dontInvert',
  });
  return result?.data?.trim() || null;
}

/**
 * Standalone helper allowing direct QR decoding from an uploaded image or screenshot.
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const nativeDetector = getNativeQrDetector();
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = bitmapUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);

    if (nativeDetector) {
      try {
        const codes = await nativeDetector.detect(canvas);
        const match = codes.find((c) => c.rawValue && c.rawValue.trim().length > 0);
        if (match?.rawValue) return match.rawValue.trim();
      } catch {
        // Fall through to jsQR if native BarcodeDetector fails on this platform
      }
    }

    return await decodeCanvasWithJsQr(canvas);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({ isOpen, onClose, onDetected }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const detectedOnceRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectedRef.current = onDetected;
  }, [onClose, onDetected]);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);

  const stopCamera = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Sync open state with native modal <dialog> + closedby="any" pointerdown/pointerup fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      detectedOnceRef.current = false;
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      stopCamera();
      dialog.close();
    }

    const handleClose = () => {
      stopCamera();
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss for browsers lacking native dialog.closedBy (e.g. Safari)
    const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };
    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [isOpen, stopCamera]);

  // Start rear camera and scan QR frames using BarcodeDetector (native) or lazy jsQR fallback
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    let rafId = 0;
    let lastScanMs = 0;

    async function start() {
      stopCamera();
      setStatus('starting');
      setErrorMsg('');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMsg('Live camera scanning is unavailable in this browser context. Upload a QR screenshot below instead.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          setHasMultipleCameras(devices.filter((d) => d.kind === 'videoinput').length > 1);
        } catch {
          // Ignore device enumeration restrictions
        }

        setStatus('scanning');
        const nativeDetector = getNativeQrDetector();

        const tick = async (ts: number) => {
          if (cancelled || detectedOnceRef.current) return;
          if (ts - lastScanMs >= 180) {
            lastScanMs = ts;
            const v = videoRef.current;
            const canvas = canvasRef.current;
            if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
              let found: string | null = null;
              if (nativeDetector) {
                try {
                  const codes = await nativeDetector.detect(v);
                  found = codes.find((c) => c.rawValue?.trim())?.rawValue?.trim() || null;
                } catch {
                  // Fall through to canvas jsQR decode below
                }
              }
              if (!found && canvas) {
                const maxSide = 720;
                const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
                canvas.width = Math.round(v.videoWidth * scale);
                canvas.height = Math.round(v.videoHeight * scale);
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                  try {
                    found = await decodeCanvasWithJsQr(canvas);
                  } catch {
                    // Continue scanning next frame
                  }
                }
              }
              if (found && !cancelled && !detectedOnceRef.current) {
                detectedOnceRef.current = true;
                stopCamera();
                onDetectedRef.current(found);
                dialogRef.current?.close('scanned');
                return;
              }
            }
          }
          rafId = requestAnimationFrame((nextTs) => {
            void tick(nextTs);
          });
        };

        rafId = requestAnimationFrame((nextTs) => {
          void tick(nextTs);
        });
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        setStatus('error');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMsg('Camera permission was denied. Allow camera access for this site or upload a QR screenshot below.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMsg('No camera was detected on this device. Upload a QR screenshot below instead.');
        } else {
          setErrorMsg('Could not start camera preview. You can upload a QR code screenshot below instead.');
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [isOpen, facingMode, stopCamera]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const value = await decodeQrFromImageFile(file);
      if (!value) {
        setErrorMsg('No QR code found in that image. Try cropping closer to the QR square.');
        setStatus('error');
        return;
      }
      detectedOnceRef.current = true;
      stopCamera();
      onDetected(value);
      dialogRef.current?.close('scanned');
    } catch {
      setErrorMsg('Failed to read QR code from that image file.');
      setStatus('error');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="qr-scanner-title"
      data-qr-scanner-dialog="true"
      className="mwg-dialog w-full max-w-md rounded-2xl"
    >
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-focus)] rounded-2xl overflow-hidden shadow-2xl text-[var(--text-normal)]">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-purple-400 shrink-0" aria-hidden="true" />
            <h1 id="qr-scanner-title" className="text-sm font-bold truncate">
              Scan Pairing QR Code
            </h1>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {hasMultipleCameras && (
              <button
                type="button"
                onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                aria-label="Switch camera"
                title="Switch camera"
                className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => dialogRef.current?.close('cancel')}
              aria-label="Close QR scanner"
              className="touch-target sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-normal)] hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="relative aspect-square w-full max-w-[320px] mx-auto rounded-xl overflow-hidden bg-black border border-[var(--border-subtle)] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${status === 'error' ? 'hidden' : 'block'}`}
            />
            <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

            {status === 'scanning' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-10 rounded-2xl border-2 border-purple-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              />
            )}

            {status === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-neutral-300 bg-black/70">
                <RefreshCw className="w-5 h-5 animate-spin text-purple-400" aria-hidden="true" />
                <span>Starting camera…</span>
              </div>
            )}

            {status === 'error' && (
              <div className="p-5 text-center space-y-2 text-xs text-rose-200">
                <AlertCircle className="w-6 h-6 text-rose-400 mx-auto" aria-hidden="true" />
                <p className="leading-relaxed">{errorMsg}</p>
              </div>
            )}
          </div>

          <p className="text-[11px] text-center text-[var(--text-muted)] flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Stays inside the installed PWA — processed 100% on-device.</span>
          </p>

          <div className="flex items-center gap-2">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleImagePick(e)}
              className="hidden"
            />
            <button
              type="button"
              autoFocus
              onClick={() => imageInputRef.current?.click()}
              className="touch-target sm:min-h-0 flex-1 py-2.5 px-3 rounded-xl bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <ImageUp className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span>Scan from QR Image</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
