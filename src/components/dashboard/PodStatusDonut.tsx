import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';

interface PodStatusDonutProps {
  totalTrips: number;
  received: number;
  pending: number;
  onSegmentClick?: (status: 'Received' | 'Pending') => void;
  title?: string;
}

interface DonutTooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number; payload: { pct: number; color: string } }>;
}

const DonutTooltip: React.FC<DonutTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="bg-white border border-[#DCE5F1] rounded-xl px-3 py-2 shadow-lg text-xs tabular-nums">
      <p className="font-bold text-[#002057]">{item.name}</p>
      <p className="text-[#526581] mt-0.5">
        <span className="font-bold text-[#0B1F3A]">{item.value}</span> trips ({item.payload.pct}%)
      </p>
    </div>
  );
};

export const PodStatusDonut: React.FC<PodStatusDonutProps> = ({
  totalTrips,
  received,
  pending,
  onSegmentClick,
  title = 'POD Status',
}) => {
  const hasData = totalTrips > 0;
  const receivedPct = hasData ? Math.round((received / totalTrips) * 100) : 0;
  const pendingPct = hasData ? 100 - receivedPct : 0;

  const data = [
    { name: 'Received', value: received, pct: receivedPct, color: '#0B8F08' },
    { name: 'Pending', value: pending, pct: pendingPct, color: '#FF7A00' },
  ];

  const chartData = hasData
    ? data
    : [{ name: 'No Trips', value: 1, pct: 0, color: '#E2E8F2' }];

  return (
    <section
      aria-labelledby="pod-status-title"
      className="card-surface rounded-[18px] p-4 sm:p-5 flex flex-col h-full"
    >
      <h2
        id="pod-status-title"
        className="text-[16px] sm:text-[17px] font-extrabold text-[#002057] tracking-tight mb-3"
      >
        {title}
      </h2>

      <div className="flex flex-row sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-4 sm:gap-5 lg:gap-4 my-auto">
        <div className="relative w-[158px] h-[158px] sm:w-[172px] sm:h-[172px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius="62%"
                outerRadius="92%"
                startAngle={90}
                endAngle={-270}
                paddingAngle={hasData ? 2.5 : 0}
                stroke="#FFFFFF"
                strokeWidth={2}
                isAnimationActive={false}
                onClick={(entry) => {
                  if (
                    hasData &&
                    onSegmentClick &&
                    (entry.name === 'Received' || entry.name === 'Pending')
                  ) {
                    onSegmentClick(entry.name);
                  }
                }}
                className={hasData ? 'cursor-pointer outline-none' : 'outline-none'}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              {hasData && <Tooltip content={<DonutTooltip />} />}
            </PieChart>
          </ResponsiveContainer>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[12px] font-bold text-[#0B1F3A] leading-tight">Total</span>
            <span className="text-[26px] sm:text-[28px] font-extrabold text-[#002057] leading-none mt-0.5 tabular-nums">
              {totalTrips}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3.5 min-w-0">
          {data.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => onSegmentClick?.(item.name as 'Received' | 'Pending')}
              className="flex items-start gap-2.5 text-left rounded-lg px-2 py-1 -mx-2 hover:bg-[#F3F7FD] transition-colors"
            >
              <span
                className="w-3.5 h-3.5 rounded-[4px] mt-0.5 shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-[#0B1F3A] leading-tight">
                  {item.name}
                </p>
                <p className="text-[13px] font-semibold text-[#334663] mt-0.5 tabular-nums whitespace-nowrap">
                  {item.value} ({item.pct}%)
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
