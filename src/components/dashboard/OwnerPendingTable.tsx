import React from 'react';
import { ArrowRight, Users } from 'lucide-react';
import type { OwnerAggregatedStats } from '../../types';

interface OwnerPendingTableProps {
  owners: OwnerAggregatedStats[];
  onSelectOwner: (owner: OwnerAggregatedStats) => void;
  onViewAllOwners: () => void;
}

export const OwnerPendingTable: React.FC<OwnerPendingTableProps> = ({
  owners,
  onSelectOwner,
  onViewAllOwners,
}) => {
  const sorted = [...owners]
    .filter((o) => o.status === 'active' || o.totalTrips > 0)
    .sort((a, b) => b.overdue10 - a.overdue10 || b.podPending - a.podPending)
    .slice(0, 5);

  return (
    <section
      aria-labelledby="owner-pending-title"
      className="card-surface rounded-[18px] p-4 sm:p-5 flex flex-col h-full"
    >
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <h2
          id="owner-pending-title"
          className="text-[16px] sm:text-[17px] font-extrabold text-[#002057] tracking-tight leading-snug"
        >
          POD Pending by Transport Owner
        </h2>
      </div>

      {sorted.length === 0 ? (
        <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center text-center px-4 py-8 rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE]">
          <div className="w-11 h-11 rounded-2xl bg-[#EEF4FC] text-[#0B65E8] flex items-center justify-center mb-2.5">
            <Users className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-[#002057]">No active Transport Owners yet</p>
          <p className="text-xs text-[#526581] mt-1 max-w-[240px]">
            Approve registered owners and assign trips to track owner-wise pending PODs here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1 px-1 flex-1">
          <table className="w-full min-w-[300px] border-separate border-spacing-0 text-left">
            <thead>
              <tr className="text-[12px] sm:text-[13px] font-bold">
                <th className="py-2.5 pl-3 pr-2 w-9 bg-[#E8EEF8] text-[#002057] rounded-tl-xl border-b border-[#D5DFEE]">
                  #
                </th>
                <th className="py-2.5 px-2 bg-[#E8EEF8] text-[#002057] border-b border-[#D5DFEE]">
                  Transport Owner
                </th>
                <th className="py-2.5 px-2.5 text-center w-[76px] bg-[#DCE7F7] text-[#002057] border-b border-[#C9D8EE] whitespace-nowrap">
                  Pending
                </th>
                <th className="py-2.5 px-2.5 text-center w-[84px] bg-[#FADDDD] text-[#B91C1C] rounded-tr-xl border-b border-[#F2C6C6] whitespace-nowrap">
                  10+ Days
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((owner, idx) => (
                <tr
                  key={owner.ownerUid}
                  onClick={() => onSelectOwner(owner)}
                  tabIndex={0}
                  role="button"
                  aria-label={`View pending PODs for ${owner.displayName}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectOwner(owner);
                    }
                  }}
                  className="group cursor-pointer text-[13px] sm:text-[13.5px] transition-colors hover:bg-[#F3F7FD] focus-visible:outline-none focus-visible:bg-[#EDF4FC]"
                >
                  <td className="py-3 pl-3 pr-2 font-semibold text-[#526581] border-b border-[#EBF0F7] tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="py-3 px-2 font-semibold text-[#0B1F3A] group-hover:text-[#0B65E8] border-b border-[#EBF0F7] truncate max-w-[160px] sm:max-w-none transition-colors">
                    {owner.displayName}
                  </td>
                  <td className="py-3 px-2.5 text-center font-extrabold text-[#0B1F3A] bg-[#F2F6FC] group-hover:bg-[#E7EFFB] border-b border-[#E2EAF5] tabular-nums transition-colors">
                    {owner.podPending}
                  </td>
                  <td className="py-3 px-2.5 text-center font-extrabold text-[#D91E18] bg-[#FDF1F1] group-hover:bg-[#FBE4E4] border-b border-[#F5E0E0] tabular-nums transition-colors">
                    {owner.overdue10}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="pt-3.5 mt-auto flex justify-end">
        <button
          type="button"
          onClick={onViewAllOwners}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#0452C8] hover:text-[#002057] transition-colors py-1 px-1 rounded-lg whitespace-nowrap"
        >
          <span>View All Owners</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
