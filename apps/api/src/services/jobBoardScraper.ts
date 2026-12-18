import {
  isSafeExternalUrl,
  resolveSafeJobUrl,
  safeFetch,
  sanitizeUntrustedText,
} from './coreEngine.ts';
import {
  extractHtmlCareerJobLinks,
  extractJsonLdJobPostings,
  inferCountryCode,
  inferExperienceRange,
  inferWorkMode,
  normalizeEmploymentType,
  type LiveFetchedJob,
} from './atsLiveAdapter.ts';

export type JobBoardName = 'remotive' | 'arbeitnow' | 'remoteok' | 'cutshort';

export interface DiscoveredBoardJob {
  company_name: string;
  company_website: string | null;
  job: LiveFetchedJob;
  board: JobBoardName | 'custom_url';
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCutshortCategoryUrl(query: string): string {
  const lower = query.toLowerCase();
  if (lower.includes('backend')) return 'https://cutshort.io/jobs/backend-developer-jobs';
  if (lower.includes('full stack') || lower.includes('fullstack')) {
    return 'https://cutshort.io/jobs/full-stack-developer-jobs';
  }
  if (lower.includes('frontend') || lower.includes('react')) {
    return 'https://cutshort.io/jobs/frontend-developer-jobs';
  }
  if (lower.includes('data') || lower.includes('ml') || lower.includes('ai')) {
    return 'https://cutshort.io/jobs/data-science-jobs';
  }
  if (lower.includes('devops') || lower.includes('sre') || lower.includes('cloud')) {
    return 'https://cutshort.io/jobs/devops-jobs';
  }
  const slug = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug || slug === 'software-engineer') {
    return 'https://cutshort.io/jobs/software-engineering-jobs';
  }
  return `https://cutshort.io/jobs/${slug}-jobs`;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseCutshortJobsFromHtml(
  html: string,
  sourceUrl: string,
  maxJobs = 8
): DiscoveredBoardJob[] {
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!nextDataMatch?.[1]) return [];

  let parsed: any;
  try {
    parsed = JSON.parse(nextDataMatch[1]);
  } catch {
    return [];
  }

  const queries: any[] = parsed?.props?.pageProps?.dehydratedState?.queries || [];
  let rawJobs: any[] = [];
  for (const q of queries) {
    const candidate = q?.state?.data?.data?.pageData?.jobs;
    if (Array.isArray(candidate) && candidate.length > 0) {
      rawJobs = candidate;
      break;
    }
  }

