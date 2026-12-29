import React from 'react';
import { Truck, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import type { NavKey } from '../../types';

interface KpiCardsProps {
  totalTrips: number;
  podReceived: number;
  podPending: number;
  overdue10: number;
  onCardClick: (target: NavKey, filter?: string) => void;
}

export const KpiCards: React.FC<KpiCardsProps> = ({
  totalTrips,
  podReceived,
  podPending,
  overdue10,
  onCardClick,
}) => {
  const cards: Array<{
    key: string;
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    gradient: string;
    shadow: string;
    target: NavKey;
    filter?: string;
    iconBg?: boolean;
  }> = [
    {
      key: 'trips',
      label: 'Total Trips',
      value: totalTrips,
      icon: Truck,
      gradient: 'linear-gradient(135deg, #0D70F6 0%, #034BC2 100%)',
      shadow: '0 6px 18px rgba(4, 75, 193, 0.24)',
      target: 'trips',
    },
    {
      key: 'received',
      label: 'POD Received',
      value: podReceived,
      icon: CheckCircle2,
      gradient: 'linear-gradient(135deg, #0E9C0B 0%, #066C04 100%)',
      shadow: '0 6px 18px rgba(6, 108, 4, 0.24)',
      target: 'pod',
      filter: 'Received',
    },
    {
      key: 'pending',
      label: 'POD Pending',
      value: podPending,
      icon: Clock,
      gradient: 'linear-gradient(135deg, #FF8B00 0%, #F16200 100%)',
      shadow: '0 6px 18px rgba(241, 98, 0, 0.25)',
      target: 'pod',
      filter: 'Pending',
    },
    {
      key: 'overdue',
      label: '10+ Days Pending',
      value: overdue10,
      icon: AlertTriangle,
      gradient: 'linear-gradient(135deg, #EB1919 0%, #B70707 100%)',
      shadow: '0 6px 18px rgba(183, 7, 7, 0.24)',
      target: 'pod',
      filter: 'Overdue 10+',
    },
  ];

  return (
    <section
      aria-label="Key transport metrics"
      className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 lg:gap-5"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onCardClick(card.target, card.filter)}
            className="kpi-card group text-left rounded-[16px] sm:rounded-[18px] px-4 py-4 sm:px-5 sm:py-5 text-white flex items-center gap-3 sm:gap-4 min-h-[92px] sm:min-h-[112px] w-full focus-visible:outline-[#002057]"
            style={{ background: card.gradient, boxShadow: card.shadow }}
          >
            <div className="shrink-0 flex items-center justify-center w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white/14 transition-transform duration-150 group-hover:scale-105">
              <Icon className="w-7 h-7 sm:w-9 sm:h-9 text-white stroke-[2.2]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] sm:text-[14px] font-semibold text-white/95 leading-snug truncate">
                {card.label}
              </p>
              <p className="mt-0.5 text-[28px] sm:text-[38px] lg:text-[42px] font-extrabold leading-none tracking-tight tabular-nums">
                {card.value}
              </p>
            </div>
          </button>
        );
      })}
    </section>
  );
};
