import React from 'react';
import { Home, Truck, CloudUpload, BookOpen } from 'lucide-react';
import type { OwnerNavKey } from '../../types';

interface OwnerMobileBottomNavProps {
  activeNav: OwnerNavKey;
  onSelectNav: (nav: OwnerNavKey) => void;
}

const TABS: Array<{
  key: OwnerNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'dashboard', label: 'Dashboard', icon: Home },
  { key: 'trips', label: 'Trips', icon: Truck },
  { key: 'upload_pod', label: 'POD', icon: CloudUpload },
  { key: 'ledger', label: 'Ledger', icon: BookOpen },
];

export const OwnerMobileBottomNav: React.FC<OwnerMobileBottomNavProps> = ({
  activeNav,
  onSelectNav,
}) => {
  return (
    <nav
      aria-label="Owner mobile quick navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#001B4A] px-2 pt-2 pb-safe grid grid-cols-4 gap-1.5 shadow-[0_-6px_20px_rgba(0,22,61,0.22)]"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeNav === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onSelectNav(tab.key)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-col items-center justify-center rounded-xl min-h-[50px] py-1.5 transition-colors ${
              isActive
                ? 'bg-[#FF7A00] text-white shadow-[0_4px_12px_rgba(255,122,0,0.4)]'
                : 'text-white/85 hover:bg-white/10'
            }`}
          >
            <Icon className="w-[20px] h-[20px]" />
            <span className="mt-0.5 text-[11px] font-bold leading-tight whitespace-nowrap">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
