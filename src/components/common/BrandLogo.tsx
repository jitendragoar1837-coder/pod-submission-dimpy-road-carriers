import React, { useState } from 'react';
import { FileCheck2, Truck } from 'lucide-react';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
  /**
   * 'circular' renders the approved circular POD document & checkmark badge
   * (no truck illustration, no company text inside the icon).
   * 'default' preserves the legacy asset for untouched portals.
   */
  variant?: 'default' | 'circular';
}

const CIRCULAR_BADGE_SRC = '/assets/aistudio/POD_Document_Verification_Badge_159750f7.png';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  className = '',
  variant = 'default',
}) => {
  const [hasError, setHasError] = useState(false);

  if (variant === 'circular') {
    return (
      <div
        className={`rounded-full bg-white flex items-center justify-center overflow-hidden shadow-md ring-2 ring-white/80 shrink-0 ${
          compact ? 'w-10 h-10 p-0.5' : 'w-[84px] h-[84px] p-1'
        } ${className}`}
      >
        {hasError ? (
          <FileCheck2
            className={compact ? 'w-5 h-5 text-[#002057]' : 'w-10 h-10 text-[#002057]'}
            aria-hidden="true"
          />
        ) : (
          <img
            src={CIRCULAR_BADGE_SRC}
            alt="DMP POD"
            referrerPolicy="no-referrer"
            onError={() => setHasError(true)}
            className="w-full h-full object-contain rounded-full"
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={`bg-white flex items-center justify-center overflow-hidden shadow-md ${
        compact ? 'w-11 h-11 rounded-xl p-1' : 'w-[148px] h-[126px] rounded-[22px] p-1.5'
      } ${className}`}
    >
      {hasError ? (
        <div className="flex flex-col items-center justify-center text-[#002057]">
          <Truck className={compact ? 'w-5 h-5 text-[#FF7A00]' : 'w-10 h-10 text-[#FF7A00]'} />
          {!compact && (
            <span className="mt-1 font-extrabold italic text-base tracking-tight leading-none">
              <span className="text-[#002057]">DMP </span>
              <span className="text-[#D91E18]">POD</span>
            </span>
          )}
        </div>
      ) : (
        <img
          src="/dmp-pod-logo.png"
          alt="DMP POD logo"
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className={`w-full h-full object-contain ${compact ? 'scale-105' : 'scale-[1.06]'}`}
        />
      )}
    </div>
  );
};
