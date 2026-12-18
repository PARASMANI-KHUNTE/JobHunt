import { isSafeExternalUrl, resolveSafeJobUrl, safeFetch, sanitizeUntrustedText } from './coreEngine.ts';

export interface LiveFetchedJob {
  external_id: string;
  title: string;
  description: string;
  location: string | null;
  country_code: string | null;
  work_mode: 'REMOTE' | 'HYBRID' | 'ONSITE' | 'UNKNOWN';
  employment_type: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'UNKNOWN';
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  experience_min: number | null;
  experience_max: number | null;
  posted_at: string | null;
  apply_url: string | null;
  source_url: string;
  raw_data: Record<string, any>;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function inferWorkMode(locationText: string, descriptionText: string, isRemoteFlag?: boolean): 'REMOTE' | 'HYBRID' | 'ONSITE' | 'UNKNOWN' {
  if (isRemoteFlag === true) return 'REMOTE';
  const combined = `${locationText} ${descriptionText.slice(0, 400)}`.toLowerCase();
  if (combined.includes('remote') || combined.includes('anywhere') || combined.includes('distributed')) {
    return 'REMOTE';
  }
  if (combined.includes('hybrid')) {
    return 'HYBRID';
  }
  if (locationText && locationText.trim().length > 0) {
    return 'ONSITE';
  }
  return 'UNKNOWN';
}

export function inferCountryCode(locationText: string): string | null {
  const loc = (locationText || '').toLowerCase();
  if (loc.includes('india') || loc.includes('bengaluru') || loc.includes('bangalore') || loc.includes('mumbai') || loc.includes('gurgaon') || loc.includes('hyderabad')) {
    return 'IN';
  }
  if (loc.includes('united states') || loc.includes('san francisco') || loc.includes('new york') || loc.includes('seattle') || /\bus\b/.test(loc)) {
    return 'US';
  }
  if (loc.includes('united kingdom') || loc.includes('london') || /\buk\b/.test(loc)) {
    return 'GB';
  }
  if (loc.includes('germany') || loc.includes('berlin') || loc.includes('munich')) {
    return 'DE';
  }
  if (loc.includes('singapore')) {
    return 'SG';
  }
  if (loc.includes('remote') || loc.includes('global') || loc.includes('anywhere')) {
    return 'GLOBAL';
  }
  return null;
}

export function inferExperienceRange(description: string, title: string): { min: number | null; max: number | null } {
  const titleLower = title.toLowerCase();
  const patterns = [
    /experience\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:\+|to|-|–)?\s*(\d+(?:\.\d+)?)?\s*(?:years?|yrs?)/i,
    /(\d+(?:\.\d+)?)\s*(?:\+|to|-|–)\s*(\d+(?:\.\d+)?)?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[a-z/]+){0,3}\s+experience/i,
    /(?:minimum|min\.?|at\s+least)\s+(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/i,
    /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/i,
  ];
  for (const re of patterns) {
    const match = description.match(re);
    if (match) {
      const min = Number(match[1]);
      const max = match[2] ? Number(match[2]) : min + 2;
      if (Number.isFinite(min)) {
        return { min, max: Number.isFinite(max) ? max : min + 2 };
      }
    }
  }
  if (titleLower.includes('staff') || titleLower.includes('principal') || titleLower.includes('lead')) {
    return { min: 6, max: 10 };
  }
  if (titleLower.includes('senior') || titleLower.includes('sr.')) {
    return { min: 4, max: 7 };
  }
  if (titleLower.includes('junior') || titleLower.includes('associate') || titleLower.includes('intern') || titleLower.includes('fresher') || titleLower.includes(' i ') || titleLower.endsWith(' i')) {
    return { min: 0, max: 2 };
  }
  return { min: 1, max: 2 };
}

/**
 * Fetches and normalizes live job postings from authorized public Greenhouse, Ashby, or Lever endpoints.
 */
