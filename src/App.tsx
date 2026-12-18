import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutDashboard,
  Briefcase,
  Landmark,
  Building2,
  Kanban,
  UserCheck,
  Cpu,
  Play,
  Check,
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCw,
  Bell,
  Sparkles,
  Loader2,
  X,
} from 'lucide-react';
import { OverviewDashboard, type NavSection } from './features/OverviewDashboard.tsx';
import { JobsAndEvaluatorView } from './features/JobsAndEvaluatorView.tsx';
import { GovtPortalsView } from './features/GovtPortalsView.tsx';
import { CompaniesAndFundingView } from './features/CompaniesAndFundingView.tsx';
import { PipelineAndContactsView } from './features/PipelineAndContactsView.tsx';
import { ProfileAndAgentsView } from './features/ProfileAndAgentsView.tsx';
import { relativeTime, extractApiError, type BannerTone } from './lib/ui.ts';
import type {
  ParseResumePayload,
  ParseResumeResult,
  ApplyResumePayload,
  ApplyResumeResult,
} from './lib/resume.ts';

const PIPELINE_STAGES = [
  'Funding Scout',
  'Investigator',
  'Job Hunter',
  'Evaluator',
  'Contact Finder',
];

function summarizePipelineOutput(output: any): string {
  if (!output) return 'Discovery sync completed.';
  const parts: string[] = [];
  if (output.funding_scout)
    parts.push(`+${output.funding_scout.new_companies_created ?? 0} companies`);
  if (output.job_hunter)
    parts.push(`+${output.job_hunter.new_jobs_count ?? 0} ATS jobs`);
  if (output.job_evaluator)
    parts.push(`${output.job_evaluator.qualified ?? 0} qualified`);
  return parts.length > 0 ? `Sync complete — ${parts.join(' · ')}.` : 'Sync complete.';
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [runningPipeline, setRunningPipeline] = useState<boolean>(false);
  const [pipelineStage, setPipelineStage] = useState<number>(-1);
  const [banner, setBanner] = useState<{ tone: BannerTone; text: string } | null>(null);

  // CRM + Portal State
  const [overview, setOverview] = useState<any>(null);
  const [pipelineCounts, setPipelineCounts] = useState<Record<string, number>>({});
  const [alerts, setAlerts] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [agents, setAgents] = useState<any[]>([]);
  const [agentRuns, setAgentRuns] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [portalDirectory, setPortalDirectory] = useState<any[]>([]);
  const [portalUpdates, setPortalUpdates] = useState<any[]>([]);
  const [autoScheduler, setAutoScheduler] = useState<any>(null);

  const [focusJobId, setFocusJobId] = useState<string | null>(null);
  const [pipelineSubview, setPipelineSubview] = useState<'pipeline' | 'outreach'>('pipeline');

  const notify = useCallback((tone: BannerTone, text: string) => {
    setBanner({ tone, text });
  }, []);

  const loadAllCrmData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [
        ovRes,
        pipeRes,
        alertsRes,
        jobsRes,
        compRes,
        appsRes,
        contactsRes,
        draftsRes,
        profRes,
        agRes,
        runsRes,
        srcRes,
        dirRes,
        updRes,
        sysRes,
      ] = await Promise.all([
        fetch('/api/v1/dashboard/overview'),
        fetch('/api/v1/dashboard/pipeline'),
        fetch('/api/v1/dashboard/alerts'),
        fetch('/api/v1/jobs?status=ALL'),
        fetch('/api/v1/companies'),
        fetch('/api/v1/applications'),
        fetch('/api/v1/contacts'),
        fetch('/api/v1/outreach/drafts'),
        fetch('/api/v1/profile'),
        fetch('/api/v1/agents'),
        fetch('/api/v1/agents/runs'),
        fetch('/api/v1/monitoring/sources'),
        fetch('/api/v1/portals/directory'),
        fetch('/api/v1/portals/updates'),
        fetch('/api/v1/system/status'),
      ]);

      if (ovRes.ok) setOverview((await ovRes.json()).data);
      if (pipeRes.ok) setPipelineCounts((await pipeRes.json()).data);
      if (alertsRes.ok) setAlerts((await alertsRes.json()).data);
      if (jobsRes.ok) setJobs((await jobsRes.json()).data);
      if (compRes.ok) setCompanies((await compRes.json()).data);
      if (appsRes.ok) setApplications((await appsRes.json()).data);
      if (contactsRes.ok) setContacts((await contactsRes.json()).data);
      if (draftsRes.ok) setDrafts((await draftsRes.json()).data);
      if (profRes.ok) setProfile((await profRes.json()).data);
      if (agRes.ok) setAgents((await agRes.json()).data);
      if (runsRes.ok) setAgentRuns((await runsRes.json()).data);
      if (srcRes.ok) setSources((await srcRes.json()).data);
      if (dirRes.ok) setPortalDirectory((await dirRes.json()).data);
      if (updRes.ok) setPortalUpdates((await updRes.json()).data);
      if (sysRes.ok) setAutoScheduler((await sysRes.json()).runtime_integration?.auto_scheduler || null);

      const allFailed = [ovRes, pipeRes, alertsRes, jobsRes, compRes, profRes].every((r) => !r.ok);
      setLoadError(allFailed ? 'CRM API unreachable — is the JobHunt OS server running?' : null);
      if (!allFailed) setLastRefreshed(new Date());
    } catch {
      setLoadError('CRM API unreachable — is the JobHunt OS server running?');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAllCrmData();
  }, [loadAllCrmData]);

  useEffect(() => {
    if (!banner || banner.tone === 'error') return;
    const t = setTimeout(() => setBanner(null), 7000);
    return () => clearTimeout(t);
  }, [banner]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      )
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const order: NavSection[] = [
        'overview',
        'private',
        'govt',
        'companies',
        'pipeline',
        'profile',
        'agents',
      ];
      const idx = Number(e.key);
      if (idx >= 1 && idx <= order.length) setActiveSection(order[idx - 1]);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Unified Full Sync (Pipeline + Cutshort/Public Boards + Govt Portals)
  const handleRunFullSync = async () => {
    setRunningPipeline(true);
    setBanner(null);
    setPipelineStage(0);
    const timer = setInterval(() => setPipelineStage((s) => Math.min(s + 1, 4)), 1100);
    try {
      const [pipeRes] = await Promise.all([
        fetch('/api/v1/agents/full-pipeline/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ live_network: true }),
        }),
        fetch('/api/v1/jobs/discover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ boards: ['remotive', 'arbeitnow', 'remoteok', 'cutshort'] }),
        }),
        fetch('/api/v1/portals/updates/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ max_per_portal: 8 }),
        }),
      ]);
      if (!pipeRes.ok) throw new Error(await extractApiError(pipeRes, 'Sync failed'));
      const json = await pipeRes.json();
      clearInterval(timer);
      setPipelineStage(5);
      await loadAllCrmData();
      notify('success', summarizePipelineOutput(json.data?.output));
      setTimeout(() => setPipelineStage(-1), 1200);
    } catch (err: any) {
      clearInterval(timer);
      setPipelineStage(-1);
      notify('error', `Sync error: ${err.message}`);
    } finally {
      setRunningPipeline(false);
    }
  };

  const handleDiscoverJobs = async (query?: string) => {
    const res = await fetch('/api/v1/jobs/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: query?.trim() || undefined,
        boards: ['remotive', 'arbeitnow', 'remoteok', 'cutshort'],
      }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Private job discovery failed'));
    const json = await res.json();
    const d = json.data || {};
    await loadAllCrmData();
    notify(
      'success',
      `Scraped ${d.scraped_count ?? 0} openings (${d.qualified_count ?? 0} qualified · ${
        d.review_count ?? 0
      } review).`
    );
  };

  const handleRefreshGovtUpdates = async () => {
    const res = await fetch('/api/v1/portals/updates/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ max_per_portal: 10 }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Govt portal refresh failed'));
    const json = await res.json();
    const d = json.data || {};
    await loadAllCrmData();
    notify(
      'success',
      `Fetched ${d.total_fetched ?? 0} govt updates (${d.eligible_count ?? 0} eligible · ${
        d.check_required_count ?? 0
      } check PDF).`
    );
  };

  const handleApplyBot = async (jobId: string, markApplied = false) => {
    const res = await fetch(`/api/v1/jobs/${jobId}/apply-bot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: markApplied ? 'SUBMIT' : 'PREFILL',
        mark_applied: markApplied,
      }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Apply Bot failed'));
    const json = await res.json();
    await loadAllCrmData();
    const d = json.data || {};
    notify(
      'success',
      `Apply Bot (${d.bot_status}): ${d.application?.status}, follow-up ${String(
        d.follow_up_at || ''
      ).slice(0, 10)}.`
    );
    return d;
  };

  const handleEvaluateJob = async (jobId: string) => {
    const res = await fetch(`/api/v1/jobs/${jobId}/evaluate`, { method: 'POST' });
    if (!res.ok) throw new Error(await extractApiError(res, 'Re-evaluation failed'));
    await loadAllCrmData();
  };

  const handleSaveJobToPipeline = async (jobId: string) => {
    const res = await fetch(`/api/v1/jobs/${jobId}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'SAVED' }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Already in pipeline'));
    await loadAllCrmData();
  };

  const handleCreateDraftForJob = async (jobId: string, companyId: string) => {
    const companyContact = contacts.find((c) => c.company_id === companyId);
    if (!companyContact) {
      notify(
        'error',
        'No contact for this company yet — run Contact Finder in Pipeline & Outreach first.'
      );
      return;
    }
    const existing = drafts.find((d) => d.contact_id === companyContact.id && d.job_id === jobId);
    if (existing) {
      setPipelineSubview('outreach');
      setActiveSection('pipeline');
      notify('info', `Draft to ${companyContact.name} already exists in Outreach.`);
      return;
    }
    const res = await fetch('/api/v1/outreach/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact_id: companyContact.id, job_id: jobId }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Failed to create outreach draft'));
    await loadAllCrmData();
    setPipelineSubview('outreach');
    setActiveSection('pipeline');
    notify('success', `Draft created for ${companyContact.name} (Pending Approval).`);
  };

  const handleAddCompany = async (payload: Record<string, any>) => {
    const res = await fetch('/api/v1/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Failed to add company'));
    await loadAllCrmData();
  };

  const handleInvestigateCompany = async (companyId: string) => {
    const res = await fetch(`/api/v1/companies/${companyId}/investigate`, { method: 'POST' });
    if (!res.ok) throw new Error(await extractApiError(res, 'Investigation failed'));
    await loadAllCrmData();
  };

  const handleUpdateApplicationStatus = async (
    appId: string,
    newStatus: string,
    notes: string
  ) => {
    const res = await fetch(`/api/v1/applications/${appId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus, notes }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Invalid transition'));
    await loadAllCrmData();
  };

  const handleAddApplicationNote = async (appId: string, notes: string) => {
    const res = await fetch(`/api/v1/applications/${appId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Could not append note'));
    await loadAllCrmData();
  };

  const handleUpdateDraft = async (draftId: string, subject: string, body: string) => {
    const res = await fetch(`/api/v1/outreach/drafts/${draftId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, body }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Draft save failed'));
    await loadAllCrmData();
  };

  const handleDiscardDraft = async (draftId: string) => {
    const res = await fetch(`/api/v1/outreach/drafts/${draftId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'DISCARDED' }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Could not discard draft'));
    await loadAllCrmData();
  };

  const handleApproveDraft = async (draftId: string) => {
    const res = await fetch(`/api/v1/outreach/drafts/${draftId}/approve`, { method: 'POST' });
    if (!res.ok) throw new Error(await extractApiError(res, 'Approval failed'));
    await loadAllCrmData();
  };

  const handleSendDraft = async (draftId: string, forceUnverified = false) => {
    const res = await fetch(`/api/v1/outreach/drafts/${draftId}/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': `send-${draftId}`,
      },
      body: JSON.stringify(forceUnverified ? { force_unverified: true } : {}),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Send blocked by safety policy'));
    const result = await res.json();
    await loadAllCrmData();
    return result.data;
  };

  const handleUpdateProfile = async (payload: Record<string, any>) => {
    const res = await fetch('/api/v1/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Update failed'));
    await loadAllCrmData();
  };

  const handleAddSkill = async (skillName: string, proficiency: string, years: number) => {
    const res = await fetch('/api/v1/profile/skills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skill_name: skillName,
        proficiency,
        years_experience: years,
      }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Skill already exists'));
    await loadAllCrmData();
  };

  const handleDeleteSkill = async (skillId: string) => {
    const res = await fetch(`/api/v1/profile/skills/${skillId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(await extractApiError(res, 'Could not remove skill'));
    await loadAllCrmData();
  };

  const handleParseResume = async (payload: ParseResumePayload): Promise<ParseResumeResult> => {
    const res = await fetch('/api/v1/profile/resume/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Resume parsing failed'));
    const json = await res.json();
    return json.data as ParseResumeResult;
  };

  const handleApplyResume = async (payload: ApplyResumePayload): Promise<ApplyResumeResult> => {
    const res = await fetch('/api/v1/profile/resume/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await extractApiError(res, 'Resume import failed'));
    const json = await res.json();
    await loadAllCrmData();
    return json.data as ApplyResumeResult;
  };

  const handleTriggerAgent = async (agentName: string) => {
    const res = await fetch(`/api/v1/agents/${agentName}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ live_network: agentName === 'job-hunter' }),
    });
    if (!res.ok) throw new Error(await extractApiError(res, `Agent ${agentName} failed`));
    await loadAllCrmData();
  };

  const handleCheckSource = async (sourceId: string) => {
    const res = await fetch(`/api/v1/monitoring/sources/${sourceId}/check`, { method: 'POST' });
    if (!res.ok) throw new Error(await extractApiError(res, 'Source check failed'));
    await loadAllCrmData();
  };

  const handleMarkAlertRead = async (alertId: string) => {
    const res = await fetch(`/api/v1/dashboard/alerts/${alertId}/read`, { method: 'PATCH' });
    if (!res.ok) throw new Error(await extractApiError(res, 'Could not mark alert read'));
    await loadAllCrmData();
  };

  const sectionLabels: Record<NavSection, string> = {
    overview: 'Overview & Alerts',
    private: 'Private Jobs & Portals',
    govt: 'Govt Jobs & Eligibility',
    companies: 'Companies & Funding',
    pipeline: 'Pipeline & Outreach',
    profile: 'Profile & Resume',
    agents: 'Automation & Sources',
  };

  const unreadAlertCount = alerts.filter((a) => !a.read_at).length;

  const sidebarGroups: Array<{
    title: string;
    items: Array<{
      id: NavSection;
      label: string;
      icon: React.ComponentType<any>;
      count?: number;
      shortcut: number;
    }>;
  }> = [
    {
      title: 'Workspace',
      items: [
        {
          id: 'overview',
          label: 'Overview',
          icon: LayoutDashboard,
          count: unreadAlertCount > 0 ? unreadAlertCount : undefined,
          shortcut: 1,
        },
        {
          id: 'profile',
          label: 'Profile & Resume',
          icon: UserCheck,
          count: profile?.skills?.length,
          shortcut: 6,
        },
      ],
    },
    {
      title: 'Job Portals',
      items: [
        {
          id: 'private',
          label: 'Private Jobs',
          icon: Briefcase,
          count: jobs.length,
          shortcut: 2,
        },
        {
          id: 'govt',
          label: 'Govt & Exams',
          icon: Landmark,
          count: portalUpdates.length,
          shortcut: 3,
        },
      ],
    },
    {
      title: 'CRM & Automation',
      items: [
        {
          id: 'companies',
          label: 'Companies',
          icon: Building2,
          count: companies.length,
          shortcut: 4,
        },
        {
          id: 'pipeline',
          label: 'Pipeline & Outreach',
          icon: Kanban,
          count: applications.length,
          shortcut: 5,
        },
        {
          id: 'agents',
          label: 'Automation & Sources',
          icon: Cpu,
          count: sources.length,
          shortcut: 7,
        },
      ],
    },
  ];

  const metrics = overview?.metrics || {};
  const qualifiedJobsList = useMemo(
    () => jobs.filter((j) => j.evaluation?.decision === 'QUALIFIED'),
    [jobs]
  );
  const eligiblePortalUpdates = useMemo(
    () => portalUpdates.filter((u) => u.eligibility?.status === 'ELIGIBLE'),
    [portalUpdates]
  );

  const profileComplete = Boolean(profile?.full_name) && (profile?.skills?.length ?? 0) > 0;

  const funnelSegments = [
    { key: 'SAVED', label: 'Saved', tone: 'bg-stone-400' },
    { key: 'READY_TO_APPLY', label: 'Ready', tone: 'bg-amber-400' },
    { key: 'APPLIED', label: 'Applied', tone: 'bg-amber-600' },
    { key: 'SHORTLISTED', label: 'Shortlisted', tone: 'bg-sky-500' },
    { key: 'INTERVIEWING', label: 'Interviewing', tone: 'bg-sky-600' },
    { key: 'OFFER', label: 'Offer', tone: 'bg-emerald-500' },
    { key: 'REJECTED', label: 'Rejected', tone: 'bg-rose-400' },
    { key: 'GHOSTED', label: 'Ghosted', tone: 'bg-stone-300' },
  ].filter((seg) => (pipelineCounts[seg.key] || 0) > 0);

  const funnelTotal = funnelSegments.reduce((sum, seg) => sum + (pipelineCounts[seg.key] || 0), 0);

  const bannerStyles: Record<BannerTone, string> = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    error: 'border-rose-200 bg-rose-50 text-rose-900',
    info: 'border-amber-300 bg-amber-50 text-amber-950',
  };
  const bannerIcon: Record<BannerTone, React.ReactNode> = {
    success: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />,
    error: <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />,
    info: <Info className="w-4 h-4 text-amber-700 shrink-0" />,
  };

  return (
    <div className="min-h-screen bg-[#FFFDF8] text-stone-900 flex flex-col lg:flex-row font-sans">
      {/* Warm Cream Sidebar */}
      <aside className="w-full lg:w-64 bg-[#FEF8EC] border-b lg:border-b-0 lg:border-r border-amber-200/80 shrink-0 flex flex-col justify-between">
        <div>
          <div className="h-16 px-5 flex items-center justify-between border-b border-amber-200/80">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
              <span className="text-base font-bold tracking-tight text-stone-900">
                JobHunt OS
              </span>
            </div>
            {unreadAlertCount > 0 && (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                <Bell className="w-3 h-3 text-amber-700" />
                {unreadAlertCount}
              </span>
            )}
          </div>

          <nav
            className="p-3 flex lg:flex-col gap-3 overflow-x-auto"
            aria-label="Primary CRM Navigation"
          >
            {sidebarGroups.map((group) => (
              <div key={group.title} className="flex lg:flex-col gap-1 shrink-0">
                <div className="hidden lg:block px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-amber-800/70">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      title={`${item.label} (shortcut: ${item.shortcut})`}
                      className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                        isActive
                          ? 'bg-white text-stone-900 border-amber-300 shadow-sm'
                          : 'text-stone-600 border-transparent hover:text-stone-900 hover:bg-amber-100/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-amber-600' : 'text-stone-500'
                          }`}
                        />
                        <span>{item.label}</span>
                      </div>
                      {item.count !== undefined && item.count > 0 && (
                        <span
                          className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                            isActive
                              ? 'bg-amber-100 text-amber-900'
                              : 'text-stone-500 bg-amber-100/50'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Profile Footer */}
        <div className="hidden lg:block p-4 border-t border-amber-200/80 text-xs space-y-1 bg-amber-50/50">
          <div className="font-semibold text-stone-900 truncate">
            {profile?.full_name || 'Candidate profile not set'}
          </div>
          <div className="text-stone-500 font-mono tabular-nums">
            v{profile?.profile_version ?? 1} · {profile?.skills?.length ?? 0} skills
          </div>
          <div className="text-[11px] text-stone-500">
            {profile?.preferences?.remote_only ? 'Remote only' : 'All modes'} · ≥{' '}
            {(profile?.preferences?.minimum_salary ?? 0).toLocaleString()}{' '}
            {profile?.preferences?.salary_currency || 'INR'}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Minimal Warm Header */}
        <header className="h-16 px-6 border-b border-amber-200/80 bg-white/80 backdrop-blur-sm flex items-center justify-between gap-4 sticky top-0 z-10">
          <div className="text-sm font-medium text-stone-500 truncate">
            <span>Workspace</span>
            <span className="mx-2 text-amber-300">/</span>
            <span className="text-stone-900 font-bold">{sectionLabels[activeSection]}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {autoScheduler?.enabled && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Auto-Sync {autoScheduler.interval_minutes}m
              </span>
            )}
            {lastRefreshed && (
              <span className="hidden xl:inline text-[11px] text-stone-400 font-mono tabular-nums">
                Synced {relativeTime(lastRefreshed.toISOString())}
              </span>
            )}
            <button
              type="button"
              onClick={loadAllCrmData}
              disabled={refreshing}
              title="Reload data"
              className="p-2 bg-white hover:bg-amber-50 border border-stone-200 text-stone-600 rounded-xl transition-colors"
            >
              <RotateCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              disabled={runningPipeline}
              onClick={handleRunFullSync}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap disabled:opacity-50"
            >
              {runningPipeline ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{runningPipeline ? 'Syncing...' : 'Sync All Portals'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-5">
          {loadError && (
            <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                {loadError}
              </span>
              <button
                type="button"
                onClick={loadAllCrmData}
                className="px-3 py-1 bg-rose-100 hover:bg-rose-200 rounded-lg font-semibold shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {banner && (
            <div
              className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-4 shadow-sm ${bannerStyles[banner.tone]}`}
              role="status"
            >
              <span className="flex items-center gap-2 leading-relaxed">
                {bannerIcon[banner.tone]}
                <span>{banner.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-stone-500 hover:text-stone-900 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {pipelineStage >= 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-stone-900 inline-flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  Syncing Private Boards, ATS Feeds &amp; Govt Portals
                </span>
                <span className="font-mono text-amber-800">
                  {pipelineStage >= 5 ? 'Done' : `${Math.min(pipelineStage + 1, 5)} / 5`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const done = pipelineStage > idx || pipelineStage >= 5;
                  const active = pipelineStage === idx && pipelineStage < 5;
                  return (
                    <span
                      key={stage}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${
                        done
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : active
                          ? 'border-amber-300 bg-white text-amber-900 font-medium'
                          : 'border-stone-200 bg-white/60 text-stone-400'
                      }`}
                    >
                      {done ? (
                        <Check className="w-3 h-3" />
                      ) : active ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : null}
                      {stage}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-2xl bg-amber-50/70 border border-amber-200/60 animate-pulse"
                  />
                ))}
              </div>
              <div className="h-96 rounded-2xl bg-amber-50/70 border border-amber-200/60 animate-pulse" />
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewDashboard
                  profileComplete={profileComplete}
                  metrics={metrics}
                  pipelineCounts={pipelineCounts}
                  funnelSegments={funnelSegments}
                  funnelTotal={funnelTotal}
                  qualifiedJobsList={qualifiedJobsList}
                  eligiblePortalUpdates={eligiblePortalUpdates}
                  alerts={alerts}
                  onNavigate={setActiveSection}
                  onSetPipelineSubview={setPipelineSubview}
                  onFocusJob={(id) => setFocusJobId(id)}
                  onMarkAlertRead={handleMarkAlertRead}
                  onSetBanner={setBanner}
                />
              )}

              {activeSection === 'private' && (
                <JobsAndEvaluatorView
                  jobs={jobs}
                  portals={portalDirectory}
                  profile={profile}
                  focusJobId={focusJobId}
                  onFocusJobConsumed={() => setFocusJobId(null)}
                  onDiscoverJobs={handleDiscoverJobs}
                  onApplyBot={handleApplyBot}
                  onEvaluateJob={handleEvaluateJob}
                  onSaveJobToPipeline={handleSaveJobToPipeline}
                  onCreateDraftForJob={handleCreateDraftForJob}
                  onNotify={notify}
                />
              )}

              {activeSection === 'govt' && (
                <GovtPortalsView
                  updates={portalUpdates}
                  portals={portalDirectory}
                  onRefreshGovt={handleRefreshGovtUpdates}
                  onNotify={notify}
                />
              )}

              {activeSection === 'companies' && (
                <CompaniesAndFundingView
                  companies={companies}
                  onRunFundingScout={async () => {
                    await handleTriggerAgent('funding-scout');
                  }}
                  onInvestigateCompany={handleInvestigateCompany}
                  onAddCompany={handleAddCompany}
                  onNotify={notify}
                />
              )}

              {activeSection === 'pipeline' && (
                <PipelineAndContactsView
                  subView={pipelineSubview}
                  onSubViewChange={setPipelineSubview}
                  applications={applications}
                  contacts={contacts}
                  drafts={drafts}
                  jobs={jobs}
                  onUpdateApplicationStatus={handleUpdateApplicationStatus}
                  onAddApplicationNote={handleAddApplicationNote}
                  onResearchContacts={async () => {
                    await handleTriggerAgent('contact-finder');
                  }}
                  onCreateDraft={async (contactId, jobId) => {
                    const res = await fetch('/api/v1/outreach/drafts', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ contact_id: contactId, job_id: jobId }),
                    });
                    if (!res.ok) throw new Error(await extractApiError(res, 'Draft creation failed'));
                    await loadAllCrmData();
                  }}
                  onUpdateDraft={handleUpdateDraft}
                  onDiscardDraft={handleDiscardDraft}
                  onApproveDraft={handleApproveDraft}
                  onSendDraft={handleSendDraft}
                  onNotify={notify}
                />
              )}

              {activeSection === 'profile' && (
                <ProfileAndAgentsView
                  mode="profile"
                  profile={profile}
                  agents={agents}
                  agentRuns={agentRuns}
                  sources={sources}
                  autoScheduler={autoScheduler}
                  onUpdateProfile={handleUpdateProfile}
                  onAddSkill={handleAddSkill}
                  onDeleteSkill={handleDeleteSkill}
                  onTriggerAgent={handleTriggerAgent}
                  onCheckSource={handleCheckSource}
                  onParseResume={handleParseResume}
                  onApplyResume={handleApplyResume}
                  onNotify={notify}
                />
              )}

              {activeSection === 'agents' && (
                <ProfileAndAgentsView
                  mode="agents"
                  profile={profile}
                  agents={agents}
                  agentRuns={agentRuns}
                  sources={sources}
                  autoScheduler={autoScheduler}
                  onUpdateProfile={handleUpdateProfile}
                  onAddSkill={handleAddSkill}
                  onDeleteSkill={handleDeleteSkill}
                  onTriggerAgent={handleTriggerAgent}
                  onCheckSource={handleCheckSource}
                  onParseResume={handleParseResume}
                  onApplyResume={handleApplyResume}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
