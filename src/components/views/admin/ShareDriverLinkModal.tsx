import React, { useEffect, useState } from 'react';
import {
  Link2,
  X,
  Copy,
  Check,
  MessageCircle,
  Loader2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  ShieldOff,
} from 'lucide-react';
import type { FirestoreTrip } from '../../../types';
import {
  createDriverPodLink,
  revokeDriverPodLink,
  type DriverPodLinkResponse,
} from '../../../services/driverPodService';

interface ShareDriverLinkModalProps {
  trip: FirestoreTrip;
  ownerName: string;
  onClose: () => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

function formatExpiryDate(ms: number): string {
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ShareDriverLinkModal: React.FC<ShareDriverLinkModalProps> = ({
  trip,
  ownerName,
  onClose,
  onToast,
}) => {
  const [generating, setGenerating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [linkData, setLinkData] = useState<DriverPodLinkResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoked, setRevoked] = useState(false);

  const generateLink = async () => {
    setError(null);
    setRevoked(false);
    setCopied(false);
    setGenerating(true);
    try {
      const res = await createDriverPodLink(trip.id, 7);
      setLinkData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate Driver POD upload link.'
      );
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    void generateLink();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id]);

  const handleCopy = async () => {
    if (!linkData?.linkUrl) return;
    try {
      await navigator.clipboard.writeText(linkData.linkUrl);
      setCopied(true);
      onToast('Driver POD upload link copied.', 'success');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onToast('Copy failed. Please copy the link manually.', 'warning');
    }
  };

  const handleShareWhatsApp = () => {
    if (!linkData?.linkUrl) return;
    const message = [
      'Dimpy Road Carrier Hyderabad — POD Upload',
      `Trip No.: ${trip.lrNumber}`,
      `Owner: ${ownerName}`,
      `Route: ${trip.routeFrom} → ${trip.routeTo}`,
      `Vehicle: ${trip.vehicleNumber}`,
      '',
      'Please open this link to upload both Front and Back POD photos:',
      linkData.linkUrl,
    ].join('\n');

    const waUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleRevoke = async () => {
    setError(null);
    setRevoking(true);
    try {
      await revokeDriverPodLink(trip.id);
      setRevoked(true);
      setLinkData(null);
      onToast(`Driver link revoked for trip ${trip.lrNumber}.`, 'info');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not revoke this link.'
      );
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#00163B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-driver-link-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F1] w-full max-w-md max-h-[90dvh] overflow-y-auto pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[#EBF0F7]">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#EEF4FC] text-[#0B65E8] flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </span>
            <h2
              id="share-driver-link-title"
              className="text-[17px] font-extrabold text-[#002057]"
            >
              Share Trip Link
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close popup"
            className="p-2 rounded-xl hover:bg-[#EEF3FA] text-[#526581]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Trip Summary (non-financial) */}
          <div className="rounded-xl bg-[#F4F7FB] border border-[#E2E9F3] p-3.5 space-y-1.5 text-[13px]">
            <div className="flex justify-between gap-3">
              <span className="text-[#526581] font-semibold">Trip No.</span>
              <span className="font-mono font-extrabold text-[#002057]">{trip.lrNumber}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#526581] font-semibold shrink-0">Owner</span>
              <span className="font-bold text-[#0B1F3A] text-right break-words">
                {ownerName}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#526581] font-semibold shrink-0">Route</span>
              <span className="font-bold text-[#0B1F3A] text-right break-words">
                {trip.routeFrom} → {trip.routeTo}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#526581] font-semibold">Vehicle</span>
              <span className="font-mono font-extrabold text-[#002057]">{trip.vehicleNumber}</span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {revoked && (
            <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-3.5 py-2.5 text-xs font-semibold text-[#9A3412]">
              Previous driver upload link has been revoked and can no longer be used.
            </div>
          )}

          {generating && (
            <div className="rounded-xl border border-[#DCE5F1] bg-[#F8FAFD] px-4 py-6 text-center space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#0B65E8] mx-auto" />
              <p className="text-xs font-bold text-[#002057]">
                Generating secure one-trip upload link…
              </p>
            </div>
          )}

          {!generating && linkData && (
            <>
              {!linkData.whatsappConfigured && (
                <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-3.5 py-2.5 flex items-start gap-2 text-[11.5px] font-semibold text-[#9A3412]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#EA580C]" />
                  <span>
                    WhatsApp Business Cloud API is not configured yet on Cloud Functions. Drivers will see a warning and cannot complete submission until photo delivery credentials are added.
                  </span>
                </div>
              )}

              {linkData.whatsappConfigured && linkData.whatsappTemplateConfigured === false && (
                <div className="rounded-xl bg-[#EEF4FC] border border-[#C7DBFA] px-3.5 py-2.5 flex items-start gap-2 text-[11.5px] font-semibold text-[#002057]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#0B65E8]" />
                  <span>
                    No approved Meta image-header template is configured. Free-form photo delivery will work only inside an open 24-hour WhatsApp customer service window.
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-[#002057] mb-1.5">
                  Driver POD Upload Link
                </label>
                <div className="flex items-stretch gap-2">
                  <div className="flex-1 min-w-0 rounded-xl border border-[#CBD7E6] bg-[#F8FAFD] px-3 py-2.5 text-[12px] font-mono text-[#0B65E8] break-all select-all">
                    {linkData.linkUrl}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    aria-label="Copy Driver POD Upload Link"
                    className="px-3 rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#EEF4FC] text-[#002057] flex items-center justify-center shrink-0"
                  >
                    {copied ? (
                      <Check className="w-4 h-4 text-[#0B8F08]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#64748B]">
                  Single-use, no login required, zero financial data · Expires{' '}
                  <strong>{formatExpiryDate(linkData.expiresAtMs)}</strong>
                </p>
              </div>

              {/* Primary Actions */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="w-full min-h-[46px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  Share on WhatsApp
                </button>
                <p className="text-[10.5px] text-[#64748B] text-center leading-snug">
                  Opens WhatsApp with the upload link text for the driver. Submitted photos are delivered separately via Meta WhatsApp Cloud API.
                </p>

                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="w-full min-h-[44px] rounded-xl border border-[#CBD7E6] bg-white hover:bg-[#F3F7FD] text-[#002057] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-[#0B8F08]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#0B65E8]" />
                  )}
                  {copied ? 'Link Copied' : 'Copy Link'}
                </button>
              </div>

              {/* Security Controls: Rotate & Revoke */}
              <div className="pt-2 border-t border-[#EBF0F7] flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={generating || revoking}
                  onClick={() => void generateLink()}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B65E8] hover:text-[#002057]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Generate New Link
                </button>
                <button
                  type="button"
                  disabled={generating || revoking}
                  onClick={() => void handleRevoke()}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D91E18] hover:text-[#991B1B]"
                >
                  {revoking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldOff className="w-3.5 h-3.5" />
                  )}
                  Revoke Link
                </button>
              </div>
            </>
          )}

          {!generating && !linkData && (
            <button
              type="button"
              onClick={() => void generateLink()}
              className="w-full min-h-[44px] rounded-xl bg-[#FF7A00] hover:bg-[#E56C00] text-white text-sm font-extrabold flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Generate New Driver Link
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
