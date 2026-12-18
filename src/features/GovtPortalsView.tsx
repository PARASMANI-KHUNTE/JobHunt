import React, { useState, useMemo } from 'react';
import {
  Landmark,
  RefreshCw,
  ExternalLink,
  Search,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  XCircle,
  Calendar,
  Users,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { decisionTone, relativeTime, extractApiError, type BannerTone } from '../lib/ui.ts';

interface GovtPortalsViewProps {
  updates: any[];
  portals: any[];
  onRefreshGovt: () => Promise<void>;
  onNotify: (tone: BannerTone, text: string) => void;
}

const CATEGORIES = [
  ['ALL', 'All Sectors'],
  ['CENTRAL_GOVT', 'Central Govt'],
  ['STATE_GOVT', 'State Govt'],
  ['BANKING', 'Banking'],
  ['RAILWAY', 'Railways'],
  ['DEFENCE', 'Defence'],
  ['PSU', 'PSU'],
] as const;

export const GovtPortalsView: React.FC<GovtPortalsViewProps> = ({
  updates,
  portals,
  onRefreshGovt,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'updates' | 'portals' | 'checker'>('updates');
  const [eligibilityFilter, setEligibilityFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(updates[0]?.id || null);
  const [refreshing, setRefreshing] = useState(false);

  // Quick custom eligibility checker state
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [checkingCustom, setCheckingCustom] = useState(false);
  const [customResult, setCustomResult] = useState<any>(null);

  const govtPortals = useMemo(
    () =>
      portals.filter(
        (p) => p.group === 'GOVT_OFFICIAL' || p.group === 'GOVT_AGGREGATOR'
      ),
    [portals]
  );

  const filteredUpdates = useMemo(() => {
    return updates.filter((u) => {
      if (eligibilityFilter !== 'ALL' && u.eligibility?.status !== eligibilityFilter) return false;
      if (categoryFilter !== 'ALL' && u.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${u.title} ${u.description} ${u.portal_name} ${u.official_domain || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [updates, eligibilityFilter, categoryFilter, searchQuery]);

  const selected =
    filteredUpdates.find((u) => u.id === selectedId) ||
    filteredUpdates[0] ||
    null;

  const counts = useMemo(() => {
    let eligible = 0;
    let check = 0;
    let notEligible = 0;
    for (const u of updates) {
      if (u.eligibility?.status === 'ELIGIBLE') eligible++;
      else if (u.eligibility?.status === 'NOT_ELIGIBLE') notEligible++;
      else check++;
    }
    return { eligible, check, notEligible };
  }, [updates]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshGovt();
    } catch (err: any) {
      onNotify('error', err.message || 'Could not refresh govt portals');
    } finally {
      setRefreshing(false);
    }
  };

  const handleCustomCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    setCheckingCustom(true);
    try {
      const res = await fetch('/api/v1/portals/eligibility-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle.trim(),
          description: customDesc.trim(),
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, 'Eligibility check failed'));
      const json = await res.json();
      setCustomResult(json.data);
    } catch (err: any) {
      onNotify('error', err.message || 'Eligibility check failed');
    } finally {
      setCheckingCustom(false);
    }
  };

  const eligIcon = (status: string) => {
    if (status === 'ELIGIBLE') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />;
    if (status === 'NOT_ELIGIBLE') return <XCircle className="w-3.5 h-3.5 text-rose-600" />;
    return <HelpCircle className="w-3.5 h-3.5 text-amber-600" />;
  };

  return (
    <div className="space-y-5">
      {/* Top Sub-Navigation & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-amber-200/80">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-amber-100/70 border border-amber-200/80">
            {[
              ['updates', `Live Updates (${updates.length})`],
              ['portals', `Official & Aggregator Portals (${govtPortals.length})`],
              ['checker', 'Eligibility Checker'],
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

          <div className="hidden sm:flex items-center gap-2 text-xs text-stone-600 pl-2">
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono tabular-nums">
              {counts.eligible} Eligible
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 font-mono tabular-nums">
              {counts.check} Check PDF
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefresh}
          className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Fetching Govt Updates...' : 'Fetch Latest Govt Updates'}</span>
        </button>
      </div>

      {/* Safety Notice */}
      <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          <strong>Official Rule:</strong> Use aggregators (FreeJobAlert, Sarkari Result, IndGovtJobs)
          for fast alerts only — always verify the official PDF and apply strictly on the{' '}
          <code className="font-mono text-amber-900">.gov.in</code> /{' '}
          <code className="font-mono text-amber-900">.nic.in</code> portal. Never pay unauthorized fees.
        </span>
      </div>

      {subTab === 'updates' && (
        <>
          {/* Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-white border border-stone-200">
                {(
                  [
                    ['ALL', 'All'],
                    ['ELIGIBLE', 'Eligible'],
                    ['CHECK_ELIGIBILITY', 'Check PDF'],
                    ['NOT_ELIGIBLE', 'Not Eligible'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setEligibilityFilter(val)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      eligibilityFilter === val
                        ? 'bg-amber-600 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by govt sector"
                className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-700 focus:outline-none focus:border-amber-400"
              >
                {CATEGORIES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative w-full md:w-64">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search exam, board, or post..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Split List + Eligibility Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-3 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
                  Extracted Notifications ({filteredUpdates.length})
                </h2>
                <span className="text-[11px] text-stone-500 font-mono">
                  FreeJobAlert · IndGovtJobs · SarkariResult · UPSC · CG Vyapam
                </span>
              </div>

              {filteredUpdates.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <Landmark className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-medium text-stone-800">
                    {updates.length === 0
                      ? 'No govt notifications loaded yet.'
                      : 'No notifications match your current filters.'}
                  </p>
                  <button
                    type="button"
                    onClick={
                      updates.length === 0
                        ? handleRefresh
                        : () => {
                            setEligibilityFilter('ALL');
                            setCategoryFilter('ALL');
                            setSearchQuery('');
                          }
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    {updates.length === 0 ? 'Fetch Latest Govt Updates' : 'Reset Filters'}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-amber-100 max-h-[640px] overflow-y-auto">
                  {filteredUpdates.map((item) => {
                    const isSelected = selected?.id === item.id;
                    const eligStatus = item.eligibility?.status || 'CHECK_ELIGIBILITY';
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        className={`p-4 cursor-pointer transition-colors ${
                          isSelected ? 'bg-amber-50/90' : 'hover:bg-amber-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-semibold text-amber-800">
                                {item.portal_name}
                              </span>
                              <span className="text-stone-300">·</span>
                              <span className="text-stone-500">
                                {item.category?.replace('_', ' ')}
                              </span>
                              {item.is_official_portal && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                                  Official
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-semibold text-stone-900 leading-snug">
                              {item.title}
                            </h3>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500 pt-0.5 font-mono tabular-nums">
                              {item.last_date && (
                                <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                                  <Calendar className="w-3 h-3" />
                                  Last Date: {item.last_date}
                                </span>
                              )}
                              {item.vacancies && (
                                <span className="inline-flex items-center gap-1">
                                  <Users className="w-3 h-3" />
                                  {item.vacancies} posts
                                </span>
                              )}
                              {item.official_domain && (
                                <span className="text-emerald-700">{item.official_domain}</span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium shrink-0 ${decisionTone(
                              eligStatus
                            )}`}
                          >
                            {eligIcon(eligStatus)}
                            <span>
                              {eligStatus === 'ELIGIBLE'
                                ? 'Eligible'
                                : eligStatus === 'NOT_ELIGIBLE'
                                ? 'Not Eligible'
                                : 'Check PDF'}
                            </span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Inspector */}
            <div className="lg:col-span-5 bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
              {!selected ? (
                <p className="text-xs text-stone-500 text-center py-8">
                  Select any notification to inspect extracted eligibility criteria and links.
                </p>
              ) : (
                <>
                  <div className="space-y-1.5 border-b border-amber-100 pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-amber-800">
                        {selected.portal_name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${decisionTone(
                          selected.eligibility?.status
                        )}`}
                      >
                        {selected.eligibility?.status} ({selected.eligibility?.score}/100)
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-stone-900 leading-snug">
                      {selected.title}
                    </h3>
                    {selected.published_at && (
                      <div className="text-[11px] text-stone-400 font-mono">
                        Published {relativeTime(selected.published_at)}
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-stone-600 leading-relaxed">
                    {selected.description}
                  </p>

                  {/* Extracted Key Facts */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-100">
                      <div className="text-[11px] text-stone-500">Last Date</div>
                      <div className="font-semibold text-stone-900 mt-0.5 font-mono">
                        {selected.last_date || 'See official PDF'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-100">
                      <div className="text-[11px] text-stone-500">Age Limit</div>
                      <div className="font-semibold text-stone-900 mt-0.5">
                        {selected.age_limit || 'See official PDF'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-100">
                      <div className="text-[11px] text-stone-500">Vacancies</div>
                      <div className="font-semibold text-stone-900 mt-0.5 font-mono">
                        {selected.vacancies ?? 'Not specified'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-100">
                      <div className="text-[11px] text-stone-500">Official Domain</div>
                      <div className="font-semibold text-emerald-700 mt-0.5 truncate font-mono">
                        {selected.official_domain || 'Verify in notice'}
                      </div>
                    </div>
                  </div>

                  {/* Eligibility Breakdown */}
                  <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                    <div className="font-semibold text-stone-800">Eligibility Breakdown</div>
                    <p className="text-stone-600">{selected.eligibility?.summary}</p>
                    {selected.required_qualifications?.length > 0 && (
                      <div className="text-[11px] text-stone-600">
                        <span className="font-medium text-stone-800">Qualifications: </span>
                        {selected.required_qualifications.join(', ')}
                      </div>
                    )}
                    {selected.eligibility?.matched_criteria?.map((c: string) => (
                      <div key={c} className="flex items-start gap-1.5 text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{c}</span>
                      </div>
                    ))}
                    {selected.eligibility?.unmet_criteria?.map((u: string) => (
                      <div key={u} className="flex items-start gap-1.5 text-rose-700">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{u}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={selected.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <span>
                        {selected.is_official_portal
                          ? 'Open Official Notice'
                          : 'Open Alert & Verify Official PDF'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {selected.official_domain && !selected.is_official_portal && (
                      <a
                        href={`https://${selected.official_domain}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <span>Visit {selected.official_domain}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {subTab === 'portals' && (
        <div className="space-y-6">
          {[
            {
              title: 'Official Government Portals (Apply & Verify Here)',
              items: govtPortals.filter((p) => p.group === 'GOVT_OFFICIAL'),
            },
            {
              title: 'Fast Notification Aggregators (Verify on Official .gov.in)',
              items: govtPortals.filter((p) => p.group === 'GOVT_AGGREGATOR'),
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
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          {p.fetch_mode === 'LIVE_FEED' ? 'Live Feed' : 'Official Portal'}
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
      )}

      {subTab === 'checker' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleCustomCheck}
            className="lg:col-span-6 p-5 rounded-2xl bg-white border border-amber-200/80 shadow-sm space-y-4"
          >
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              Check Eligibility Against Your Profile
            </h3>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700">
                Notification / Exam Title *
              </label>
              <input
                type="text"
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. SSC JE / IBPS IT Officer / CG Vyapam Sub Engineer 2026"
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-stone-700">
                Notification Text / Eligibility Snippet
              </label>
              <textarea
                rows={5}
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="Paste qualification, age limit, experience, vacancies, or last date..."
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-xs text-stone-900 focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="submit"
              disabled={checkingCustom}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {checkingCustom && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Check Eligibility</span>
            </button>
          </form>

          <div className="lg:col-span-6 p-5 rounded-2xl bg-white border border-amber-200/80 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-stone-900">Eligibility Result</h3>
            {!customResult ? (
              <p className="text-xs text-stone-500 py-8 text-center">
                Paste any exam or recruitment notice on the left to check qualification, age,
                experience, and skill fit against your profile.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-semibold ${decisionTone(
                      customResult.status
                    )}`}
                  >
                    {customResult.status} ({customResult.score}/100)
                  </span>
                  {customResult.last_date && (
                    <span className="font-mono text-amber-800">
                      Last Date: {customResult.last_date}
                    </span>
                  )}
                </div>
                <p className="text-stone-700 leading-relaxed">{customResult.summary}</p>
                {customResult.matched_criteria?.map((m: string) => (
                  <div key={m} className="flex items-start gap-1.5 text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{m}</span>
                  </div>
                ))}
                {customResult.unmet_criteria?.map((u: string) => (
                  <div key={u} className="flex items-start gap-1.5 text-rose-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{u}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
