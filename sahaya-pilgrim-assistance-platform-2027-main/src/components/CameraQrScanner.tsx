import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  confirmCheckInApi,
  verifyQrPassApi,
  type QrVerificationVerdict,
} from '../services/bookingEngine';
import type { BookingRecord } from '../types/sahaya';

interface CameraQrScannerProps {
  onCheckInSuccess?: (booking: BookingRecord) => void;
  onInspectBooking?: (booking: BookingRecord) => void;
}

interface VerificationState {
  verdict: QrVerificationVerdict;
  legacyPass?: boolean;
  booking?: BookingRecord;
  reason: string;
  viaCamera: boolean;
}

export const CameraQrScanner: React.FC<CameraQrScannerProps> = ({
  onCheckInSuccess,
  onInspectBooking,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanningLockRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInNotes, setCheckInNotes] = useState('');
  const [checkInMessage, setCheckInMessage] = useState('');
  const [result, setResult] = useState<VerificationState | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const runVerification = useCallback(
    async (payload: string, viaCamera: boolean) => {
      const trimmed = payload.trim();
      if (!trimmed) return;
      setVerifying(true);
      setCheckInMessage('');
      setResult(null);
      try {
        const resp = await verifyQrPassApi(trimmed);
        if (!resp.ok || !resp.verdict) {
          setResult({
            verdict: 'invalid',
            reason: resp.reason || 'Server rejected QR verification request.',
            viaCamera,
          });
        } else {
          setResult({
            verdict: resp.verdict,
            legacyPass: resp.legacyPass,
            booking: resp.booking,
            reason: resp.reason || '',
            viaCamera,
          });
        }
      } catch (err) {
        setResult({
          verdict: 'invalid',
          reason:
            err instanceof Error
              ? err.message
              : 'Network error while verifying QR pass.',
          viaCamera,
        });
      } finally {
        setVerifying(false);
        scanningLockRef.current = false;
      }
    },
    []
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && !scanningLockRef.current) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (decoded && decoded.data) {
          scanningLockRef.current = true;
          setManualInput(decoded.data);
          stopCamera();
          void runVerification(decoded.data, true);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [runVerification, stopCamera]);

  const startCamera = async () => {
    setCameraError('');
    setCheckInMessage('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera scanning is not available in this browser or device. Use the manual QR / Booking ID field below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          void videoRef.current.play().then(() => {
            rafRef.current = requestAnimationFrame(scanFrame);
          });
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in browser settings or use manual lookup below.'
          : 'Unable to open camera on this device. Use manual QR payload or Booking ID entry below.';
      setCameraError(msg);
      stopCamera();
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(manualInput, false);
  };

  const handleConfirmCheckIn = async () => {
    if (!result?.booking) return;
    setCheckingIn(true);
    setCheckInMessage('');
    try {
      const resp = await confirmCheckInApi({
        bookingId: result.booking.bookingId,
        viaQr: result.viaCamera || manualInput.startsWith('SAHAYA'),
        notes: checkInNotes.trim() || undefined,
      });
      if (!resp.ok) {
        setCheckInMessage(`Check-in blocked: ${resp.reason || 'Unknown error.'}`);
      } else {
        setCheckInMessage(
          `Check-in completed for ${result.booking.bookingId}. Pass has been marked used to prevent replay.`
        );
        const updated = resp.booking || {
          ...result.booking,
          status: 'Checked In' as const,
          checkinStatus: 'Checked In' as const,
        };
        setResult({
          ...result,
          verdict: 'already_used',
          booking: updated,
          reason: `Checked in just now by Help Desk (${updated.bookingId}).`,
        });
        setCheckInNotes('');
        if (onCheckInSuccess) onCheckInSuccess(updated);
      }
    } catch (err) {
      setCheckInMessage(
        err instanceof Error ? err.message : 'Unable to complete check-in.'
      );
    } finally {
      setCheckingIn(false);
    }
  };

  const renderVerdictBanner = () => {
    if (!result) return null;

    const styles: Record<
      QrVerificationVerdict,
      { wrap: string; icon: React.ReactNode; title: string }
    > = {
      valid: {
        wrap: 'bg-emerald-50 border-emerald-300 text-emerald-950',
        icon: <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0" />,
        title: result.legacyPass
          ? 'VALID LEGACY PASS — VERIFIED AGAINST DATABASE'
          : 'VALID SIGNED SAHAYA PASS',
      },
      already_used: {
        wrap: 'bg-amber-50 border-amber-300 text-amber-950',
        icon: <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0" />,
        title: 'ALREADY USED / CHECKED IN',
      },
      suspicious: {
        wrap: 'bg-red-50 border-red-400 text-red-950',
        icon: <ShieldAlert className="w-6 h-6 text-red-700 shrink-0" />,
        title: 'SUSPICIOUS OR TAMPERED QR PASS',
      },
      wrong_ghat: {
        wrap: 'bg-red-50 border-red-300 text-red-950',
        icon: <XCircle className="w-6 h-6 text-red-700 shrink-0" />,
        title: 'WRONG GHAT / OUTSIDE DESK SCOPE',
      },
      not_confirmed: {
        wrap: 'bg-amber-50 border-amber-300 text-amber-950',
        icon: <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0" />,
        title: 'BOOKING NOT CONFIRMED FOR CHECK-IN',
      },
      invalid: {
        wrap: 'bg-red-50 border-red-300 text-red-950',
        icon: <XCircle className="w-6 h-6 text-red-700 shrink-0" />,
        title: 'INVALID QR CODE OR BOOKING ID',
      },
    };

    const meta = styles[result.verdict];

    return (
      <div className={`mt-4 border-2 rounded-xl p-4 ${meta.wrap}`}>
        <div className="flex items-start gap-3">
          {meta.icon}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-extrabold tracking-wide">{meta.title}</p>
            <p className="text-sm mt-1">{result.reason}</p>
          </div>
        </div>

        {result.booking && (
          <div className="mt-4 bg-white border border-slate-200 rounded-lg p-4 text-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Authoritative Booking Record
                </p>
                <p className="text-lg font-bold text-slate-900">
                  {result.booking.pilgrimName}
                  {result.booking.profileIncomplete && (
                    <span className="ml-2 inline-block px-2 py-0.5 text-xs font-semibold bg-amber-100 text-amber-900 rounded">
                      IVR Details Pending
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right">
                <span className="font-mono text-sm font-bold text-teal-800">
                  {result.booking.bookingId}
                </span>
                <p className="text-xs text-slate-500">
                  Status: <strong>{result.booking.status}</strong>
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Visit Date</dt>
                <dd className="font-semibold">{result.booking.visitDate}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Arrival Window</dt>
                <dd className="font-semibold">{result.booking.arrivalWindow}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Assigned Ghat</dt>
                <dd className="font-semibold">{result.booking.ghatName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Pilgrims &amp; Mobility</dt>
                <dd className="font-semibold">
                  {result.booking.pilgrimsCount} pilgrim(s) ·{' '}
                  {result.booking.wheelchairRequired ? 'Wheelchair Needed' : 'No Wheelchair'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Companion</dt>
                <dd className="font-medium">
                  {result.booking.companionPreference === 'sahaya_volunteer'
                    ? 'SAHAYA Volunteer'
                    : result.booking.companionName || 'Family Companion'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Verification</dt>
                <dd className="font-medium">
                  {result.booking.verificationStatus || 'Unverified'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Reporting Desk</dt>
                <dd className="font-medium">{result.booking.reportingLocation}</dd>
              </div>
            </dl>

            {result.verdict === 'valid' && (
              <div className="mt-4 pt-3 border-t border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Optional Check-In Note (no Aadhaar or ID numbers)
                  </label>
                  <input
                    type="text"
                    value={checkInNotes}
                    onChange={(e) => setCheckInNotes(e.target.value)}
                    placeholder="e.g., Pilgrim arrived with family companion at Gate 1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleConfirmCheckIn()}
                    disabled={checkingIn}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-bold hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {checkingIn ? 'Checking In...' : 'Confirm Pilgrim Check-In'}
                  </button>
                  {onInspectBooking && (
                    <button
                      type="button"
                      onClick={() => onInspectBooking(result.booking!)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50"
                    >
                      <UserCheck className="w-4 h-4" />
                      Verify Identity / Eligibility First
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {checkInMessage && (
          <div className="mt-3 p-3 rounded-lg bg-white border border-slate-200 text-sm font-semibold text-slate-900">
            {checkInMessage}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <QrCode className="w-5 h-5 text-teal-700" />
            QR Pass Scanner &amp; Server Verification
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Verifies cryptographic signature, nonce, Ghat scope, and replay protection on the server before check-in. Every scan is logged.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (cameraActive ? stopCamera() : void startCamera())}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold ${
            cameraActive
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'bg-teal-700 text-white hover:bg-teal-800'
          }`}
        >
          {cameraActive ? (
            <>
              <CameraOff className="w-4 h-4" />
              Stop Camera
            </>
          ) : (
            <>
              <Camera className="w-4 h-4" />
              Start Camera Scan
            </>
          )}
        </button>
      </div>

      {cameraError && (
        <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
          {cameraError}
        </div>
      )}

      {cameraActive && (
        <div className="mt-4 relative rounded-xl overflow-hidden bg-slate-950 max-w-md mx-auto border-2 border-teal-600">
          <video
            ref={videoRef}
            className="w-full h-64 object-cover"
            muted
            playsInline
          />
          <canvas ref={canvasRef} className="hidden" />
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-48 h-48 border-2 border-white/80 rounded-lg shadow-inner" />
          </div>
          <div className="bg-slate-900/90 text-white text-xs text-center py-2 px-3">
            Hold the pilgrim&apos;s SAHAYA QR pass steady inside the frame...
          </div>
        </div>
      )}

      {/* Manual QR / Booking ID fallback */}
      <form onSubmit={handleManualSubmit} className="mt-4">
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Manual Fallback: Paste Signed QR Token or Enter Booking ID
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="SAHAYA2.SHY-2027-...... or SHY-2027-123456"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={verifying || !manualInput.trim()}
            className="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
          >
            {verifying ? 'Verifying...' : 'Verify Pass'}
          </button>
        </div>
      </form>

      {renderVerdictBanner()}
    </div>
  );
};
