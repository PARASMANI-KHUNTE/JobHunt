import React from 'react';
import {
  Sparkles,
  Check,
  Briefcase,
  Landmark,
  ExternalLink,
  ArrowRight,
  Bell,
} from 'lucide-react';
import { relativeTime, decisionTone } from '../lib/ui.ts';

export type NavSection =
  | 'overview'
  | 'private'
  | 'govt'
  | 'companies'
  | 'pipeline'
  | 'profile'
  | 'agents';

export interface OverviewDashboardProps {
  profileComplete: boolean;
  metrics: Record<string, any>;
  pipelineCounts: Record<string, number>;
  funnelSegments: Array<{ key: string; label: string; tone: string }>;
  funnelTotal: number;
  qualifiedJobsList: any[];
  eligiblePortalUpdates: any[];
  alerts: any[];
  onNavigate: (section: NavSection) => void;
  onSetPipelineSubview: (subview: 'pipeline' | 'outreach') => void;
  onFocusJob: (jobId: string) => void;
  onMarkAlertRead: (alertId: string) => Promise<void>;
  onSetBanner: (banner: { tone: 'success' | 'error' | 'info'; text: string }) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  profileComplete,
  metrics,
  pipelineCounts,
  funnelSegments,
  funnelTotal,
  qualifiedJobsList,
  eligiblePortalUpdates,
  alerts,
  onNavigate,
  onSetPipelineSubview,
  onFocusJob,
  onMarkAlertRead,
  onSetBanner,
}) => {
  return (
    <div className="space-y-6">
      {/* Compact Profile Prompt (shown only until profile & skills are configured) */}
      {!profileComplete && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              Complete your Candidate Profile for accurate scoring &amp; eligibility checks
            </h2>
            <p className="text-xs text-stone-600">
              Background discovery runs automatically—upload your resume or add education &amp; skills
              so Private job matching and Govt eligibility checks tailor to you.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1.5"
          >
            <span>Setup Profile &amp; Resume</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('private')}
          className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-sm text-left hover:border-amber-400 transition-colors"
        >
          <span className="text-xs font-medium text-stone-500">Private Qualified Matches</span>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {metrics.qualified_jobs_count ?? 0}
          </div>
          <p className="text-xs text-stone-500 mt-1 font-mono tabular-nums">
            {metrics.unique_jobs_count ?? 0} total · {metrics.review_jobs_count ?? 0} in review
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('govt')}
          className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-sm text-left hover:border-amber-400 transition-colors"
        >
          <span className="text-xs font-medium text-stone-500">Eligible Govt Alerts</span>
          <div className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {eligiblePortalUpdates.length}
          </div>
          <p className="text-xs text-stone-500 mt-1">
            FreeJobAlert · Sarkari · UPSC · CG Vyapam
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            onSetPipelineSubview('pipeline');
            onNavigate('pipeline');
          }}
          className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-sm text-left hover:border-amber-400 transition-colors"
        >
          <span className="text-xs font-medium text-stone-500">Active Applications</span>
          <div className="text-2xl font-bold text-stone-900 font-mono tabular-nums mt-1">
            {metrics.applications_tracked_count ?? 0}
          </div>
          <p className="text-xs text-stone-500 mt-1 font-mono tabular-nums">
            Ready: {pipelineCounts.READY_TO_APPLY || 0} · Applied: {pipelineCounts.APPLIED || 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            onSetPipelineSubview('outreach');
            onNavigate('pipeline');
          }}
          className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-sm text-left hover:border-amber-400 transition-colors"
        >
          <span className="text-xs font-medium text-stone-500">Outreach Queue</span>
          <div className="text-2xl font-bold text-stone-900 font-mono tabular-nums mt-1">
            {metrics.pending_drafts_count ?? 0}
            <span className="text-xs font-normal text-stone-500"> pending</span>
          </div>
          <p className="text-xs text-stone-500 mt-1 font-mono tabular-nums">
            {metrics.sent_drafts_count ?? 0} sent · {metrics.total_companies_count ?? 0} companies
          </p>
        </button>
      </div>

      {/* Application Funnel */}
      {funnelTotal > 0 && (
        <div className="rounded-2xl bg-white border border-amber-200/80 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-stone-900">Application Funnel</h2>
            <button
              type="button"
              onClick={() => {
                onSetPipelineSubview('pipeline');
                onNavigate('pipeline');
              }}
              className="text-xs font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1"
            >
              <span>Open Pipeline</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-amber-100">
            {funnelSegments.map((seg) => (
              <div
                key={seg.key}
                className={seg.tone}
                style={{
                  width: `${((pipelineCounts[seg.key] || 0) / funnelTotal) * 100}%`,
                }}
                title={`${seg.label}: ${pipelineCounts[seg.key]}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-[11px] text-stone-600">
            {funnelSegments.map((seg) => (
              <span key={seg.key} className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-sm ${seg.tone}`} />
                {seg.label}
                <span className="font-mono tabular-nums text-stone-900 font-semibold">
                  {pipelineCounts[seg.key]}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Main Split: Top Private & Govt Matches + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Qualified Private Jobs */}
          <div className="bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">
                Top Qualified Private Matches
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('private')}
                className="text-xs font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1"
              >
                <span>Open Private Jobs</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {qualifiedJobsList.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Briefcase className="w-7 h-7 text-amber-400 mx-auto" />
                <p className="text-sm font-medium text-stone-800">No qualified private matches yet.</p>
                <p className="text-xs text-stone-500">
                  Auto-discovery runs in the background or you can open Private Jobs to scrape now.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-amber-100">
                {qualifiedJobsList.slice(0, 6).map((job) => {
                  const primaryUrl = job.apply_url || job.company_career_page;
                  return (
                    <div
                      key={job.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-amber-50/40"
                    >
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm font-semibold text-stone-900">{job.title}</h3>
                        <div className="text-xs text-stone-600 flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-stone-900">{job.company_name}</span>
                          <span>·</span>
                          <span>{job.work_mode}</span>
                          <span>·</span>
                          <span>{job.location || 'Remote'}</span>
                          {primaryUrl && (
                            <>
                              <span>·</span>
                              <a
                                href={primaryUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-amber-700 hover:underline inline-flex items-center gap-1 font-semibold"
                              >
                                <span>Apply</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono tabular-nums text-sm font-bold text-emerald-700">
                          {job.evaluation?.score}/100
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onFocusJob(job.id);
                            onNavigate('private');
                          }}
                          className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-amber-900 rounded-xl whitespace-nowrap"
                        >
                          Inspect
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Eligible Govt Updates */}
          <div className="bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">
                Eligible Govt &amp; Exam Notifications
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('govt')}
                className="text-xs font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1"
              >
                <span>Open Govt &amp; Exams</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {eligiblePortalUpdates.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <Landmark className="w-6 h-6 text-amber-400 mx-auto" />
                <p className="text-xs text-stone-500">
                  No eligible govt alerts matched yet — open Govt &amp; Exams to inspect all updates.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-amber-100">
                {eligiblePortalUpdates.slice(0, 4).map((u) => (
                  <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-semibold text-amber-800">
                        {u.portal_name}
                        {u.last_date ? ` · Last Date: ${u.last_date}` : ''}
                      </div>
                      <div className="text-sm font-semibold text-stone-900 truncate">
                        {u.title}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${decisionTone(
                          u.eligibility?.status
                        )}`}
                      >
                        Eligible
                      </span>
                      <a
                        href={u.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <span>View</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 Cols: Notifications */}
        <div className="lg:col-span-4 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
            <h2 className="text-sm font-bold text-stone-900">Alerts ({alerts.length})</h2>
            <span className="text-[11px] text-stone-500 font-mono">App / Telegram</span>
          </div>

          {alerts.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <Bell className="w-6 h-6 text-amber-400 mx-auto" />
              <p className="text-xs text-stone-500 leading-relaxed">
                Idempotent alerts fire once per qualified private match or eligible govt notice.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-amber-100 max-h-[520px] overflow-y-auto">
              {alerts.map((al) => (
                <div key={al.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-stone-900 leading-snug">{al.title}</span>
                    <span className="font-mono text-[10px] text-amber-700 shrink-0">
                      {al.delivery_channel}
                    </span>
                  </div>
                  <p className="text-stone-600 leading-relaxed break-words">{al.message}</p>
                  <div className="flex items-center justify-between pt-1 text-[11px] text-stone-400 font-mono tabular-nums">
                    <span>{relativeTime(al.created_at)}</span>
                    {al.read_at ? (
                      <span className="text-emerald-700 flex items-center gap-1 font-sans font-medium">
                        <Check className="w-3 h-3" /> Read
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onMarkAlertRead(al.id).catch((err) =>
                            onSetBanner({ tone: 'error', text: err.message })
                          )
                        }
                        className="text-amber-700 hover:underline font-sans font-semibold"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