  const discovered: DiscoveredBoardJob[] = [];
  for (const j of rawJobs.slice(0, maxJobs)) {
    const title = String(j.headline || j.title || '').trim();
    if (!title) continue;

    const companyName = String(j.companyDetails?.name || 'Tech Company').trim();
    const companyWebsite = resolveSafeJobUrl(j.companyDetails?.links?.website);
    const skillsList = Array.isArray(j.allSkills) ? j.allSkills.join(', ') : '';
    const companySummary = stripHtml(String(j.companyDetails?.sanitizedDescription || j.companyDetails?.description || ''));
    const factSummaryText =
      j.jobFactSummary && typeof j.jobFactSummary === 'object'
        ? [
            j.jobFactSummary.experience ? `Experience: ${j.jobFactSummary.experience}.` : '',
            j.jobFactSummary.salary ? `Salary: ${j.jobFactSummary.salary}.` : '',
          ]
            .filter(Boolean)
            .join(' ')
        : typeof j.jobFactSummary === 'string'
        ? j.jobFactSummary
        : '';

    const rawDesc = [
      j.sanitizedComment ? stripHtml(String(j.sanitizedComment)) : '',
      skillsList ? `Skills: ${skillsList}.` : '',
      factSummaryText,
      companySummary.slice(0, 800),
    ]
      .filter(Boolean)
      .join(' ');
    const { sanitized } = sanitizeUntrustedText(rawDesc || title);

    const loc =
      String(j.locationsText || '').trim() ||
      (Array.isArray(j.locations) && j.locations.length > 0 ? j.locations.join(', ') : 'India');
    const remoteType = String(j.remoteType || '').toLowerCase();
    const isNonRemote =
      remoteType.includes('not_okay') ||
      remoteType.includes('onsite') ||
      remoteType === 'no' ||
      remoteType === 'office';
    const workMode = isNonRemote
      ? 'ONSITE'
      : remoteType.includes('hybrid')
      ? 'HYBRID'
      : remoteType.includes('remote')
      ? 'REMOTE'
      : inferWorkMode(loc, sanitized);

    const salMin = toFiniteNumber(j.salaryRange?.min);
    const salMax = toFiniteNumber(j.salaryRange?.max);
    const salCurr = j.salaryRange?.currency ? String(j.salaryRange.currency).toUpperCase() : null;

    const expMin = toFiniteNumber(j.expRange?.min);
    const expMax = toFiniteNumber(j.expRange?.max);
    const inferredExp = expMin === null ? inferExperienceRange(sanitized, title) : null;

    discovered.push({
      company_name: companyName,
      company_website: companyWebsite,
      board: 'cutshort',
      job: {
        external_id: `cutshort-${j._id || title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        title,
        description: sanitized.slice(0, 16000) || title,
        location: loc,
        country_code: inferCountryCode(loc) || 'IN',
        work_mode: workMode,
        employment_type: 'FULL_TIME',
        salary_min: salMin,
        salary_max: salMax,
        salary_currency: salCurr,
        experience_min: expMin ?? inferredExp?.min ?? null,
        experience_max: expMax ?? inferredExp?.max ?? null,
        posted_at:
          typeof j.jobFactSummary?.postedDate === 'string'
            ? j.jobFactSummary.postedDate
            : null,
        apply_url: resolveSafeJobUrl(j.publicUrl || j.authApplyUrl, 'https://cutshort.io'),
        source_url: sourceUrl,
        raw_data: {
          live_source: 'CUTSHORT_PUBLIC_PAGE',
          skills: j.allSkills || [],
        },
      },
    });
  }

  return discovered;
}

export async function scrapePublicJobBoards(options: {
  query?: string;
  maxPerBoard?: number;
  boards?: JobBoardName[];
}): Promise<{
  discovered: DiscoveredBoardJob[];
  boards_checked: number;
  errors: string[];
}> {
  const query = (options.query || 'software engineer').trim();
  const maxPerBoard = Math.min(25, Math.max(1, options.maxPerBoard || 8));
  const boards = options.boards?.length
    ? options.boards
    : (['remotive', 'arbeitnow', 'cutshort'] as JobBoardName[]);

  const discovered: DiscoveredBoardJob[] = [];
  const errors: string[] = [];
  let boardsChecked = 0;

  for (const board of boards) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      boardsChecked++;
      if (board === 'remotive') {
        const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=${maxPerBoard}`;
        const res = await safeFetch(url, { signal: controller.signal });
        if (!res.ok) {
          errors.push(`remotive: HTTP ${res.status}`);
          continue;
        }
        const data = (await res.json()) as any;
        const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs.slice(0, maxPerBoard) : [];
        for (const j of rawJobs) {
          const { sanitized } = sanitizeUntrustedText(stripHtml(String(j.description || j.title || '')));
          const loc = String(j.candidate_required_location || 'Remote');
          const exp = inferExperienceRange(sanitized, String(j.title || ''));
          discovered.push({
            company_name: String(j.company_name || 'Unknown Company').trim(),
            company_website: null,
            board: 'remotive',
            job: {
              external_id: `remotive-${j.id}`,
              title: String(j.title || 'Software Engineer').trim(),
              description: sanitized.slice(0, 16000) || String(j.title),
              location: loc,
              country_code: inferCountryCode(loc),
              work_mode: 'REMOTE',
              employment_type: normalizeEmploymentType(j.job_type),
              salary_min: null,
              salary_max: null,
              salary_currency: null,
              experience_min: exp.min,
              experience_max: exp.max,
              posted_at: j.publication_date || null,
              apply_url: resolveSafeJobUrl(j.url, 'https://remotive.com'),
              source_url: url,
              raw_data: { live_source: 'REMOTIVE_PUBLIC_API', category: j.category || null },
            },
          });
        }
      } else if (board === 'arbeitnow') {
        const url = 'https://www.arbeitnow.com/api/job-board-api';
        const res = await safeFetch(url, { signal: controller.signal });
        if (!res.ok) {
          errors.push(`arbeitnow: HTTP ${res.status}`);
          continue;
        }
        const data = (await res.json()) as any;
        const queryTokens = query.toLowerCase().split(/\s+/).filter(Boolean);
        const allJobs: any[] = Array.isArray(data?.data) ? data.data : [];
        const matched = allJobs.filter((j) => {
          const hay = `${j.title || ''} ${j.description || ''} ${(j.tags || []).join(' ')}`.toLowerCase();
          return queryTokens.length === 0 || queryTokens.some((t) => hay.includes(t));
        });
        for (const j of matched.slice(0, maxPerBoard)) {
          const { sanitized } = sanitizeUntrustedText(stripHtml(String(j.description || j.title || '')));
          const loc = String(j.location || (j.remote ? 'Remote' : 'Unspecified'));
          const exp = inferExperienceRange(sanitized, String(j.title || ''));
          discovered.push({
            company_name: String(j.company_name || 'Unknown Company').trim(),
            company_website: null,
            board: 'arbeitnow',
            job: {
              external_id: `arbeitnow-${j.slug}`,
              title: String(j.title || 'Software Engineer').trim(),
              description: sanitized.slice(0, 16000) || String(j.title),
              location: loc,
              country_code: inferCountryCode(loc),
              work_mode: inferWorkMode(loc, sanitized, Boolean(j.remote)),
              employment_type: normalizeEmploymentType(j.job_types?.[0]),
              salary_min: null,
              salary_max: null,
              salary_currency: null,
              experience_min: exp.min,
              experience_max: exp.max,
              posted_at: j.created_at ? new Date(Number(j.created_at) * 1000).toISOString() : null,
              apply_url: resolveSafeJobUrl(j.url, 'https://www.arbeitnow.com'),
              source_url: url,
              raw_data: { live_source: 'ARBEITNOW_PUBLIC_API', tags: j.tags || [] },
            },
          });
        }
      } else if (board === 'remoteok') {
        const url = 'https://remoteok.com/api';
        const res = await safeFetch(url, {
          headers: { 'User-Agent': 'JobHuntOS/1.0' },
          signal: controller.signal,
        });
        if (!res.ok) {
          errors.push(`remoteok: HTTP ${res.status}`);
          continue;
        }
        const data = (await res.json()) as any;
        const queryTokens = query.toLowerCase().split(/\s+/).filter(Boolean);
        const allItems: any[] = Array.isArray(data)
          ? data.filter((item) => item && item.id && item.position)
          : [];
        const matched = allItems.filter((item) => {
          const hay = `${item.position || ''} ${item.description || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
          return queryTokens.length === 0 || queryTokens.some((t) => hay.includes(t));
        });
        const rawJobs: any[] = matched.slice(0, maxPerBoard);
        for (const j of rawJobs) {
          const { sanitized } = sanitizeUntrustedText(stripHtml(String(j.description || j.position || '')));
          const loc = String(j.location || 'Remote');
          const exp = inferExperienceRange(sanitized, String(j.position || ''));
          discovered.push({
            company_name: String(j.company || 'Unknown Company').trim(),
            company_website: null,
            board: 'remoteok',
            job: {
              external_id: `remoteok-${j.id}`,
              title: String(j.position || 'Software Engineer').trim(),
              description: sanitized.slice(0, 16000) || String(j.position),
              location: loc,
              country_code: inferCountryCode(loc),
              work_mode: 'REMOTE',
              employment_type: 'FULL_TIME',
              salary_min: Number.isFinite(Number(j.salary_min)) ? Number(j.salary_min) : null,
              salary_max: Number.isFinite(Number(j.salary_max)) ? Number(j.salary_max) : null,
              salary_currency: j.salary_min || j.salary_max ? 'USD' : null,
              experience_min: exp.min,
              experience_max: exp.max,
              posted_at: j.date || null,
              apply_url: resolveSafeJobUrl(j.apply_url || j.url, 'https://remoteok.com'),
              source_url: url,
              raw_data: { live_source: 'REMOTEOK_PUBLIC_API', tags: j.tags || [] },
            },
          });
        }
      } else if (board === 'cutshort') {
        const primaryUrl = buildCutshortCategoryUrl(query);
        const res = await safeFetch(primaryUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JobHuntOS/1.0)' },
          signal: controller.signal,
        });
        if (!res.ok) {
          errors.push(`cutshort: HTTP ${res.status}`);
          continue;
        }
        const html = await res.text();
        let jobs = parseCutshortJobsFromHtml(html, primaryUrl, maxPerBoard);
        if (jobs.length === 0 && primaryUrl !== 'https://cutshort.io/jobs/backend-developer-jobs') {
          const fallbackUrl = 'https://cutshort.io/jobs/backend-developer-jobs';
          const fbRes = await safeFetch(fallbackUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JobHuntOS/1.0)' },
            signal: controller.signal,
          });
          if (fbRes.ok) {
            jobs = parseCutshortJobsFromHtml(await fbRes.text(), fallbackUrl, maxPerBoard);
          }
        }
        discovered.push(...jobs);
      }
    } catch (err: any) {
      errors.push(`${board}: ${err?.message || 'Fetch error'}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return { discovered, boards_checked: boardsChecked, errors };
}

export async function scrapeCustomCareerUrl(
  rawUrl: string,
  maxJobs = 10
): Promise<{
  discovered: DiscoveredBoardJob[];
  error?: string;
}> {
  const check = isSafeExternalUrl(rawUrl);
  if (!check.safe) {
    return { discovered: [], error: check.reason || 'Unsafe URL' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await safeFetch(rawUrl, { signal: controller.signal });
    if (!res.ok) {
      return { discovered: [], error: `Career page HTTP ${res.status}` };
    }
    const html = await res.text();
    const jsonLd = extractJsonLdJobPostings(html, rawUrl, maxJobs);
    const jobs = jsonLd.length > 0 ? jsonLd : extractHtmlCareerJobLinks(html, rawUrl, maxJobs);

    let hostName = 'Custom Career Site';
    try {
      hostName = new URL(rawUrl).hostname.replace(/^www\./, '');
    } catch {
      // keep default
    }

    return {
      discovered: jobs.map((job) => ({
        company_name: hostName,
        company_website: new URL(rawUrl).origin,
        board: 'custom_url',
        job,
      })),
    };
  } catch (err: any) {
    return { discovered: [], error: err?.message || 'Scrape failed' };
  } finally {
    clearTimeout(timer);
  }
}