function hostMatches(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

const MAX_DESCRIPTION_CHARS = 16000;

export function normalizeEmploymentType(
  raw: unknown
): LiveFetchedJob['employment_type'] {
  const val = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!val) return 'FULL_TIME';
  if (val.includes('intern')) return 'INTERNSHIP';
  if (val.includes('contract') || val.includes('freelance') || val.includes('temp')) return 'CONTRACT';
  if (val.includes('part')) return 'PART_TIME';
  if (val.includes('full') || val === 'permanent') return 'FULL_TIME';
  return 'UNKNOWN';
}

function formatWorkableLocation(loc: any): string {
  if (!loc) return 'Remote';
  if (typeof loc === 'string') return loc.trim() || 'Remote';
  const parts = [loc.city, loc.region, loc.country].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Remote';
}

export function extractJsonLdJobPostings(
  html: string,
  sourceUrl: string,
  maxJobs = 8
): LiveFetchedJob[] {
  const scriptRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const postings: any[] = [];
  let match: RegExpExecArray | null;

  const collectPostings = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(collectPostings);
      return;
    }
    if (Array.isArray(node['@graph'])) {
      node['@graph'].forEach(collectPostings);
    }
    const typeVal = node['@type'];
    const isJobPosting =
      typeVal === 'JobPosting' ||
      (Array.isArray(typeVal) && typeVal.includes('JobPosting'));
    if (isJobPosting) {
      postings.push(node);
    }
  };

  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      collectPostings(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks on external pages
    }
  }

  return postings.slice(0, maxJobs).map((p, idx) => {
    const decodedDesc = decodeHtmlEntities(String(p.description || p.title || ''));
    const { sanitized } = sanitizeUntrustedText(decodedDesc);
    const title = String(p.title || 'Software Engineer').trim();

    const rawLoc = Array.isArray(p.jobLocation) ? p.jobLocation[0] : p.jobLocation;
    const addr = rawLoc?.address || {};
    const locParts = [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean);
    const locName =
      locParts.length > 0
        ? locParts.join(', ')
        : p.jobLocationType === 'TELECOMMUTE'
        ? 'Remote'
        : 'Unspecified';

    const salaryObj = p.baseSalary || {};
    const salaryVal = salaryObj.value || {};
    const salaryMin = Number.isFinite(Number(salaryVal.minValue)) ? Number(salaryVal.minValue) : null;
    const salaryMax = Number.isFinite(Number(salaryVal.maxValue ?? salaryVal.value))
      ? Number(salaryVal.maxValue ?? salaryVal.value)
      : null;
    const salaryCurrency = salaryObj.currency ? String(salaryObj.currency).toUpperCase() : null;

    const exp = inferExperienceRange(sanitized, title);
    const idSeed = String(p.identifier?.value || p.url || `${title}-${idx}`);
    const safeId = idSeed.toLowerCase().replace(/[^a-z0-9-_]/g, '-').slice(0, 48);

    return {
      external_id: `jsonld-${safeId}`,
      title,
      description: sanitized.slice(0, MAX_DESCRIPTION_CHARS) || title,
      location: locName,
      country_code: addr.addressCountry
        ? String(addr.addressCountry).toUpperCase().slice(0, 2)
        : inferCountryCode(locName),
      work_mode: inferWorkMode(locName, sanitized, p.jobLocationType === 'TELECOMMUTE'),
      employment_type: normalizeEmploymentType(p.employmentType),
      salary_min: salaryMin,
      salary_max: salaryMax,
      salary_currency: salaryCurrency,
      experience_min: exp.min,
      experience_max: exp.max,
      posted_at: p.datePosted || null,
      apply_url: resolveSafeJobUrl(p.url, sourceUrl) || resolveSafeJobUrl(sourceUrl),
      source_url: sourceUrl,
      raw_data: {
        live_source: 'JSON_LD_JOB_POSTING',
      },
    };
  });
}

