import {
  Check,
  Clock,
  HeartHandshake,
  Play,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { formatLocalizedDate, TranslationPack } from '../i18n';
import { apiRequest } from '../lib/api';
import type { AdminOverview, CharityStatus, DonationStatus, SupportedLanguage } from '../types';
import { AnimatedCounter, StaggerItem, WorkspaceSkeleton } from './ui/MotionPrimitives';

interface AdminViewProps {
  t: TranslationPack;
  language: SupportedLanguage;
}

export function AdminView({ t, language }: AdminViewProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [cronRunning, setCronRunning] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    try {
      const data = await apiRequest<AdminOverview>('/api/admin/overview');
      setOverview(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  async function handleCharityDecision(id: string, status: CharityStatus) {
    await apiRequest(`/api/admin/charities/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setBanner(`Charity status updated to ${status}.`);
    await loadOverview();
  }

  async function handleDonationModeration(id: string, status: DonationStatus) {
    await apiRequest(`/api/donations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setBanner(`Donation status updated to ${status}.`);
    await loadOverview();
  }

  async function handleTriggerCron() {
    setCronRunning(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ lastCronRun: AdminOverview['lastCronRun'] }>(
        '/api/admin/cron/expiry-check',
        { method: 'POST' }
      );
      setBanner(
        `Expiry scan complete: ${res.lastCronRun?.remindersTriggered ?? 0} reminders queued (${res.lastCronRun?.expiringTodayCount ?? 0} due today).`
      );
      await loadOverview();
    } finally {
      setCronRunning(false);
    }
  }

  if (loading && !overview) {
    return <WorkspaceSkeleton />;
  }

  if (!overview) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.adminTitle}</h2>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Verify partner charities, moderate surplus donations, trigger expiry cron scans, and review audit logs
          </p>
        </div>

        <button
          type="button"
          disabled={cronRunning}
          onClick={() => void handleTriggerCron()}
          className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 self-start whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{cronRunning ? 'Scanning Pantries...' : 'Run Expiry Cron Check'}</span>
        </button>
      </div>

      {banner && (
        <div className="bg-[#E9F0EA] dark:bg-[#1E3B2C] border border-[#C6D8C9] dark:border-[#345C46] text-[#1B4332] dark:text-[#CBE3D2] text-xs px-4 py-3 rounded-xl">
          {banner}
        </div>
      )}

      {/* Platform Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem index={0}>
          <div className="glass-panel rounded-2xl p-5 space-y-2 h-full">
            <div className="flex items-center justify-between text-xs text-[#526056] dark:text-[#9BB0A3]">
              <span>Registered Households</span>
              <Users className="w-4 h-4 text-[#52796F] dark:text-[#84A98C]" />
            </div>
            <p className="text-2xl font-bold font-mono text-[#143325] dark:text-[#EDF3EE] tabular-nums">
              <AnimatedCounter value={overview.stats.totalUsers} />
            </p>
            <p className="text-xs text-[#6B7A70] dark:text-[#89A092] font-mono tabular-nums">
              {overview.stats.totalActiveItems} active pantry items
            </p>
          </div>
        </StaggerItem>

        <StaggerItem index={1}>
          <div className="glass-panel-sage rounded-2xl p-5 space-y-2 h-full">
            <div className="flex items-center justify-between text-xs text-[#1B4332] dark:text-[#CBE3D2]">
              <span>Platform Food Rescued</span>
              <ShieldCheck className="w-4 h-4 text-[#1B4332] dark:text-[#84A98C]" />
            </div>
            <p className="text-2xl font-bold font-mono text-[#1B4332] dark:text-[#9FD3B2] tabular-nums">
              <AnimatedCounter value={overview.stats.totalSavedKg} decimals={1} suffix=" kg" />
            </p>
            <p className="text-xs text-[#52796F] dark:text-[#A9C4B0] font-mono tabular-nums">
              vs. {overview.stats.totalWastedKg} kg wasted
            </p>
          </div>
        </StaggerItem>

        <StaggerItem index={2}>
          <div className="glass-panel rounded-2xl p-5 space-y-2 h-full">
            <div className="flex items-center justify-between text-xs text-[#526056] dark:text-[#9BB0A3]">
              <span>Charity Applications</span>
              <HeartHandshake className="w-4 h-4 text-[#B45309] dark:text-[#FCD34D]" />
            </div>
            <p className="text-2xl font-bold font-mono text-[#143325] dark:text-[#EDF3EE] tabular-nums">
              <AnimatedCounter value={overview.stats.pendingCharities} />
            </p>
            <p className="text-xs text-[#6B7A70] dark:text-[#89A092] font-mono tabular-nums">
              Pending · {overview.stats.approvedCharities} approved
            </p>
          </div>
        </StaggerItem>

        <StaggerItem index={3}>
          <div className="glass-panel-forest text-[#FBF9F4] rounded-2xl p-5 space-y-2 h-full">
            <div className="flex items-center justify-between text-xs text-[#D2E0D5]">
              <span>Last Expiry Cron Scan</span>
              <Clock className="w-4 h-4 text-[#84A98C]" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums">
              {overview.lastCronRun?.remindersTriggered ?? 0} alerts
            </p>
            <p className="text-xs text-[#A9C4B0] font-mono tabular-nums truncate">
              {overview.lastCronRun
                ? new Date(overview.lastCronRun.ranAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Not yet run'}
            </p>
          </div>
        </StaggerItem>
      </div>

      {/* Charity Applications & Verification Queue */}
      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="border-b border-white/60 dark:border-[#244031] pb-3 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">Charity Partner Verification</h3>
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
              Approve or reject community food bank applications
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFEAE0] dark:border-[#244031] text-[11px] font-semibold text-[#5E6D63] dark:text-[#9BB0A3]">
                <th className="py-2.5 px-3">Organization</th>
                <th className="py-2.5 px-3">Neighborhood & Contact</th>
                <th className="py-2.5 px-3">Accepted Categories</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAE0] dark:divide-[#213B2D] text-xs">
              {overview.charities.map((c) => (
                <tr key={c.id} className="hover:bg-[#FBF9F4] dark:hover:bg-[#193024]/70">
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#1A241E] dark:text-[#EDF3EE]">{c.name}</p>
                    <p className="text-[#6B7A70] dark:text-[#9BB0A3]">{c.operatingHours}</p>
                  </td>
                  <td className="py-3 px-3 text-[#4A5A4F] dark:text-[#B6C7BC]">
                    <p>{c.neighborhood}</p>
                    <p className="font-mono text-[11px] text-[#6B7A70] dark:text-[#89A092]">{c.contactEmail}</p>
                  </td>
                  <td className="py-3 px-3 text-[#4A5A4F] dark:text-[#B6C7BC]">
                    {c.acceptedCategories.slice(0, 4).join(' · ')}
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold capitalize">
                    <span
                      className={
                        c.status === 'approved'
                          ? 'text-[#2D6A4F] dark:text-[#84A98C]'
                          : c.status === 'pending'
                            ? 'text-[#B45309] dark:text-[#FCD34D]'
                            : 'text-[#991B1B] dark:text-[#FCA5A5]'
                      }
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {c.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleCharityDecision(c.id, 'approved')}
                          className="px-2.5 py-1 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Approve</span>
                        </button>
                      )}
                      {c.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => void handleCharityDecision(c.id, 'rejected')}
                          className="px-2.5 py-1 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Split: Donation Moderation + Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 glass-panel rounded-2xl p-6 space-y-4">
          <div className="border-b border-white/60 dark:border-[#244031] pb-3">
            <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">Donation Moderation</h3>
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">Monitor household-to-charity handoffs</p>
          </div>
          <div className="divide-y divide-[#EFEAE0]/70 dark:divide-[#213B2D]">
            {overview.donations.map((don) => (
              <div key={don.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                    {don.itemName} · {don.userName}
                  </p>
                  <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#9BB0A3] tabular-nums">
                    → {don.charityName} · {don.weightKg} kg · <span className="capitalize">{don.status}</span>
                  </p>
                </div>
                <select
                  value={don.status}
                  onChange={(e) => void handleDonationModeration(don.id, e.target.value as DonationStatus)}
                  className="px-2 py-1 text-xs bg-white/75 dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-md"
                >
                  <option value="requested">requested</option>
                  <option value="accepted">accepted</option>
                  <option value="collected">collected</option>
                  <option value="completed">completed</option>
                </select>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 glass-panel rounded-2xl p-6 space-y-4">
          <div className="border-b border-white/60 dark:border-[#244031] pb-3">
            <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">System Audit Trail</h3>
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
              Immutable log of verifications, cron runs, and donations
            </p>
          </div>
          <div className="divide-y divide-[#EFEAE0] dark:divide-[#213B2D] max-h-80 overflow-y-auto">
            {overview.auditLogs.map((log) => (
              <div key={log.id} className="py-3 space-y-0.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#1B4332] dark:text-[#9FD3B2]">{log.action}</span>
                  <span className="font-mono text-[11px] text-[#6B7A70] dark:text-[#89A092] tabular-nums">
                    {formatLocalizedDate(log.createdAt, language)}
                  </span>
                </div>
                <p className="text-xs text-[#4A5A4F] dark:text-[#B6C7BC]">{log.details}</p>
                <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#89A092]">{log.actorEmail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
