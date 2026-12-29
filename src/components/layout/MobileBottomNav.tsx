import React from 'react';
import { Home, Truck, FileText, IndianRupee, BarChart3 } from 'lucide-react';
import type { NavKey } from '../../types';

interface MobileBottomNavProps {
  activeNav: NavKey;
  onSelectNav: (nav: NavKey) => void;
}

const MOBILE_TABS: Array<{
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'dashboard', label: 'Dashboard', icon: Home },
  { key: 'trips', label: 'Trips', icon: Truck },
  { key: 'pod', label: 'POD', icon: FileText },
  { key: 'payments', label: 'Payments', icon: IndianRupee },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeNav, onSelectNav }) => {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#002057] border-t border-white/10 grid grid-cols-5 items-stretch px-1 pt-1 pb-safe shadow-[0_-6px_24px_rgba(0,22,61,0.22)]"
    >
      {MOBILE_TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive =
          activeNav === tab.key ||
          (tab.key === 'trips' && (activeNav === 'trip_details' || activeNav === 'new_trip')) ||
          (tab.key === 'pod' && activeNav === 'pod_pending_report');
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onSelectNav(tab.key)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-col items-center justify-center min-h-[54px] px-0.5 py-1.5 rounded-xl transition-colors ${
              isActive
                ? 'bg-[#FF7A00] text-white shadow-[0_4px_12px_rgba(255,122,0,0.4)]'
                : 'text-white/80 hover:text-white active:bg-white/10'
            }`}
          >
            <Icon className="w-[19px] h-[19px] shrink-0" />
            <span
              className={`mt-1 text-[10px] leading-none whitespace-nowrap ${
                isActive ? 'font-extrabold' : 'font-semibold'
              }`}
            >
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