export function extractHtmlCareerJobLinks(
  html: string,
  sourceUrl: string,
  maxJobs = 8
): LiveFetchedJob[] {
  const anchorRegex = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set<string>();
  const jobs: LiveFetchedJob[] = [];
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html)) !== null && jobs.length < maxJobs) {
    const rawHref = match[1]?.trim();
    const rawLabel = decodeHtmlEntities(match[2] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!rawHref || !rawLabel || rawLabel.length < 4 || rawLabel.length > 120) continue;

    let resolvedUrl: string;
    try {
      resolvedUrl = new URL(rawHref, sourceUrl).toString();
    } catch {
      continue;
    }
    if (!isSafeExternalUrl(resolvedUrl).safe || seen.has(resolvedUrl)) continue;

    const looksLikeJobUrl = /\/(jobs?|careers?|positions?|openings?|apply|roles?)\b/i.test(resolvedUrl);
    const looksLikeRoleTitle =
      /\b(engineer|developer|software|backend|full\s*stack|frontend|platform|devops|sre|data|ml|ai|product)\b/i.test(
        rawLabel
      );
    if (!looksLikeJobUrl && !looksLikeRoleTitle) continue;
    if (!looksLikeRoleTitle) continue;

    seen.add(resolvedUrl);
    const { sanitized: title } = sanitizeUntrustedText(rawLabel);
    const safeId = resolvedUrl.toLowerCase().replace(/[^a-z0-9-_]/g, '-').slice(-48);
    const exp = inferExperienceRange('', title);

    jobs.push({
      external_id: `html-${safeId}`,
      title,
      description: `${title} — discovered from ${sourceUrl}`,
      location: 'Unspecified',
      country_code: null,
      work_mode: inferWorkMode('', title),
      employment_type: normalizeEmploymentType(title),
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      experience_min: exp.min,
      experience_max: exp.max,
      posted_at: null,
      apply_url: resolvedUrl,
      source_url: sourceUrl,
      raw_data: {
        live_source: 'HTML_CAREER_SCRAPER',
      },
    });
  }

  return jobs;
}

