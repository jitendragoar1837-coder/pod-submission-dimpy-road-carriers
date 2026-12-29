import React, { useState } from 'react';
import {
  Download,
  Share,
  PlusSquare,
  X,
  Smartphone,
  MoreVertical,
  BellRing,
  CheckCircle2,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isIOSSafari, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0B8F08]">
          <CheckCircle2 className="w-4 h-4" />
          Installed as Standalone App
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const shouldRender = isInstallable || isIOS || isAndroid || variant === 'settings';
  if (!shouldRender) return null;

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-white/90 hover:bg-white/10 transition-colors whitespace-nowrap'
      : variant === 'settings'
        ? 'inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#002057] text-white text-xs font-extrabold hover:bg-[#062f75] transition-colors whitespace-nowrap shrink-0'
        : 'hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD7E6] bg-white text-[#002057] text-xs font-semibold hover:bg-[#F3F7FC] transition-colors whitespace-nowrap shrink-0';

  const label = isInstallable
    ? 'Install App'
    : isIOS
      ? 'Add to Home'
      : 'Install App';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#00163d]/60 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/dmp-pod-logo.png"
                  alt="DMP POD"
                  className="w-11 h-11 rounded-xl border border-[#DCE5F1] bg-white p-1 object-contain shrink-0"
                />
                <div>
                  <h3 id="pwa-guide-title" className="text-lg font-extrabold text-[#002057]">
                    Install DMP POD
                  </h3>
                  <p className="text-xs text-[#526581]">
                    Add to your home screen for standalone, full-screen app access.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[#526581] hover:bg-[#EEF3FA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {/* Android Chrome Section */}
              <div
                className={`rounded-2xl border p-4 space-y-2.5 ${
                  isAndroid && !isIOS
                    ? 'border-[#0B65E8] bg-[#F1F6FE]'
                    : 'border-[#DCE5F1] bg-[#F8FAFD]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#002057]">
                  <Smartphone className="w-4 h-4 text-[#0B65E8]" />
                  Android (Google Chrome)
                </div>
                <ol className="space-y-1.5 text-xs text-[#334663] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <MoreVertical className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0B65E8]" />
                    <span>
                      Tap the <strong>⋮ Menu</strong> button in the top-right corner of Chrome.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Download className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#FF7A00]" />
                    <span>
                      Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and
                      confirm. DMP POD opens full screen from your app drawer with push alert
                      support.
                    </span>
                  </li>
                </ol>
              </div>

              {/* iPhone Safari Section */}
              <div
                className={`rounded-2xl border p-4 space-y-2.5 ${
                  isIOS
                    ? 'border-[#FF7A00] bg-[#FFF7ED]'
                    : 'border-[#DCE5F1] bg-[#F8FAFD]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#002057]">
                  <Share className="w-4 h-4 text-[#FF7A00]" />
                  iPhone / iPad (Safari)
                </div>
                {isIOS && !isIOSSafari && (
                  <p className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#B91C1C]">
                    For full standalone PWA & push support on iOS, please open this URL in{' '}
                    <strong>Safari</strong>.
                  </p>
                )}
                <ol className="space-y-1.5 text-xs text-[#334663] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <Share className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0B65E8]" />
                    <span>
                      In <strong>Safari</strong>, tap the <strong>Share</strong> icon at the
                      bottom toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <PlusSquare className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#FF7A00]" />
                    <span>
                      Scroll down and tap <strong>Add to Home Screen</strong>, keep the name{' '}
                      <strong>DMP POD</strong>, then tap <strong>Add</strong>.
                    </span>
                  </li>
                </ol>
                <div className="flex items-start gap-2 pt-1 text-[11.5px] text-[#526581]">
                  <BellRing className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#002057]" />
                  <span>
                    <strong>iOS Push Note:</strong> Apple requires{' '}
                    <strong>iOS 16.4 or newer</strong> and launching DMP POD from the Home Screen
                    icon before Web Push notifications can be enabled.
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full py-2.5 px-4 rounded-xl bg-[#002057] text-white text-sm font-extrabold hover:bg-[#062f75] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
