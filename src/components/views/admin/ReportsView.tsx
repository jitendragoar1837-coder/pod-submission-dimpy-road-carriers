import React, { useMemo, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import type {
  FirestoreLedgerEntry,
  FirestorePayment,
  FirestoreTrip,
  OwnerAggregatedStats,
} from '../../../types';
import {
  formatDateShort,
  formatINR,
  getEffectivePodStatus,
  getTripPendingDays,
  type UserProfile,
} from '../../../firebase/firestore';
import { PageHeader } from '../../common/PageHeader';

interface ReportsViewProps {
  trips: FirestoreTrip[];
  payments: FirestorePayment[];
  ledger: FirestoreLedgerEntry[];
  owners: UserProfile[];
  ownerStats: OwnerAggregatedStats[];
}

type ReportTab = 'trips' | 'pod' | 'payments' | 'owners' | 'ledger';

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\n'
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  trips,
  payments,
  ledger,
  owners,
  ownerStats,
}) => {
  const [tab, setTab] = useState<ReportTab>('trips');

  const ownerMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    owners.forEach((o) => map.set(o.uid, o));
    return map;
  }, [owners]);

  const ownerBarData = useMemo(
    () =>
      ownerStats
        .slice(0, 8)
        .map((o) => ({
          name: o.displayName.length > 14 ? `${o.displayName.slice(0, 14)}…` : o.displayName,
          pending: o.podPending,
          overdue: o.overdue10,
        })),
    [ownerStats]
  );

  const paymentChartData = useMemo(() => {
    let advance = 0;
    let finalBalance = 0;
    let detention = 0;
    payments.forEach((p) => {
      if (p.type === 'Advance') advance += p.amount;
      else if (p.type === 'Final Balance') finalBalance += p.amount;
      else detention += p.amount;
    });
    return [
      { name: 'Advance', amount: advance, color: '#0B65E8' },
      { name: 'Final Balance', amount: finalBalance, color: '#0B8F08' },
      { name: 'Detention', amount: detention, color: '#FF7A00' },
    ];
  }, [payments]);

  const handleExportCsv = () => {
    if (tab === 'trips') {
      downloadCsv(
        'dmp-pod-trip-report.csv',
        ['Date', 'Ref', 'Vehicle', 'Owner', 'From', 'To', 'Freight', 'Advance', 'Balance', 'Trip Status', 'POD Status'],
        trips.map((t) => [
          formatDateShort(t.createdAt),
          t.lrNumber,
          t.vehicleNumber,
          ownerMap.get(t.ownerUid)?.companyName || ownerMap.get(t.ownerUid)?.name || '',
          t.routeFrom,
          t.routeTo,
          t.freightAmount,
          t.advancePaid,
          t.balanceAmount,
          t.status,
          getEffectivePodStatus(t),
        ])
      );
    } else if (tab === 'pod') {
      downloadCsv(
        'dmp-pod-status-report.csv',
        ['Ref', 'Vehicle', 'Owner', 'Unloaded', 'Pending Days', 'POD Status', 'Physically Confirmed'],
        trips.map((t) => [
          t.lrNumber,
          t.vehicleNumber,
          ownerMap.get(t.ownerUid)?.companyName || ownerMap.get(t.ownerUid)?.name || '',
          t.unloadedAt ? formatDateShort(t.unloadedAt) : 'No',
          getTripPendingDays(t),
          getEffectivePodStatus(t),
          t.adminConfirmedPhysicalPod ? 'Yes' : 'No',
        ])
      );
    } else if (tab === 'payments') {
      downloadCsv(
        'dmp-pod-payment-report.csv',
        ['Date', 'Owner', 'Trip Ref', 'Type', 'Mode', 'UTR', 'Amount', 'Status'],
        payments.map((p) => [
          formatDateShort(p.createdAt),
          ownerMap.get(p.ownerUid)?.companyName || ownerMap.get(p.ownerUid)?.name || '',
          p.lrNumber,
          p.type,
          p.mode || '',
          p.utrNumber,
          p.amount,
          p.status,
        ])
      );
    } else if (tab === 'owners') {
      downloadCsv(
        'dmp-pod-owner-report.csv',
        ['Owner', 'Owner ID', 'Email', 'Status', 'Total Trips', 'POD Received', 'POD Pending', '10+ Days', 'Freight', 'Balance'],
        ownerStats.map((o) => [
          o.displayName,
          o.ownerCode,
          o.email,
          o.status,
          o.totalTrips,
          o.podReceived,
          o.podPending,
          o.overdue10,
          o.totalFreight,
          o.balanceAmount,
        ])
      );
    } else {
      downloadCsv(
        'dmp-pod-ledger-report.csv',
        ['Date', 'Owner', 'Reference', 'Particulars', 'Debit', 'Credit'],
        ledger.map((e) => [
          formatDateShort(e.createdAt),
          ownerMap.get(e.ownerUid)?.companyName || ownerMap.get(e.ownerUid)?.name || '',
          e.reference,
          e.particulars || '',
          e.debit,
          e.credit,
        ])
      );
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Reports"
        subtitle="Live operational, POD aging, payment UTR, owner, and ledger reports with CSV export."
        icon={BarChart3}
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#002057] hover:bg-[#0B3278] px-4 py-2.5 min-h-[42px] text-[13px] font-extrabold text-white"
          >
            <Download className="w-4 h-4 shrink-0" />
            Export CSV
          </button>
        }
      />

      {/* Tabs */}
      <section className="card-surface rounded-[18px] p-3.5 flex flex-wrap gap-2">
        {(
          [
            { key: 'trips', label: 'Trip Reports' },
            { key: 'pod', label: 'POD Reports' },
            { key: 'payments', label: 'Payment Reports' },
            { key: 'owners', label: 'Transport Owner Reports' },
            { key: 'ledger', label: 'Ledger Reports' },
          ] as Array<{ key: ReportTab; label: string }>
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-[12px] sm:text-[12.5px] font-bold transition-colors whitespace-nowrap ${
              tab === item.key
                ? 'bg-[#FF7A00] text-white shadow-sm'
                : 'bg-[#EEF3FA] text-[#334663] hover:bg-[#DCE7F7]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </section>

      {/* Live Charts */}
      {(tab === 'owners' || tab === 'pod') && ownerBarData.length > 0 && (
        <section className="card-surface rounded-[18px] p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold text-[#002057] mb-3">
            Pending PODs by Transport Owner
          </h2>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ownerBarData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid stroke="#E2E8F2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#334663', fontSize: 11, fontWeight: 600 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#334663', fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="pending" name="Pending" fill="#FF7A00" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="overdue" name="10+ Days" fill="#D91E18" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {tab === 'payments' && payments.length > 0 && (
        <section className="card-surface rounded-[18px] p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold text-[#002057] mb-3">
            Payment Breakdown by Type (₹)
          </h2>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#E2E8F2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#334663', fontSize: 12, fontWeight: 700 }} />
                <YAxis tick={{ fill: '#334663', fontSize: 11 }} />
                <Tooltip formatter={(val) => formatINR(Number(val ?? 0))} />
                <Bar dataKey="amount" radius={[8, 8, 0, 0]} isAnimationActive={false}>
                  {paymentChartData.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Report Data Table */}
      <section className="card-surface rounded-[18px] overflow-hidden">
        {tab === 'trips' && (
          <>
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {trips.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#526581]">No trips recorded yet.</p>
              ) : (
                trips.map((t) => (
                  <div key={t.id} className="p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[14px] font-extrabold text-[#002057] truncate">{t.vehicleNumber}</p>
                        <p className="text-[11px] font-mono text-[#64748B] truncate">{formatDateShort(t.createdAt)} · {t.lrNumber}</p>
                      </div>
                      <p className="font-mono text-[13px] font-extrabold text-[#002057] tabular-nums shrink-0">{formatINR(t.balanceAmount)}</p>
                    </div>
                    <p className="text-[12.5px] font-semibold text-[#0B1F3A] break-words">
                      {ownerMap.get(t.ownerUid)?.companyName || ownerMap.get(t.ownerUid)?.name || '—'}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#526581]">
                      <span className="break-words">{t.routeFrom} → {t.routeTo}</span>
                      <span className="font-mono font-bold text-[#0B1F3A] tabular-nums">Freight {formatINR(t.freightAmount)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Date / Ref</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Vehicle</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Route</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Freight</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.length === 0 ? (
                    <tr><td colSpan={6} className="py-10 text-center text-xs text-[#526581]">No trips recorded yet.</td></tr>
                  ) : (
                    trips.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F5F8FD]">
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-xs">{formatDateShort(t.createdAt)} · <span className="font-mono">{t.lrNumber}</span></td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] font-mono font-bold text-[#002057]">{t.vehicleNumber}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7]">{ownerMap.get(t.ownerUid)?.companyName || ownerMap.get(t.ownerUid)?.name || '—'}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7]">{t.routeFrom} → {t.routeTo}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">{formatINR(t.freightAmount)}</td>
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#002057] tabular-nums">{formatINR(t.balanceAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'pod' && (
          <>
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {trips.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#526581]">No POD records yet.</p>
              ) : (
                trips.map((t) => {
                  const status = getEffectivePodStatus(t);
                  const days = getTripPendingDays(t);
                  return (
                    <div key={t.id} className="p-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-[14px] font-extrabold text-[#002057] truncate">{t.vehicleNumber}</p>
                          <p className="text-[11px] font-mono text-[#64748B] truncate">{t.lrNumber}</p>
                        </div>
                        <span className="text-[11.5px] font-extrabold text-[#002057] bg-[#EEF4FC] px-2.5 py-0.5 rounded-full shrink-0">{status}</span>
                      </div>
                      <p className="text-[12.5px] font-semibold text-[#0B1F3A] break-words">
                        {ownerMap.get(t.ownerUid)?.companyName || ownerMap.get(t.ownerUid)?.name || '—'}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#526581]">
                        <span>Unloaded: {t.unloadedAt ? formatDateShort(t.unloadedAt) : 'Not unloaded'}</span>
                        <span className={`font-bold tabular-nums ${days >= 10 ? 'text-[#D91E18]' : days > 0 ? 'text-[#E66A00]' : ''}`}>{days} days</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Vehicle / Ref</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Unloaded</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Pending Days</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">POD Status</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.length === 0 ? (
                    <tr><td colSpan={5} className="py-10 text-center text-xs text-[#526581]">No POD records yet.</td></tr>
                  ) : (
                    trips.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F5F8FD]">
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] font-mono font-bold text-[#002057]">{t.vehicleNumber} ({t.lrNumber})</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7]">{ownerMap.get(t.ownerUid)?.companyName || ownerMap.get(t.ownerUid)?.name || '—'}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-xs">{t.unloadedAt ? formatDateShort(t.unloadedAt) : 'Not unloaded'}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-center font-bold tabular-nums">{getTripPendingDays(t)}</td>
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] font-bold">{getEffectivePodStatus(t)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'payments' && (
          <>
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {payments.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#526581]">No payments recorded yet.</p>
              ) : (
                payments.map((p) => (
                  <div key={p.id} className="p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-extrabold text-[#002057] break-words">
                          {ownerMap.get(p.ownerUid)?.companyName || ownerMap.get(p.ownerUid)?.name || '—'}
                        </p>
                        <p className="text-[11.5px] text-[#526581]">
                          <strong className="text-[#0B1F3A]">{p.type}</strong> · {formatDateShort(p.createdAt)}
                        </p>
                      </div>
                      <p className="font-mono text-[14px] font-extrabold text-[#0B8F08] tabular-nums shrink-0">
                        {formatINR(p.amount)}
                      </p>
                    </div>
                    <p className="text-[11.5px] font-mono text-[#334663] break-all">UTR: {p.utrNumber}</p>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Date</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Type</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">UTR</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.length === 0 ? (
                    <tr><td colSpan={5} className="py-10 text-center text-xs text-[#526581]">No payments recorded yet.</td></tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F5F8FD]">
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-xs">{formatDateShort(p.createdAt)}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7]">{ownerMap.get(p.ownerUid)?.companyName || ownerMap.get(p.ownerUid)?.name || '—'}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] font-bold">{p.type}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] font-mono text-xs">{p.utrNumber}</td>
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#0B8F08] tabular-nums">{formatINR(p.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'owners' && (
          <>
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {ownerStats.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#526581]">No owners found.</p>
              ) : (
                ownerStats.map((o) => (
                  <div key={o.ownerUid} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[14px] font-extrabold text-[#002057] break-words min-w-0">{o.displayName}</p>
                      <p className="font-mono text-[13px] font-extrabold text-[#002057] tabular-nums shrink-0">{formatINR(o.balanceAmount)}</p>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-[#F4F7FB] px-2 py-2 text-center text-[11px]">
                      <div>
                        <p className="font-bold text-[#64748B]">Trips</p>
                        <p className="font-extrabold text-[#002057] tabular-nums">{o.totalTrips}</p>
                      </div>
                      <div>
                        <p className="font-bold text-[#64748B]">Recd</p>
                        <p className="font-extrabold text-[#0B8F08] tabular-nums">{o.podReceived}</p>
                      </div>
                      <div>
                        <p className="font-bold text-[#64748B]">Pend</p>
                        <p className="font-extrabold text-[#E66A00] tabular-nums">{o.podPending}</p>
                      </div>
                      <div>
                        <p className="font-bold text-[#64748B]">10+d</p>
                        <p className="font-extrabold text-[#D91E18] tabular-nums">{o.overdue10}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Owner</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Trips</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Received</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">Pending</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-center">10+ Days</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {ownerStats.length === 0 ? (
                    <tr><td colSpan={6} className="py-10 text-center text-xs text-[#526581]">No owners found.</td></tr>
                  ) : (
                    ownerStats.map((o) => (
                      <tr key={o.ownerUid} className="hover:bg-[#F5F8FD]">
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] font-bold text-[#002057]">{o.displayName}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-center tabular-nums">{o.totalTrips}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-center text-[#0B8F08] font-bold tabular-nums">{o.podReceived}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-center text-[#E66A00] font-bold tabular-nums">{o.podPending}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-center text-[#D91E18] font-bold tabular-nums">{o.overdue10}</td>
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-right font-mono font-bold tabular-nums">{formatINR(o.balanceAmount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'ledger' && (
          <>
            <div className="md:hidden divide-y divide-[#EBF0F7]">
              {ledger.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#526581]">No ledger entries yet.</p>
              ) : (
                ledger.map((e) => (
                  <div key={e.id} className="p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-extrabold text-[#002057] break-words">
                          {ownerMap.get(e.ownerUid)?.companyName || ownerMap.get(e.ownerUid)?.name || '—'}
                        </p>
                        <p className="text-[11px] font-mono text-[#64748B] break-all">
                          {formatDateShort(e.createdAt)} · {e.reference}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono text-[12.5px] tabular-nums">
                        {e.debit > 0 && <p className="font-bold text-[#002057]">Dr {formatINR(e.debit)}</p>}
                        {e.credit > 0 && <p className="font-bold text-[#0B8F08]">Cr {formatINR(e.credit)}</p>}
                      </div>
                    </div>
                    <p className="text-[12px] text-[#526581] break-words">{e.particulars || '—'}</p>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[740px] border-separate border-spacing-0 text-left text-[13px]">
                <thead>
                  <tr className="bg-[#EEF4FC] text-[12px] font-extrabold text-[#002057]">
                    <th className="py-3 px-4 border-b border-[#D5DFEE]">Date</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Owner</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Ref</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE]">Particulars</th>
                    <th className="py-3 px-3 border-b border-[#D5DFEE] text-right">Debit</th>
                    <th className="py-3 px-4 border-b border-[#D5DFEE] text-right">Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.length === 0 ? (
                    <tr><td colSpan={6} className="py-10 text-center text-xs text-[#526581]">No ledger entries yet.</td></tr>
                  ) : (
                    ledger.map((e) => (
                      <tr key={e.id} className="hover:bg-[#F5F8FD]">
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-xs">{formatDateShort(e.createdAt)}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7]">{ownerMap.get(e.ownerUid)?.companyName || ownerMap.get(e.ownerUid)?.name || '—'}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] font-mono text-xs">{e.reference}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-xs">{e.particulars || '—'}</td>
                        <td className="py-2.5 px-3 border-b border-[#EBF0F7] text-right font-mono tabular-nums">{e.debit > 0 ? formatINR(e.debit) : '—'}</td>
                        <td className="py-2.5 px-4 border-b border-[#EBF0F7] text-right font-mono font-bold text-[#0B8F08] tabular-nums">{e.credit > 0 ? formatINR(e.credit) : '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
