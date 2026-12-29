import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { TrendingUp } from 'lucide-react';

export interface TrendPoint {
  date: string;
  pending: number;
  received: number;
  overdue: number;
}

interface PendingTrendChartProps {
  data: TrendPoint[];
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; dataKey: string; payload: TrendPoint }>;
  label?: string;
}

const TrendTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  return (
    <div className="bg-white border border-[#DCE5F1] rounded-xl px-3.5 py-2.5 shadow-lg text-xs">
      <p className="font-bold text-[#002057] mb-1.5">{label}</p>
      <div className="space-y-1 tabular-nums">
        <p className="flex items-center justify-between gap-4 text-[#0B1F3A]">
          <span className="text-[#526581]">Pending PODs</span>
          <span className="font-bold text-[#F16200]">{point.pending}</span>
        </p>
        <p className="flex items-center justify-between gap-4 text-[#0B1F3A]">
          <span className="text-[#526581]">Received</span>
          <span className="font-bold text-[#0B8F08]">{point.received}</span>
        </p>
        <p className="flex items-center justify-between gap-4 text-[#0B1F3A]">
          <span className="text-[#526581]">10+ Days</span>
          <span className="font-bold text-[#D91E18]">{point.overdue}</span>
        </p>
      </div>
    </div>
  );
};

export const PendingTrendChart: React.FC<PendingTrendChartProps> = ({ data }) => {
  const peak = data.length > 0 ? Math.max(...data.map((d) => d.pending)) : 0;
  const maxVal = Math.max(5, Math.ceil(peak / 5) * 5);

  return (
    <section
      aria-labelledby="pending-trend-title"
      className="card-surface rounded-[18px] p-4 sm:p-5 flex flex-col h-full"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2
          id="pending-trend-title"
          className="text-[16px] sm:text-[17px] font-extrabold text-[#002057] tracking-tight"
        >
          Pending POD Trend
        </h2>
        <span className="text-xs font-medium text-[#526581] whitespace-nowrap">
          Live Firestore data
        </span>
      </div>

      {data.length === 0 ? (
        <div className="flex-1 min-h-[225px] flex flex-col items-center justify-center text-center px-4 py-8 rounded-xl bg-[#F8FAFD] border border-dashed border-[#D3DFEE]">
          <div className="w-11 h-11 rounded-2xl bg-[#FFF2E6] text-[#FF7A00] flex items-center justify-center mb-2.5">
            <TrendingUp className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-[#002057]">No trend data yet</p>
          <p className="text-xs text-[#526581] mt-1 max-w-[220px]">
            Pending POD trends appear automatically as trips are created and unloaded.
          </p>
        </div>
      ) : (
        <div className="w-full h-[225px] sm:h-[245px] lg:flex-1 lg:min-h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 12, left: -18, bottom: 4 }}>
              <defs>
                <linearGradient id="pendingOrangeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF6B00" stopOpacity={0.34} />
                  <stop offset="100%" stopColor="#FF6B00" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#E2E8F2" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#3E516D', fontSize: 11, fontWeight: 600 }}
                tickLine={false}
                axisLine={{ stroke: '#CBD5E1' }}
                dy={6}
              />
              <YAxis
                domain={[0, maxVal]}
                allowDecimals={false}
                tick={{ fill: '#3E516D', fontSize: 11, fontWeight: 600 }}
                tickLine={false}
                axisLine={false}
                tickCount={6}
              />
              <Tooltip content={<TrendTooltip />} />
              <Area
                type="monotone"
                dataKey="pending"
                stroke="#FF5500"
                strokeWidth={3.2}
                fill="url(#pendingOrangeFill)"
                dot={{ r: 4.5, fill: '#FF5500', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                activeDot={{ r: 6.5, fill: '#FF5500', stroke: '#FFFFFF', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};
