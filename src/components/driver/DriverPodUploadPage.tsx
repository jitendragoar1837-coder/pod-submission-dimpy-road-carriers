import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Lock,
  Loader2,
  ImagePlus,
  RefreshCw,
  Upload,
  Trash2,
} from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import {
  DriverPodApiError,
  fetchDriverPodTrip,
  submitDriverPodPhotos,
  type DriverPodPublicTrip,
  type DriverPodSubmitSuccess,
} from '../../services/driverPodService';

interface DriverPodUploadPageProps {
  token: string;
}

function formatServerDateTime(ms?: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatWhatsAppStatusLabel(status?: string): string {
  switch (status) {
    case 'delivered':
      return 'Delivered';
    case 'read':
      return 'Read';
    case 'failed':
      return 'Failed';
    case 'retry_pending':
      return 'Retry Pending';
    case 'sent':
      return 'Sent';
    default:
      return 'Sent';
  }
}

export const DriverPodUploadPage: React.FC<DriverPodUploadPageProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [trip, setTrip] = useState<DriverPodPublicTrip | null>(null);
  const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(null);

  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [docketFile, setDocketFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);
  const [docketPreview, setDocketPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<DriverPodSubmitSuccess | null>(null);

  const frontCameraRef = useRef<HTMLInputElement>(null);
  const frontGalleryRef = useRef<HTMLInputElement>(null);
  const backCameraRef = useRef<HTMLInputElement>(null);
  const backGalleryRef = useRef<HTMLInputElement>(null);
  const docketCameraRef = useRef<HTMLInputElement>(null);
  const docketGalleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    void fetchDriverPodTrip(token)
      .then((data) => {
        if (!active) return;
        setTrip(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DriverPodApiError) {
          setLoadError({ code: err.code, message: err.message });
        } else {
          setLoadError({
            code: 'REQUEST_FAILED',
            message: 'Unable to open this POD upload link.',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    return () => {
      if (frontPreview) URL.revokeObjectURL(frontPreview);
    };
  }, [frontPreview]);

  useEffect(() => {
    return () => {
      if (backPreview) URL.revokeObjectURL(backPreview);
    };
  }, [backPreview]);

  useEffect(() => {
    return () => {
      if (docketPreview) URL.revokeObjectURL(docketPreview);
    };
  }, [docketPreview]);

  const handleSelectPhoto = (side: 'front' | 'back' | 'docket', file: File | null) => {
    setSubmitError(null);
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setSubmitError('Please select a valid JPEG, PNG, or WebP photo.');
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    if (side === 'front') {
      if (frontPreview) URL.revokeObjectURL(frontPreview);
      setFrontFile(file);
      setFrontPreview(nextUrl);
    } else if (side === 'back') {
      if (backPreview) URL.revokeObjectURL(backPreview);
      setBackFile(file);
      setBackPreview(nextUrl);
    } else {
      if (docketPreview) URL.revokeObjectURL(docketPreview);
      setDocketFile(file);
      setDocketPreview(nextUrl);
    }
  };

  const handleClearDocket = () => {
    if (docketPreview) URL.revokeObjectURL(docketPreview);
    setDocketFile(null);
    setDocketPreview(null);
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    if (!frontFile && !backFile) {
      setSubmitError('Please upload both Front POD and Back POD photos before submitting.');
      return;
    }
    if (!frontFile) {
      setSubmitError('Front POD photo is required.');
      return;
    }
    if (!backFile) {
      setSubmitError('Back POD photo is required.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitDriverPodPhotos(token, frontFile, backFile, docketFile);
      setSubmitResult(result);
    } catch (err) {
      if (err instanceof DriverPodApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Submission could not be completed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#EEF3FA] flex flex-col">
      {/* Isolated Corporate Header — NO menus, NO other portal links */}
      <header className="bg-gradient-to-r from-[#001A47] via-[#002663] to-[#001A47] text-white px-4 py-3.5 shadow-md pt-safe">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <BrandLogo variant="circular" compact />
          <div className="min-w-0">
            <h1 className="text-[17px] font-extrabold tracking-tight leading-tight">
              POD Submission
            </h1>
            <span className="inline-block mt-0.5 rounded-full bg-[#FF7A00] px-2.5 py-0.5 text-[11px] font-extrabold text-white tracking-tight">
              Dimpy Road Carrier Hyderabad
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-5 pb-safe flex flex-col gap-4">
        {/* Loading */}
        {loading && (
          <div className="bg-white rounded-2xl border border-[#DCE5F1] p-8 text-center shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin text-[#FF7A00] mx-auto" />
            <p className="mt-3 text-sm font-bold text-[#002057]">
              Verifying secure trip link…
            </p>
          </div>
        )}

        {/* Invalid / Expired / Revoked Link */}
        {!loading && loadError && (
          <div className="bg-white rounded-2xl border border-[#FECACA] p-6 text-center shadow-sm space-y-3">
            <div className="w-14 h-14 rounded-full bg-[#FEF2F2] text-[#D91E18] flex items-center justify-center mx-auto">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-extrabold text-[#002057]">
              {loadError.code === 'EXPIRED'
                ? 'Link Expired'
                : loadError.code === 'REVOKED'
                  ? 'Link Revoked'
                  : 'Invalid Upload Link'}
            </h2>
            <p className="text-sm text-[#526581] leading-relaxed">{loadError.message}</p>
            <p className="text-xs text-[#64748B] pt-1">
              Please contact Dimpy Road Carrier Hyderabad office to receive a valid trip link.
            </p>
          </div>
        )}

        {/* Successful Submission Confirmation (only shown after server + WhatsApp acceptance) */}
        {!loading && trip && submitResult && (
          <div className="bg-white rounded-2xl border border-[#BBF7D0] p-6 text-center shadow-sm space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#E8FBE8] text-[#0B8F08] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div>
              <h2 className="text-[20px] font-extrabold text-[#002057]">
                POD Successfully Submitted
              </h2>
              <p className="text-xs text-[#0B8F08] font-bold mt-1">
                Both photos accepted for WhatsApp delivery &amp; recorded
              </p>
            </div>

            <div className="rounded-xl bg-[#F4F7FB] border border-[#DCE5F1] p-4 text-left text-sm space-y-2">
              <div className="flex justify-between gap-3">
                <span className="text-[#526581] font-semibold">Trip No.</span>
                <span className="font-mono font-extrabold text-[#002057]">{submitResult.tripNumber}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#526581] font-semibold">Submitted By</span>
                <span className="font-extrabold text-[#0B8F08]">{submitResult.submittedBy}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#526581] font-semibold">Date &amp; Time</span>
                <span className="font-bold text-[#0B1F3A] text-right">
                  {formatServerDateTime(submitResult.submittedAtMs)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#526581] font-semibold">Docket Photo</span>
                <span className="font-bold text-[#0B1F3A]">
                  {submitResult.hasDocketPhoto ? 'Included' : 'Not attached'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#526581] font-semibold">WhatsApp Status</span>
                <span className="font-extrabold text-[#0B65E8] text-xs">
                  {formatWhatsAppStatusLabel(submitResult.whatsappDeliveryStatus)}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] pt-1 leading-snug">
                Status updates to Delivered automatically once Meta confirms receipt on the company WhatsApp number.
              </p>
            </div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[46px] rounded-xl bg-[#002057] hover:bg-[#062f75] text-white text-sm font-extrabold transition-colors"
            >
              OK
            </button>
          </div>
        )}

        {/* Already Submitted State (prevents duplicate submissions) */}
        {!loading && trip && !submitResult && trip.alreadySubmitted && (
          <div className="bg-white rounded-2xl border border-[#BBF7D0] p-6 text-center shadow-sm space-y-3">
            <div className="w-14 h-14 rounded-full bg-[#E8FBE8] text-[#0B8F08] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-extrabold text-[#002057]">POD Already Submitted</h2>
            <div className="rounded-xl bg-[#F4F7FB] p-3.5 text-left text-sm space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-[#526581]">Trip No.</span>
                <span className="font-mono font-bold text-[#002057]">{trip.tripNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526581]">Vehicle No.</span>
                <span className="font-mono font-bold text-[#002057]">{trip.vehicleNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526581]">Submitted By</span>
                <span className="font-bold text-[#0B8F08]">Driver</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526581]">Docket Photo</span>
                <span className="font-semibold text-[#0B1F3A]">
                  {trip.hasDocketPhoto ? 'Included' : 'Not attached'}
                </span>
              </div>
              {trip.whatsappDeliveryStatus ? (
                <div className="flex justify-between gap-2">
                  <span className="text-[#526581]">WhatsApp Status</span>
                  <span className="font-bold text-[#0B65E8]">
                    {formatWhatsAppStatusLabel(trip.whatsappDeliveryStatus)}
                  </span>
                </div>
              ) : null}
              {trip.submittedAtMs ? (
                <div className="flex justify-between gap-2">
                  <span className="text-[#526581]">Date &amp; Time</span>
                  <span className="font-semibold text-[#0B1F3A]">
                    {formatServerDateTime(trip.submittedAtMs)}
                  </span>
                </div>
              ) : null}
            </div>
            <p className="text-xs text-[#526581]">
              Duplicate submissions are blocked. Contact office if a correction is required.
            </p>
          </div>
        )}

        {/* Active Trip Upload Screen */}
        {!loading && trip && !submitResult && !trip.alreadySubmitted && (
          <>
            {/* Trip Summary Card — strictly NO financial info */}
            <section className="bg-white rounded-2xl border border-[#DCE5F1] p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#FF7A00] text-white flex items-center justify-center shrink-0">
                  <Upload className="w-4 h-4" />
                </div>
                <h2 className="text-[17px] font-extrabold text-[#002057]">
                  POD Upload (Driver)
                </h2>
              </div>

              <div className="rounded-xl bg-[#F4F7FB] border border-[#E2E9F3] p-3.5 space-y-2 text-[13.5px]">
                <div className="flex justify-between gap-3">
                  <span className="text-[#526581] font-semibold">Trip No.</span>
                  <span className="font-mono font-extrabold text-[#002057]">{trip.tripNumber}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#526581] font-semibold shrink-0">Transport Owner</span>
                  <span className="font-bold text-[#0B1F3A] text-right break-words">
                    {trip.ownerName}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#526581] font-semibold">Vehicle No.</span>
                  <span className="font-mono font-extrabold text-[#002057]">{trip.vehicleNumber}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#526581] font-semibold shrink-0">Route</span>
                  <span className="font-bold text-[#0B1F3A] text-right break-words">
                    {trip.routeFrom} → {trip.routeTo}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-3 py-2.5 text-xs font-semibold text-[#9A3412]">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#EA580C]" />
                <span>
                  You can only upload the POD for this assigned trip. No other trip, payment, or ledger information is accessible.
                </span>
              </div>
            </section>

            {/* Honest WhatsApp Configuration Notice */}
            {!trip.whatsappConfigured && (
              <div
                role="alert"
                className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[#991B1B]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Company WhatsApp Business Cloud API is not configured on the server yet. Submit is blocked until confirmed WhatsApp delivery is enabled.
                </span>
              </div>
            )}

            {/* Slot 1: Front POD */}
            <section className="bg-white rounded-2xl border border-[#DCE5F1] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-extrabold text-[#002057]">1. Front POD *</h3>
                {frontFile ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E8FBE8] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0B8F08]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Selected
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-[#E66A00]">Required</span>
                )}
              </div>

              {frontPreview ? (
                <div className="relative rounded-xl overflow-hidden border border-[#BBF7D0] bg-[#F8FAFD]">
                  <img
                    src={frontPreview}
                    alt="Front POD preview"
                    className="w-full max-h-56 object-contain bg-slate-50"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#CBD7E6] bg-[#F8FAFD] px-4 py-6 text-center text-xs text-[#64748B] font-medium">
                  No Front POD photo selected yet
                </div>
              )}

              <input
                ref={frontCameraRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleSelectPhoto('front', e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <input
                ref={frontGalleryRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleSelectPhoto('front', e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => frontCameraRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B65E8] hover:bg-[#0853C0] disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  Take Photo
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => frontGalleryRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] disabled:opacity-60 text-[#002057] text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  {frontFile ? (
                    <RefreshCw className="w-4 h-4 shrink-0" />
                  ) : (
                    <ImagePlus className="w-4 h-4 shrink-0" />
                  )}
                  {frontFile ? 'Change Photo' : 'Choose Photo'}
                </button>
              </div>
            </section>

            {/* Slot 2: Back POD */}
            <section className="bg-white rounded-2xl border border-[#DCE5F1] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-extrabold text-[#002057]">2. Back POD *</h3>
                {backFile ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E8FBE8] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0B8F08]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Selected
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-[#E66A00]">Required</span>
                )}
              </div>

              {backPreview ? (
                <div className="relative rounded-xl overflow-hidden border border-[#BBF7D0] bg-[#F8FAFD]">
                  <img
                    src={backPreview}
                    alt="Back POD preview"
                    className="w-full max-h-56 object-contain bg-slate-50"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#CBD7E6] bg-[#F8FAFD] px-4 py-6 text-center text-xs text-[#64748B] font-medium">
                  No Back POD photo selected yet
                </div>
              )}

              <input
                ref={backCameraRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleSelectPhoto('back', e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <input
                ref={backGalleryRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleSelectPhoto('back', e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => backCameraRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B65E8] hover:bg-[#0853C0] disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  Take Photo
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => backGalleryRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] disabled:opacity-60 text-[#002057] text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  {backFile ? (
                    <RefreshCw className="w-4 h-4 shrink-0" />
                  ) : (
                    <ImagePlus className="w-4 h-4 shrink-0" />
                  )}
                  {backFile ? 'Change Photo' : 'Choose Photo'}
                </button>
              </div>
            </section>

            {/* Slot 3: Optional Docket Photo */}
            <section className="bg-white rounded-2xl border border-[#DCE5F1] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-extrabold text-[#002057]">
                  3. Docket Photo <span className="text-xs font-semibold text-[#64748B]">(Optional)</span>
                </h3>
                {docketFile ? (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E8FBE8] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0B8F08]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Selected
                    </span>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleClearDocket}
                      aria-label="Remove optional Docket photo"
                      className="p-1 rounded-lg text-[#D91E18] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-[#64748B]">Optional</span>
                )}
              </div>

              {docketPreview ? (
                <div className="relative rounded-xl overflow-hidden border border-[#BBF7D0] bg-[#F8FAFD]">
                  <img
                    src={docketPreview}
                    alt="Docket photo preview"
                    className="w-full max-h-48 object-contain bg-slate-50"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#CBD7E6] bg-[#F8FAFD] px-4 py-4 text-center text-xs text-[#64748B] font-medium">
                  Attach docket / courier slip copy if available (not mandatory)
                </div>
              )}

              <input
                ref={docketCameraRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleSelectPhoto('docket', e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <input
                ref={docketGalleryRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleSelectPhoto('docket', e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => docketCameraRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-[#0B65E8] bg-[#EEF4FC] hover:bg-[#DCE7F7] disabled:opacity-60 text-[#002057] text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4 shrink-0 text-[#0B65E8]" />
                  Take Photo
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => docketGalleryRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] disabled:opacity-60 text-[#002057] text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  {docketFile ? (
                    <RefreshCw className="w-4 h-4 shrink-0" />
                  ) : (
                    <ImagePlus className="w-4 h-4 shrink-0" />
                  )}
                  {docketFile ? 'Change Photo' : 'Choose Photo'}
                </button>
              </div>
            </section>

            {submitError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Single Prominent Submit Button */}
            <button
              type="button"
              disabled={submitting || !frontFile || !backFile || !trip.whatsappConfigured}
              onClick={() => void handleSubmit()}
              className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-[#FF8400] to-[#F25D00] hover:from-[#F27900] hover:to-[#DC5300] disabled:opacity-55 text-white text-[16px] font-extrabold shadow-[0_8px_22px_rgba(242,93,0,0.34)] flex items-center justify-center gap-2 transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Uploading &amp; Sending to WhatsApp…</span>
                </>
              ) : (
                <span>Submit</span>
              )}
            </button>

            <p className="text-center text-[11px] text-[#64748B] pb-2">
              JPEG, PNG, or WebP · Max 5 MB per photo · Front &amp; Back mandatory · Docket optional
            </p>
          </>
        )}
      </main>
    </div>
  );
};
