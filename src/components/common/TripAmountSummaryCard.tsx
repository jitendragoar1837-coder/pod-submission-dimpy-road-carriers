import React from 'react';
import { ListOrdered } from 'lucide-react';
import { formatINR } from '../../firebase/firestore';

interface TripAmountSummaryCardProps {
  title?: string;
  freightAmount: number;
  commissionAmount: number;
  loadingExpenses: number;
  tdsAmount: number;
  advancePaid: number;
  balanceAmount: number;
  className?: string;
}

export const TripAmountSummaryCard: React.FC<TripAmountSummaryCardProps> = ({
  title = 'Trip Amount Summary',
  freightAmount,
  commissionAmount,
  loadingExpenses,
  tdsAmount,
  advancePaid,
  balanceAmount,
  className = '',
}) => {
  const isNegative = balanceAmount < 0;

  return (
    <section className={`card-surface rounded-[18px] overflow-hidden ${className}`}>
      <div className="flex items-center gap-2.5 bg-[#EAF2FD] text-[#002057] px-4 py-2.5 border-b border-[#D5E3F7]">
        <ListOrdered className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-[#0B65E8] shrink-0" />
        <h2 className="text-[14.5px] sm:text-[15.5px] font-extrabold tracking-tight">{title}</h2>
      </div>

      {/* Mobile Compact Stacked Layout (matches mockup, zero horizontal scroll) */}
      <div className="sm:hidden p-3 space-y-2.5">
        <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#E2EAF5] bg-[#F8FAFD] px-2 py-2.5 text-center">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-[#526581] leading-tight">Freight</p>
            <p className="mt-1 font-mono text-[11.5px] font-extrabold text-[#002057] tabular-nums break-all">
              {formatINR(freightAmount)}
            </p>
          </div>
          <div className="min-w-0 border-l border-[#E2EAF5] pl-1">
            <p className="text-[10px] font-bold text-[#526581] leading-tight">Commission</p>
            <p className="mt-1 font-mono text-[11.5px] font-extrabold text-[#002057] tabular-nums break-all">
              {formatINR(commissionAmount)}
            </p>
          </div>
          <div className="min-w-0 border-l border-[#E2EAF5] pl-1">
            <p className="text-[10px] font-bold text-[#526581] leading-tight">Expense</p>
            <p className="mt-1 font-mono text-[11.5px] font-extrabold text-[#002057] tabular-nums break-all">
              {formatINR(loadingExpenses)}
            </p>
          </div>
          <div className="min-w-0 border-l border-[#E2EAF5] pl-1">
            <p className="text-[10px] font-bold text-[#526581] leading-tight">TDS</p>
            <p className="mt-1 font-mono text-[11.5px] font-extrabold text-[#002057] tabular-nums break-all">
              {formatINR(tdsAmount)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-[#DCE5F1] overflow-hidden">
          <div className="bg-white px-3 py-2.5 text-center">
            <p className="text-[11px] font-bold text-[#526581]">Advance</p>
            <p className="mt-0.5 font-mono text-[15px] font-extrabold text-[#0B8F08] tabular-nums">
              {formatINR(advancePaid)}
            </p>
          </div>
          <div
            className={`px-3 py-2.5 text-center border-l border-[#DCE5F1] ${
              isNegative ? 'bg-[#FEF2F2]' : 'bg-[#E8FBE8]'
            }`}
          >
            <p
              className={`text-[11px] font-extrabold ${
                isNegative ? 'text-[#B91C1C]' : 'text-[#0B8F08]'
              }`}
            >
              Balance
            </p>
            <p
              className={`mt-0.5 font-mono text-[15px] font-extrabold tabular-nums ${
                isNegative ? 'text-[#D91E18]' : 'text-[#0B8F08]'
              }`}
            >
              {formatINR(balanceAmount)}
            </p>
          </div>
        </div>
      </div>

      {/* Desktop 6-Column Horizontal Strip */}
      <div className="hidden sm:block p-4">
        <div className="grid grid-cols-6 rounded-xl border border-[#CBD7E6] overflow-hidden">
          {[
            { label: 'Freight (₹)', value: formatINR(freightAmount), head: 'bg-[#EEF4FC] text-[#002057]', cell: 'bg-white text-[#002057]' },
            { label: 'Commission (₹)', value: formatINR(commissionAmount), head: 'bg-[#EEF4FC] text-[#002057]', cell: 'bg-white text-[#002057]' },
            { label: 'Loading Expenses (₹)', value: formatINR(loadingExpenses), head: 'bg-[#EEF4FC] text-[#002057]', cell: 'bg-white text-[#002057]' },
            { label: 'TDS (₹)', value: formatINR(tdsAmount), head: 'bg-[#EEF4FC] text-[#002057]', cell: 'bg-white text-[#002057]' },
            { label: 'Advance (₹)', value: formatINR(advancePaid), head: 'bg-[#EEF4FC] text-[#002057]', cell: 'bg-white text-[#0B8F08]' },
            {
              label: 'Balance (₹)',
              value: formatINR(balanceAmount),
              head: isNegative ? 'bg-[#FEE2E2] text-[#991B1B]' : 'bg-[#EEF4FC] text-[#002057]',
              cell: isNegative ? 'bg-[#FEF2F2] text-[#D91E18]' : 'bg-[#E8FBE8] text-[#0B8F08]',
            },
          ].map((col, idx) => (
            <div
              key={col.label}
              className={`min-w-0 flex flex-col ${idx > 0 ? 'border-l border-[#D5DFEE]' : ''}`}
            >
              <div className={`px-2 py-2.5 text-center text-[11.5px] lg:text-[12.5px] font-extrabold border-b border-[#D5DFEE] ${col.head}`}>
                {col.label}
              </div>
              <div className={`px-2 py-3 text-center font-mono text-[14.5px] lg:text-[16px] font-extrabold tabular-nums ${col.cell}`}>
                {col.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
