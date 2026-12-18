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

export type JobBoardName = 'remotive' | 'arbeitnow' | 'remoteok';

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
  const boards = options.boards?.length ? options.boards : (['remotive', 'arbeitnow'] as JobBoardName[]);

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
