import type { JobHuntStore } from '../database/store.ts';

export interface AutoSchedulerSummary {
  pipeline_companies_processed: number;
  pipeline_new_jobs: number;
  boards_scraped: number;
  boards_qualified: number;
  portal_updates_fetched: number;
  portal_eligible: number;
  follow_ups_due: number;
}

export interface AutoSchedulerStatus {
  enabled: boolean;
  running: boolean;
  interval_minutes: number;
  startup_delay_seconds: number;
  total_runs: number;
  last_run_at: string | null;
  next_run_at: string | null;
  last_duration_ms: number | null;
  last_error: string | null;
  last_summary: AutoSchedulerSummary | null;
}

export interface AutoSchedulerOptions {
  enabled?: boolean;
  intervalMinutes?: number;
  startupDelaySeconds?: number;
}

export interface AutoSchedulerHandle {
  runNow: () => Promise<AutoSchedulerSummary | null>;
  stop: () => void;
  getStatus: () => AutoSchedulerStatus;
}

let activeStatusProvider: (() => AutoSchedulerStatus) | null = null;

export function getAutoSchedulerStatus(): AutoSchedulerStatus {
  if (activeStatusProvider) {
    return activeStatusProvider();
  }
  const enabled =
    process.env.AUTO_DISCOVERY_ENABLED !== 'false' && process.env.NODE_ENV !== 'test';
  const intervalMinutes = parsePositiveNumber(
    process.env.AUTO_DISCOVERY_INTERVAL_MINUTES,
    15,
    1
  );
  const startupDelaySeconds = parsePositiveNumber(
    process.env.AUTO_DISCOVERY_STARTUP_DELAY_SECONDS,
    5,
    0
  );
  return {
    enabled,
    running: false,
    interval_minutes: intervalMinutes,
    startup_delay_seconds: startupDelaySeconds,
    total_runs: 0,
    last_run_at: null,
    next_run_at: null,
    last_duration_ms: null,
    last_error: null,
    last_summary: null,
  };
}

function parsePositiveNumber(
  raw: string | undefined,
  fallback: number,
  minValue: number
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= minValue ? n : fallback;
}

/**
 * Starts an in-process background scheduler that runs the 5-stage discovery pipeline,
 * scrapes public job boards, and sweeps due follow-up reminders automatically.
 */
export function startAutoScheduler(
  store: JobHuntStore,
  options: AutoSchedulerOptions = {}
): AutoSchedulerHandle {
  const enabled =
    options.enabled ??
    (process.env.AUTO_DISCOVERY_ENABLED !== 'false' && process.env.NODE_ENV !== 'test');
  const intervalMinutes =
    options.intervalMinutes ??
    parsePositiveNumber(process.env.AUTO_DISCOVERY_INTERVAL_MINUTES, 15, 1);
  const startupDelaySeconds =
    options.startupDelaySeconds ??
    parsePositiveNumber(process.env.AUTO_DISCOVERY_STARTUP_DELAY_SECONDS, 5, 0);

  const intervalMs = Math.round(intervalMinutes * 60 * 1000);
  const startupDelayMs = Math.round(startupDelaySeconds * 1000);

  const state: AutoSchedulerStatus = {
    enabled,
    running: false,
    interval_minutes: intervalMinutes,
    startup_delay_seconds: startupDelaySeconds,
    total_runs: 0,
    last_run_at: null,
    next_run_at: enabled ? new Date(Date.now() + startupDelayMs).toISOString() : null,
    last_duration_ms: null,
    last_error: null,
    last_summary: null,
  };

  let startupTimer: ReturnType<typeof setTimeout> | null = null;
  let intervalTimer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const runNow = async (): Promise<AutoSchedulerSummary | null> => {
    if (state.running || stopped) return null;
    state.running = true;
    const startedMs = Date.now();

    try {
      const pipelineRun = await store.triggerAgentRun('full-pipeline', {
        live_network: true,
        trigger: 'auto-scheduler',
      });
      const boardRes = await store.discoverAndFilterJobs({
        boards: ['remotive', 'arbeitnow', 'remoteok', 'cutshort'],
        maxPerBoard: 8,
      });
      const portalRes = await store.refreshPortalUpdates(8);
      const followUpRes = store.sweepDueFollowUpReminders();

      const pipelineOut = pipelineRun.output || {};
      const summary: AutoSchedulerSummary = {
        pipeline_companies_processed: Number(
          pipelineOut.funding_scout?.companies_processed ?? 0
        ),
        pipeline_new_jobs: Number(pipelineOut.job_hunter?.new_jobs_count ?? 0),
        boards_scraped: boardRes.scraped_count,
        boards_qualified: boardRes.qualified_count,
        portal_updates_fetched: portalRes.total_fetched,
        portal_eligible: portalRes.eligible_count,
        follow_ups_due: followUpRes.due_count,
      };

      state.total_runs += 1;
      state.last_run_at = new Date().toISOString();
      state.last_duration_ms = Date.now() - startedMs;
      state.last_error = null;
      state.last_summary = summary;
      state.next_run_at =
        enabled && !stopped ? new Date(Date.now() + intervalMs).toISOString() : null;

      if (process.env.NODE_ENV !== 'test') {
        console.log(
          `[AutoScheduler] Cycle #${state.total_runs} completed in ${state.last_duration_ms}ms — scraped ${summary.boards_scraped} board jobs (${summary.boards_qualified} qualified), +${summary.pipeline_new_jobs} ATS jobs.`
        );
      }
      return summary;
    } catch (err: any) {
      state.total_runs += 1;
      state.last_run_at = new Date().toISOString();
      state.last_duration_ms = Date.now() - startedMs;
      state.last_error = err?.message || 'Auto-discovery cycle failed';
      state.next_run_at =
        enabled && !stopped ? new Date(Date.now() + intervalMs).toISOString() : null;
      if (process.env.NODE_ENV !== 'test') {
        console.error(`[AutoScheduler] Cycle failed: ${state.last_error}`);
      }
      return null;
    } finally {
      state.running = false;
    }
  };

  if (enabled) {
    startupTimer = setTimeout(() => {
      void runNow();
    }, startupDelayMs);
    startupTimer.unref?.();

    intervalTimer = setInterval(() => {
      void runNow();
    }, intervalMs);
    intervalTimer.unref?.();
  }

  const stop = () => {
    stopped = true;
    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }
    if (intervalTimer) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
    state.next_run_at = null;
  };

  const getStatus = (): AutoSchedulerStatus => ({ ...state });
  activeStatusProvider = getStatus;

  return { runNow, stop, getStatus };
}
