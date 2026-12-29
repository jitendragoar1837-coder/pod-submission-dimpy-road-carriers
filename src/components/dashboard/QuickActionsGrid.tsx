import React from 'react';
import {
  Truck,
  CloudUpload,
  Package,
  IndianRupee,
  BookOpen,
  BarChart3,
} from 'lucide-react';

export type QuickActionKey =
  | 'new_trip'
  | 'pod_management'
  | 'courier_entry'
  | 'payments'
  | 'owner_ledger'
  | 'reports';

interface QuickActionsGridProps {
  onAction: (action: QuickActionKey) => void;
}

const ACTIONS: Array<{
  key: QuickActionKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  hoverBg: string;
}> = [
  {
    key: 'new_trip',
    label: 'New Trip',
    icon: Truck,
    iconColor: '#0A66EE',
    hoverBg: 'group-hover:bg-[#EBF3FF]',
  },
  {
    key: 'pod_management',
    label: 'POD Management',
    icon: CloudUpload,
    iconColor: '#6F3DF4',
    hoverBg: 'group-hover:bg-[#F2EDFF]',
  },
  {
    key: 'courier_entry',
    label: 'Courier Entry',
    icon: Package,
    iconColor: '#FF7A00',
    hoverBg: 'group-hover:bg-[#FFF2E6]',
  },
  {
    key: 'payments',
    label: 'Payments & UTR',
    icon: IndianRupee,
    iconColor: '#0B9808',
    hoverBg: 'group-hover:bg-[#EBF8EB]',
  },
  {
    key: 'owner_ledger',
    label: 'Owner Ledger',
    icon: BookOpen,
    iconColor: '#0A66EE',
    hoverBg: 'group-hover:bg-[#EBF3FF]',
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: BarChart3,
    iconColor: '#6F3DF4',
    hoverBg: 'group-hover:bg-[#F2EDFF]',
  },
];

export const QuickActionsGrid: React.FC<QuickActionsGridProps> = ({ onAction }) => {
  return (
    <section aria-label="Quick actions">
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.key}
              type="button"
              onClick={() => onAction(action.key)}
              className="card-surface card-surface-hover group rounded-[16px] sm:rounded-[18px] px-3 py-4 sm:py-5 flex flex-col items-center justify-center gap-2.5 text-center min-h-[104px] sm:min-h-[116px]"
            >
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors duration-150 ${action.hoverBg}`}
                style={{ color: action.iconColor }}
              >
                <Icon
                  className="w-8 h-8 stroke-[2.2] transition-transform duration-150 group-hover:scale-105"
                  aria-hidden="true"
                />
              </div>
              <span className="text-[13px] sm:text-[14px] font-extrabold text-[#002057] leading-tight whitespace-nowrap">
                {action.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
