import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  ExternalLink,
  Check,
  AlertCircle,
  Plus,
  Briefcase,
  ArrowUpDown,
  Loader2,
  Globe,
  Bot,
  Copy,
  ShieldAlert,
} from 'lucide-react';
import { decisionTone, formatSalary, type BannerTone } from '../lib/ui.ts';

type SortMode = 'score' | 'newest' | 'priority';

interface JobsAndEvaluatorProps {
  jobs: any[];
  portals?: any[];
  profile?: any;
  focusJobId?: string | null;
  onFocusJobConsumed?: () => void;
  onDiscoverJobs?: (query?: string) => Promise<void>;
  onApplyBot?: (jobId: string, markApplied?: boolean) => Promise<any>;
  onEvaluateJob: (jobId: string) => Promise<void>;
  onSaveJobToPipeline: (jobId: string) => Promise<void>;
  onCreateDraftForJob: (jobId: string, companyId: string) => Promise<void>;
  onNotify: (tone: BannerTone, text: string) => void;
}

export const JobsAndEvaluatorView: React.FC<JobsAndEvaluatorProps> = ({
  jobs,
  portals = [],
  profile,
  focusJobId = null,
  onFocusJobConsumed,
  onDiscoverJobs,
  onApplyBot,
  onEvaluateJob,
  onSaveJobToPipeline,
  onCreateDraftForJob,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'matches' | 'portals'>('matches');
  const [decisionFilter, setDecisionFilter] = useState<string>('ALL');
  const [workModeFilter, setWorkModeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('score');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(jobs[0]?.id || null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'save' | 'eval' | 'draft' | 'bot' | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [botPacket, setBotPacket] = useState<any>(null);

  const privatePortals = useMemo(
    () =>
      portals.filter(
        (p) => p.group === 'PRIVATE_TECH' || p.group === 'PRIVATE_GENERAL'
      ),
    [portals]
  );

  useEffect(() => {
    if (focusJobId) {
      setSubTab('matches');
      setSelectedJobId(focusJobId);
      onFocusJobConsumed?.();
    }
  }, [focusJobId, onFocusJobConsumed]);

  const filteredJobs = jobs
    .filter((job) => {
      const decision = job.evaluation?.decision || 'REVIEW';
      if (decisionFilter !== 'ALL' && decision !== decisionFilter) return false;
      if (workModeFilter !== 'ALL' && job.work_mode !== workModeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = job.title.toLowerCase().includes(q);
        const matchCompany = (job.company_name || '').toLowerCase().includes(q);
        const matchDesc = (job.description || '').toLowerCase().includes(q);
        if (!matchTitle && !matchCompany && !matchDesc) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortMode === 'score') {
        return (b.evaluation?.score ?? 0) - (a.evaluation?.score ?? 0);
      }
      if (sortMode === 'newest') {
        return (
          new Date(b.posted_at || b.first_seen_at || 0).getTime() -
          new Date(a.posted_at || a.first_seen_at || 0).getTime()
        );
      }
      return (b.company_priority || 0) - (a.company_priority || 0);
    });

  const selectedJob =
    filteredJobs.find((j) => j.id === selectedJobId) ||
    jobs.find((j) => j.id === selectedJobId) ||
    filteredJobs[0] ||
    null;

  const runAction = async (
    jobId: string,
    action: 'save' | 'eval' | 'draft',
    fn: () => Promise<void>,
    successMsg?: string
  ) => {
    setBusyJobId(jobId);
    setBusyAction(action);
    try {
      await fn();
      if (successMsg) onNotify('success', successMsg);
    } catch (err: any) {
      onNotify('error', err.message || 'Action failed.');
    } finally {
      setBusyJobId(null);
      setBusyAction(null);
    }
  };

  const handleDiscover = async () => {
    if (!onDiscoverJobs) return;
    setDiscovering(true);
    try {
      await onDiscoverJobs(searchQuery);
    } catch (err: any) {
      onNotify('error', err.message || 'Private job discovery failed.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleCopyQualifiedLinks = async () => {
    const qualified = filteredJobs
      .filter((j) => j.evaluation?.decision === 'QUALIFIED' && (j.apply_url || j.company_career_page))
      .map(
        (j) =>
          `${j.company_name} — ${j.title} (${j.evaluation.score}): ${
            j.apply_url || j.company_career_page
          }`
      );
    if (qualified.length === 0) {
      onNotify('error', 'No qualified job links in current view to copy.');
      return;
    }
    try {
      await navigator.clipboard.writeText(qualified.join('\n'));
      onNotify('success', `Copied ${qualified.length} qualified apply link(s) to clipboard.`);
    } catch {
      onNotify('error', 'Could not access clipboard.');
    }
  };

  const handleBotApply = async (jobId: string, markApplied = false) => {
    if (!onApplyBot) return;
    setBusyJobId(jobId);
    setBusyAction('bot');
    try {
      const res = await onApplyBot(jobId, markApplied);
      setBotPacket(res);
    } catch (err: any) {
      onNotify('error', err.message || 'Apply Bot failed.');
    } finally {
      setBusyJobId(null);
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-view Switcher & Primary Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-amber-200/80">
        <div className="inline-flex p-1 rounded-xl bg-amber-100/70 border border-amber-200/80 self-start">
          {[
            ['matches', `Evaluated Openings (${jobs.length})`],
            ['portals', `Private Portals (${privatePortals.length})`],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === id
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {subTab === 'matches' && (
            <button
              type="button"
              onClick={handleCopyQualifiedLinks}
              className="px-3 py-2 bg-white hover:bg-amber-50 border border-stone-200 rounded-xl text-xs font-medium text-stone-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 text-amber-700" />
              <span>Copy Qualified Links</span>
            </button>
          )}
          {onDiscoverJobs && (
            <button
              type="button"
              disabled={discovering}
              onClick={handleDiscover}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
            >
              {discovering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Globe className="w-3.5 h-3.5" />
              )}
              <span>{discovering ? 'Discovering...' : 'Scrape Cutshort & Boards'}</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'portals' ? (
        <div className="space-y-5">
          <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Strategy:</strong> Never pay fees on any listing. Pair high-volume boards
              (Naukri, Indeed) with curated tech platforms (Cutshort, Wellfound, Instahyre) and
              direct recruiter outreach.
            </span>
          </div>

          {[
            {
              title: 'Tech, Startups & Freshers',
              items: privatePortals.filter((p) => p.group === 'PRIVATE_TECH'),
            },
            {
              title: 'General & Corporate Portals',
              items: privatePortals.filter((p) => p.group === 'PRIVATE_GENERAL'),
            },
          ].map((sec) => (
            <div key={sec.title} className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                {sec.title}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {sec.items.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-2xl bg-white border border-amber-200/80 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-stone-900">{p.name}</span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            p.fetch_mode === 'LIVE_FEED'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-stone-100 border-stone-200 text-stone-600'
                          }`}
                        >
                          {p.fetch_mode === 'LIVE_FEED' ? 'Live Scraped' : 'Direct Search'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-amber-700">{p.domain}</div>
                      <p className="text-xs text-stone-600 leading-relaxed">{p.highlights}</p>
                    </div>
                    <div className="pt-2 border-t border-amber-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-stone-500 truncate">{p.safety_note}</span>
                      <a
                        href={p.search_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Compact Filter Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 bg-white border border-stone-200 rounded-xl">
                {(['ALL', 'QUALIFIED', 'REVIEW', 'REJECTED'] as const).map((dec) => (
                  <button
                    key={dec}
                    type="button"
                    onClick={() => setDecisionFilter(dec)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      decisionFilter === dec
                        ? 'bg-amber-600 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {dec === 'ALL' ? 'All' : dec.charAt(0) + dec.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>

              <div className="inline-flex p-1 bg-white border border-stone-200 rounded-xl">
                {(['ALL', 'REMOTE', 'HYBRID', 'ONSITE'] as const).map((wm) => (
                  <button
                    key={wm}
                    type="button"
                    onClick={() => setWorkModeFilter(wm)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      workModeFilter === wm
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {wm === 'ALL' ? 'Any Mode' : wm.charAt(0) + wm.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-white border border-stone-200 rounded-xl">
                <ArrowUpDown className="w-3 h-3 text-stone-400 ml-1.5" />
                {(
                  [
                    ['score', 'Score'],
                    ['newest', 'Newest'],
                    ['priority', 'Priority'],
                  ] as Array<[SortMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSortMode(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                      sortMode === mode
                        ? 'bg-amber-100 text-amber-950'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search discovered jobs"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Role, skill, or company..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Split Workspace: Job Table + Evaluation Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-3 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
                  Private Job Openings ({filteredJobs.length})
                </h2>
                <span className="text-[11px] text-stone-500 font-mono">
                  Cutshort · Remotive · Arbeitnow · RemoteOK · ATS
                </span>
              </div>

              {filteredJobs.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <Briefcase className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-medium text-stone-800">
                    {jobs.length === 0
                      ? 'No private jobs discovered yet.'
                      : 'No job openings match the active filters.'}
                  </p>
                  {jobs.length === 0 ? (
                    <button
                      type="button"
                      onClick={handleDiscover}
                      className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl"
                    >
                      Scrape Cutshort & Boards
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDecisionFilter('ALL');
                        setWorkModeFilter('ALL');
                        setSearchQuery('');
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-stone-900 text-white rounded-xl"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-amber-100 max-h-[680px] overflow-y-auto">
                  {filteredJobs.map((job) => {
                    const ev = job.evaluation;
                    const score = ev?.score ?? 0;
                    const decision = ev?.decision || 'REVIEW';
                    const isSelected = selectedJob?.id === job.id;
                    const primaryLink = job.apply_url || job.company_career_page;

                    return (
                      <div
                        key={job.id}
                        onClick={() => setSelectedJobId(job.id)}
                        className={`p-4 transition-colors cursor-pointer ${
                          isSelected ? 'bg-amber-50/90' : 'hover:bg-amber-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-1 min-w-0">
                            <h3 className="text-sm font-semibold text-stone-900">{job.title}</h3>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-600">
                              <span className="font-medium text-stone-900">{job.company_name}</span>
                              <span aria-hidden="true">·</span>
                              <span>{job.work_mode}</span>
                              <span aria-hidden="true">·</span>
                              <span>{job.location || 'Global'}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-amber-800">
                                {formatSalary(job)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 pt-0.5 text-[11px] text-stone-500 font-mono">
                              <span>Seen {job.first_seen_at.slice(0, 10)}</span>
                              {primaryLink && (
                                <a
                                  href={primaryLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-amber-700 hover:text-amber-900 hover:underline inline-flex items-center gap-1 font-sans font-semibold"
                                >
                                  <span>{job.apply_url ? 'Apply' : 'Careers'}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0 space-y-1">
                            <div
                              className={`font-mono tabular-nums text-base font-bold ${decisionTone(
                                decision
                              )}`}
                            >
                              {score}
                              <span className="text-xs font-normal text-stone-400">/100</span>
                            </div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${decisionTone(
                                decision
                              )}`}
                            >
                              {decision}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right 5 Columns: Evaluation Breakdown & Actions */}
            <div className="lg:col-span-5 bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
              {selectedJob ? (
                <>
                  <div className="border-b border-amber-100 pb-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-stone-500">
                          {selectedJob.company_name} · Priority {selectedJob.company_priority}
                        </p>
                        <h2 className="text-base font-bold text-stone-900 mt-0.5">
                          {selectedJob.title}
                        </h2>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <span className="text-xl font-bold text-stone-900">
                          {selectedJob.evaluation?.score ?? 0}/100
                        </span>
                        <p
                          className={`text-xs font-semibold ${decisionTone(
                            selectedJob.evaluation?.decision
                          )}`}
                        >
                          {selectedJob.evaluation?.decision || 'UNSCORED'}
                        </p>
                      </div>
                    </div>

                    {(selectedJob.apply_url || selectedJob.company_career_page) && (
                      <a
                        href={selectedJob.apply_url || selectedJob.company_career_page}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold inline-flex items-center justify-between"
                      >
                        <span>
                          {selectedJob.apply_url
                            ? 'Open Direct Application Page'
                            : 'Open Company Careers Page'}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}

                    <p className="text-xs text-stone-600 leading-relaxed max-h-28 overflow-y-auto">
                      {selectedJob.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {selectedJob.application_status ? (
                        <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200">
                          <Check className="w-3.5 h-3.5" />
                          {selectedJob.application_status}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyJobId === selectedJob.id}
                          onClick={() =>
                            runAction(
                              selectedJob.id,
                              'save',
                              () => onSaveJobToPipeline(selectedJob.id),
                              'Saved to Application Pipeline.'
                            )
                          }
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                        >
                          {busyJobId === selectedJob.id && busyAction === 'save' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Save</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyJobId === selectedJob.id}
                        onClick={() =>
                          runAction(
                            selectedJob.id,
                            'eval',
                            () => onEvaluateJob(selectedJob.id),
                            'Re-evaluated against current profile.'
                          )
                        }
                        className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-200 disabled:opacity-50 text-stone-800 text-xs font-medium rounded-xl inline-flex items-center gap-1.5"
                      >
                        {busyJobId === selectedJob.id && busyAction === 'eval' && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Re-Evaluate</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyJobId === selectedJob.id}
                        onClick={() =>
                          runAction(selectedJob.id, 'draft', () =>
                            onCreateDraftForJob(selectedJob.id, selectedJob.company_id)
                          )
                        }
                        className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-200 disabled:opacity-50 text-stone-800 text-xs font-medium rounded-xl inline-flex items-center gap-1.5"
                      >
                        {busyJobId === selectedJob.id && busyAction === 'draft' && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Draft Outreach</span>
                      </button>

                      {onApplyBot && (
                        <button
                          type="button"
                          disabled={busyJobId === selectedJob.id}
                          onClick={() => handleBotApply(selectedJob.id, false)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                        >
                          {busyJobId === selectedJob.id && busyAction === 'bot' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Bot className="w-3.5 h-3.5" />
                          )}
                          <span>Apply Bot</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {botPacket && botPacket.application?.job_id === selectedJob.id && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-emerald-800">
                          Packet Ready ({botPacket.bot_status})
                        </span>
                        {botPacket.apply_url && (
                          <a
                            href={botPacket.apply_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-amber-800 hover:underline inline-flex items-center gap-1 font-medium"
                          >
                            <span>Open Form</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <p className="text-emerald-900">
                        Draft {botPacket.outreach_draft ? 'created (Pending Approval)' : 'skipped'} ·
                        Follow-up {String(botPacket.follow_up_at || '').slice(0, 10)}
                      </p>
                    </div>
                  )}

                  {selectedJob.evaluation && (
                    <div className="space-y-3.5">
                      <div>
                        <h3 className="text-xs font-semibold text-stone-700 mb-2">
                          Hard Filters (Profile v{selectedJob.evaluation.profile_version})
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
                          {Object.entries(selectedJob.evaluation.hard_filter_results || {}).map(
                            ([key, passed]) => (
                              <div
                                key={key}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50/40 border border-amber-100 flex items-center justify-between"
                              >
                                <span className="text-stone-600 capitalize">
                                  {key.replace('_eligible', '').replace('_', ' ')}
                                </span>
                                <span
                                  className={`font-mono font-semibold ${
                                    passed ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {passed ? 'PASS' : 'FAIL'}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs font-mono tabular-nums">
                        {[
                          ['Technical Skills', selectedJob.evaluation.score_breakdown.technical_skills, 30],
                          ['Role Relevance', selectedJob.evaluation.score_breakdown.role_relevance, 25],
                          ['Experience', selectedJob.evaluation.score_breakdown.experience, 15],
                          ['Responsibilities', selectedJob.evaluation.score_breakdown.responsibilities, 15],
                          ['Location / Mode', selectedJob.evaluation.score_breakdown.location, 10],
                          ['Salary', selectedJob.evaluation.score_breakdown.salary, 5],
                        ].map(([label, val, max]) => (
                          <div key={String(label)} className="space-y-1">
                            <div className="flex justify-between text-stone-700">
                              <span className="font-sans">{label}</span>
                              <span>
                                {val} / {max}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-amber-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-amber-600 rounded-full"
                                style={{
                                  width: `${Math.min(100, (Number(val) / Number(max)) * 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-amber-100 space-y-2 text-xs">
                        <div>
                          <span className="text-stone-500">Matched: </span>
                          <span className="text-emerald-700 font-medium">
                            {selectedJob.evaluation.matched_skills?.join(' · ') || 'None'}
                          </span>
                        </div>
                        {selectedJob.evaluation.missing_skills?.length > 0 && (
                          <div>
                            <span className="text-stone-500">Missing: </span>
                            <span className="text-amber-800 font-medium">
                              {selectedJob.evaluation.missing_skills.join(' · ')}
                            </span>
                          </div>
                        )}
                        <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-100 text-stone-700 leading-relaxed">
                          {selectedJob.evaluation.reasoning}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-stone-500 flex items-center gap-2 py-8 justify-center">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>Select a job opening to inspect its evaluation breakdown.</span>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