export async function fetchLiveJobsFromAts(
  atsProvider: string,
  sourceUrl: string,
  maxJobs = 8
): Promise<{ jobs: LiveFetchedJob[]; live: boolean; error?: string; allExternalIds?: string[] }> {
  const urlCheck = isSafeExternalUrl(sourceUrl);
  if (!urlCheck.safe) {
    return { jobs: [], live: false, error: urlCheck.reason };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    if (atsProvider === 'GREENHOUSE' || hostMatches(sourceUrl, 'greenhouse.io')) {
      const fetchUrl = sourceUrl.includes('content=true')
        ? sourceUrl
        : `${sourceUrl}${sourceUrl.includes('?') ? '&' : '?'}content=true`;

      const res = await safeFetch(fetchUrl, { signal: controller.signal });
      if (!res.ok) {
        return { jobs: [], live: false, error: `Greenhouse HTTP ${res.status}` };
      }
      const data = (await res.json()) as any;
      const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];

      // Prioritize software/backend/fullstack engineering roles
      const engJobs = rawJobs.filter((j) =>
        /engineer|developer|software|backend|full\s*stack|platform|data|cloud|api/i.test(String(j.title || ''))
      );
      const selected = (engJobs.length > 0 ? engJobs : rawJobs).slice(0, maxJobs);

      const normalized: LiveFetchedJob[] = selected.map((j) => {
        const decodedHtml = decodeHtmlEntities(String(j.content || j.title || ''));
        const { sanitized } = sanitizeUntrustedText(decodedHtml);
        const locName = String(j.location?.name || 'Unspecified');
        const exp = inferExperienceRange(sanitized, String(j.title || ''));

        return {
          external_id: `gh-${j.id}`,
          title: String(j.title || 'Software Engineer').trim(),
          description: sanitized.slice(0, MAX_DESCRIPTION_CHARS) || `${j.title} at ${j.company_name || 'Company'}`,
          location: locName,
          country_code: inferCountryCode(locName),
          work_mode: inferWorkMode(locName, sanitized),
          employment_type: 'FULL_TIME',
          salary_min: null, // Never fabricate salary when ATS does not disclose structured band
          salary_max: null,
          salary_currency: null,
          experience_min: exp.min,
          experience_max: exp.max,
          posted_at: j.first_published || j.updated_at || null,
          apply_url: resolveSafeJobUrl(j.absolute_url, 'https://boards.greenhouse.io'),
          source_url: sourceUrl,
          raw_data: {
            requisition_id: j.requisition_id || null,
            internal_job_id: j.internal_job_id || null,
            live_source: 'GREENHOUSE_PUBLIC_API',
          },
        };
      });

      return {
        jobs: normalized,
        live: true,
        // Every external id currently on the board (not just the selected page),
        // so callers can safely detect postings that have been taken down.
        allExternalIds: rawJobs.map((j) => `gh-${j.id}`),
      };
    }

    if (atsProvider === 'ASHBY' || hostMatches(sourceUrl, 'ashbyhq.com')) {
      const res = await safeFetch(sourceUrl, { signal: controller.signal });
      if (!res.ok) {
        return { jobs: [], live: false, error: `Ashby HTTP ${res.status}` };
      }
      const data = (await res.json()) as any;
      const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];

      const engJobs = rawJobs.filter((j) =>
        /engineer|developer|software|backend|full\s*stack|platform|product|infra/i.test(String(j.title || ''))
      );
      const selected = (engJobs.length > 0 ? engJobs : rawJobs).slice(0, maxJobs);

      const normalized: LiveFetchedJob[] = selected.map((j) => {
        const rawDesc = String(j.descriptionPlain || j.descriptionHtml || j.title || '');
        const { sanitized } = sanitizeUntrustedText(rawDesc);
        const locName = String(j.location || 'Remote');
        const exp = inferExperienceRange(sanitized, String(j.title || ''));

        return {
          external_id: `ashby-${j.id}`,
          title: String(j.title || 'Software Engineer').trim(),
          description: sanitized.slice(0, MAX_DESCRIPTION_CHARS) || String(j.title),
          location: locName,
          country_code: inferCountryCode(locName),
          work_mode: inferWorkMode(locName, sanitized, Boolean(j.isRemote)),
          employment_type: normalizeEmploymentType(j.employmentType),
          salary_min: null,
          salary_max: null,
          salary_currency: null,
          experience_min: exp.min,
          experience_max: exp.max,
          posted_at: j.publishedAt || null,
          apply_url: resolveSafeJobUrl(j.jobUrl || j.applyUrl, 'https://jobs.ashbyhq.com'),
          source_url: sourceUrl,
          raw_data: {
            department: j.department || null,
            team: j.team || null,
            workplaceType: j.workplaceType || null,
            live_source: 'ASHBY_PUBLIC_API',
          },
        };
      });

      return {
        jobs: normalized,
        live: true,
        allExternalIds: rawJobs.map((j) => `ashby-${j.id}`),
      };
    }

    if (atsProvider === 'LEVER' || hostMatches(sourceUrl, 'lever.co')) {
      const res = await safeFetch(sourceUrl, { signal: controller.signal });
      if (!res.ok) {
        return { jobs: [], live: false, error: `Lever HTTP ${res.status}` };
      }
      const data = (await res.json()) as any;
      const rawJobs: any[] = Array.isArray(data) ? data : [];
      const selected = rawJobs.slice(0, maxJobs);

      const normalized: LiveFetchedJob[] = selected.map((j) => {
        const rawDesc = String(j.descriptionPlain || j.description || j.text || '');
        const { sanitized } = sanitizeUntrustedText(rawDesc);
        const locName = String(j.categories?.location || 'Remote');
        const exp = inferExperienceRange(sanitized, String(j.text || ''));

        return {
          external_id: `lever-${j.id}`,
          title: String(j.text || 'Software Engineer').trim(),
          description: sanitized.slice(0, MAX_DESCRIPTION_CHARS) || String(j.text),
          location: locName,
          country_code: inferCountryCode(locName),
          work_mode: inferWorkMode(locName, sanitized, j.workplaceType === 'remote'),
          employment_type: normalizeEmploymentType(j.categories?.commitment),
          salary_min: j.salaryRange?.min ?? null,
          salary_max: j.salaryRange?.max ?? null,
          salary_currency: j.salaryRange?.currency ?? null,
          experience_min: exp.min,
          experience_max: exp.max,
          posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
          apply_url: resolveSafeJobUrl(j.hostedUrl || j.applyUrl, 'https://jobs.lever.co'),
          source_url: sourceUrl,
          raw_data: {
            commitment: j.categories?.commitment || null,
            live_source: 'LEVER_PUBLIC_API',
          },
        };
      });

      return {
        jobs: normalized,
        live: true,
        allExternalIds: rawJobs.map((j) => `lever-${j.id}`),
      };
    }

    if (atsProvider === 'WORKABLE' || hostMatches(sourceUrl, 'workable.com')) {
      const isV3 = sourceUrl.includes('/api/v3/accounts/');
      const res = await safeFetch(
        sourceUrl,
        isV3
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: '',
                location: [],
                department: [],
                worktype: [],
                remote: [],
              }),
              signal: controller.signal,
            }
          : { signal: controller.signal }
      );
      if (!res.ok) {
        return { jobs: [], live: false, error: `Workable HTTP ${res.status}` };
      }
      const data = (await res.json()) as any;
      const rawJobs: any[] = Array.isArray(data?.results)
        ? data.results
        : Array.isArray(data?.jobs)
        ? data.jobs
        : Array.isArray(data?.data)
        ? data.data
        : [];

      const engJobs = rawJobs.filter((j) =>
        /engineer|developer|software|backend|full\s*stack|platform|product|infra/i.test(
          String(j.title || '')
        )
      );
      const selected = (engJobs.length > 0 ? engJobs : rawJobs).slice(0, maxJobs);
      const accountMatch = sourceUrl.match(/accounts\/([^/]+)/i);
      const accountSlug = accountMatch?.[1] || '';

      const normalized: LiveFetchedJob[] = selected.map((j) => {
        const rawDesc = String(j.descriptionHtml || j.description || j.title || '');
        const decodedHtml = decodeHtmlEntities(rawDesc);
        const { sanitized } = sanitizeUntrustedText(decodedHtml);
        const locName = formatWorkableLocation(j.location);
        const exp = inferExperienceRange(sanitized, String(j.title || ''));
        const jobId = j.shortcode || j.id;
        const applyUrl = resolveSafeJobUrl(
          j.url ||
            j.applyUrl ||
            (accountSlug && j.shortcode
              ? `https://apply.workable.com/${accountSlug}/j/${j.shortcode}/`
              : null),
          'https://apply.workable.com'
        );

        return {
          external_id: `workable-${jobId}`,
          title: String(j.title || 'Software Engineer').trim(),
          description: sanitized.slice(0, MAX_DESCRIPTION_CHARS) || String(j.title),
          location: locName,
          country_code: j.location?.countryCode
            ? String(j.location.countryCode).toUpperCase()
            : inferCountryCode(locName),
          work_mode: inferWorkMode(locName, sanitized, Boolean(j.remote)),
          employment_type: normalizeEmploymentType(j.type || j.employment_type),
          salary_min: j.salary_min ?? null,
          salary_max: j.salary_max ?? null,
          salary_currency: j.salary_currency ?? null,
          experience_min: exp.min,
          experience_max: exp.max,
          posted_at: j.published || j.publishedAt || null,
          apply_url: applyUrl,
          source_url: sourceUrl,
          raw_data: {
            shortcode: j.shortcode || null,
            department: j.department || null,
            live_source: 'WORKABLE_PUBLIC_API',
          },
        };
      });

      return {
        jobs: normalized,
        live: true,
        allExternalIds: rawJobs.map((j) => `workable-${j.shortcode || j.id}`),
      };
    }

    if (atsProvider === 'OTHER' || atsProvider === 'UNKNOWN') {
      const res = await safeFetch(sourceUrl, { signal: controller.signal });
      if (!res.ok) {
        return { jobs: [], live: false, error: `Career page HTTP ${res.status}` };
      }
      const html = await res.text();
      const jsonLdJobs = extractJsonLdJobPostings(html, sourceUrl, maxJobs);
      const scrapedJobs =
        jsonLdJobs.length > 0 ? jsonLdJobs : extractHtmlCareerJobLinks(html, sourceUrl, maxJobs);
      if (scrapedJobs.length === 0) {
        return {
          jobs: [],
          live: false,
          error: 'No Schema.org JobPosting JSON-LD blocks or job links found on career page',
        };
      }
      return {
        jobs: scrapedJobs,
        live: true,
        allExternalIds: scrapedJobs.map((j) => j.external_id),
      };
    }

    return { jobs: [], live: false, error: 'Unsupported ATS provider for live polling' };
  } catch (err: any) {
    return { jobs: [], live: false, error: err?.message || 'Network fetch error' };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Probes public Greenhouse, Ashby, and Lever board APIs for a given company slug
 * to auto-discover an authorized ATS endpoint when only a generic website/career URL is known.
 */
export async function probeLiveCompanyAts(
  slug: string
): Promise<{
  atsProvider: 'GREENHOUSE' | 'ASHBY' | 'LEVER' | 'WORKABLE';
  apiUrl: string;
  careerUrl: string;
} | null> {
  const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!cleanSlug) return null;

  const candidates: Array<{
    atsProvider: 'GREENHOUSE' | 'ASHBY' | 'LEVER' | 'WORKABLE';
    apiUrl: string;
    careerUrl: string;
    method?: 'GET' | 'POST';
    body?: string;
    validate: (data: any) => boolean;
  }> = [
    {
      atsProvider: 'GREENHOUSE',
      apiUrl: `https://boards-api.greenhouse.io/v1/boards/${cleanSlug}/jobs`,
      careerUrl: `https://boards.greenhouse.io/${cleanSlug}`,
      validate: (data) => Array.isArray(data?.jobs),
    },
    {
      atsProvider: 'ASHBY',
      apiUrl: `https://api.ashbyhq.com/posting-api/job-board/${cleanSlug}`,
      careerUrl: `https://jobs.ashbyhq.com/${cleanSlug}`,
      validate: (data) => Array.isArray(data?.jobs),
    },
    {
      atsProvider: 'LEVER',
      apiUrl: `https://api.lever.co/v0/postings/${cleanSlug}`,
      careerUrl: `https://jobs.lever.co/${cleanSlug}`,
      validate: (data) => Array.isArray(data),
    },
    {
      atsProvider: 'WORKABLE',
      apiUrl: `https://apply.workable.com/api/v3/accounts/${cleanSlug}/jobs`,
      careerUrl: `https://apply.workable.com/${cleanSlug}`,
      method: 'POST',
      body: JSON.stringify({ query: '', location: [], department: [], worktype: [], remote: [] }),
      validate: (data) => Array.isArray(data?.results),
    },
  ];

  for (const cand of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await safeFetch(
        cand.apiUrl,
        cand.method === 'POST'
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: cand.body,
              signal: controller.signal,
            }
          : { signal: controller.signal }
      );
      if (res.ok) {
        const data = await res.json();
        if (cand.validate(data)) {
          return {
            atsProvider: cand.atsProvider,
            apiUrl: cand.apiUrl,
            careerUrl: cand.careerUrl,
          };
        }
      }
    } catch {
      // Probe miss or timeout — try next candidate
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

