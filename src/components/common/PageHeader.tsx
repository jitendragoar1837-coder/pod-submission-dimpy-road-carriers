import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  onBack?: () => void;
  backLabel?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  icon: Icon,
  onBack,
  backLabel = 'Back',
  actions,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className="w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center text-white shrink-0 shadow-[0_6px_16px_rgba(255,122,0,0.3)]"
          style={{ background: 'linear-gradient(135deg, #FF991A 0%, #FF6B00 100%)' }}
        >
          <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
        </div>
        <div className="min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0B65E8] hover:text-[#002057] mb-0.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {backLabel}
            </button>
          )}
          <h1 className="text-[20px] sm:text-[25px] font-extrabold text-[#002057] tracking-tight leading-tight break-words">
            {title}
          </h1>
          <p className="text-[12.5px] sm:text-[13.5px] text-[#526581] mt-0.5 leading-snug break-words">
            {subtitle}
          </p>
        </div>
      </div>

      {actions && (
        <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto sm:shrink-0">{actions}</div>
      )}
    </div>
  );
};
