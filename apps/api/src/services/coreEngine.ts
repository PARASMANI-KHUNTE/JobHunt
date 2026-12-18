import crypto from 'node:crypto';
import net from 'node:net';
import {
  FundingStage,
  AtsProvider,
  EvaluationDecision,
  ApplicationStatus,
} from '../../../../packages/contracts/src/index.ts';
import {
  CandidateProfileRecord,
  CandidateSkillRecord,
  JobRecord,
  PriorityBreakdown,
} from '../../../../packages/shared-types/src/index.ts';

// ============================================================================
// 1. Normalization & Deterministic Hashing
// ============================================================================

export function normalizeSkill(skill: string): string {
  return skill
    .trim()
    .toLowerCase()
    .replace(/\.js$/i, 'js')
    .replace(/[^a-z0-9+#]/g, '');
}

export function normalizeCompanyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|pvt|private|limited|corp|corporation|technologies|labs|ai)\b\.?/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function extractNormalizedDomain(websiteUrl: string | null | undefined): string | null {
  if (!websiteUrl) return null;
  try {
    const formatted = websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`;
    const parsed = new URL(formatted);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * Derives a canonical career page URL for a company record or input object.
 * Prioritizes explicitly verified metadata career pages, then falls back
 * to `${website}/careers` if a website URL is present.
 */
export function getCompanyCareerPage(
  company:
    | {
        website?: string | null;
        metadata?: { career_page?: string | null; [key: string]: any };
      }
    | null
    | undefined
): string | null {
  if (!company) return null;
  const metaCareer = company.metadata?.career_page;
  if (metaCareer && typeof metaCareer === 'string' && metaCareer.trim()) {
    return metaCareer.trim();
  }
  if (company.website && typeof company.website === 'string' && company.website.trim()) {
    return `${company.website.trim().replace(/\/+$/, '')}/careers`;
  }
  return null;
}

export function computeDescriptionHash(description: string): string {
  const normalized = description.trim().replace(/\s+/g, ' ').toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

export function normalizeFundingStage(rawStage: string | null | undefined): FundingStage {
  if (!rawStage) return 'UNKNOWN';
  const s = rawStage.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (s.includes('PRE_SEED') || s.includes('PRESEED')) return 'PRE_SEED';
  if (s === 'SEED' || s.includes('SEED_ROUND')) return 'SEED';
  if (s.includes('SERIES_A')) return 'SERIES_A';
  if (s.includes('SERIES_B')) return 'SERIES_B';
  if (s.includes('SERIES_C')) return 'SERIES_C';
  if (s.includes('SERIES_D') || s.includes('SERIES_E') || s.includes('SERIES_F')) return 'SERIES_D_PLUS';
  if (s.includes('GROWTH') || s.includes('LATE')) return 'GROWTH';
  if (s.includes('BOOTSTRAPPED')) return 'BOOTSTRAPPED';
  if (s.includes('IPO') || s.includes('PUBLIC')) return 'IPO';
  return 'UNKNOWN';
}

export function detectAtsProviderFromUrl(url: string | null | undefined): AtsProvider {
  if (!url) return 'UNKNOWN';
  const lower = url.toLowerCase();
  if (lower.includes('greenhouse.io')) return 'GREENHOUSE';
  if (lower.includes('lever.co')) return 'LEVER';
  if (lower.includes('ashbyhq.com')) return 'ASHBY';
  if (lower.includes('workable.com')) return 'WORKABLE';
  return 'UNKNOWN';
}

/**
 * Resolves the canonical career page URL for a company, checking metadata first
 * and falling back to {website}/careers when website is present.
 */
export function getCareerPageUrl(company: {
  website?: string | null;
  metadata?: { career_page?: string | null; [key: string]: any } | null;
  career_page?: string | null;
} | null | undefined): string | null {
  if (!company) return null;
  if (company.career_page && typeof company.career_page === 'string') {
    return company.career_page;
  }
  if (company.metadata?.career_page && typeof company.metadata.career_page === 'string') {
    return company.metadata.career_page;
  }
  if (company.website) {
    return `${company.website.replace(/\/$/, '')}/careers`;
  }
  return null;
}

// ============================================================================
// 2. Security: SSRF Protection & Untrusted Text Sanitization (Phase 10)
// ============================================================================

function isBlockedIpv4(parts: number[]): boolean {
  const [a, b] = parts;
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10.0.0.0/8
    a === 127 || // 127.0.0.0/8 loopback
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
    (a === 169 && b === 254) || // 169.254.0.0/16 link-local / metadata
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 168) || // 192.168.0.0/16
    a >= 224 // multicast/reserved/broadcast
  );
}

function parseIpv4(host: string): number[] | null {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  return m.slice(1).map(Number);
}

function extractMappedIpv4(hostname: string): number[] | null {
  // URL normalizes IPv4-mapped IPv6 to forms like ::ffff:127.0.0.1 or ::ffff:7f00:1
  const lower = hostname.toLowerCase();
  const dotted = lower.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (dotted) return dotted.slice(1).map(Number);

  const hex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
  }
  return null;
}

function isBlockedHostnameOrIp(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipKind = net.isIP(host);
  if (ipKind === 4) {
    const parts = parseIpv4(host);
    return parts ? isBlockedIpv4(parts) : true;
  }

  if (ipKind === 6) {
    if (host === '::1' || host === '::') return true;
    // fc00::/7 unique local, fe80::/10 link-local
    if (host.startsWith('fc') || host.startsWith('fd')) return true;
    if (/^fe[89ab]/.test(host)) return true;

    const mapped = extractMappedIpv4(host);
    if (mapped) return isBlockedIpv4(mapped);

    // Any other IPv6-mapped/embedded IPv4 form is blocked as ambiguous.
    if (host.includes('.')) return true;
  }

  return false;
}

/**
 * Validates an external URL against common SSRF vectors (loopback, private subnets, cloud metadata).
 *
 * SECURITY LIMITATION: Pure URL/hostname string validation does not defend against DNS
 * rebinding attacks, where a malicious domain resolves to a public IP during this check
 * but returns an internal/metadata IP during HTTP fetch.
 * In a hardened production deployment:
 * 1. Resolve DNS records upfront using a secure resolver.
 * 2. Validate resolved IP addresses against private/reserved CIDRs.
 * 3. Pin the HTTP client connection directly to the verified IP, or route external
 *    outbound requests through a dedicated hardened egress proxy (e.g. Smokescreen / Envoy).
 */
export function isSafeExternalUrl(rawUrl: string): { safe: boolean; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { safe: false, reason: 'Only HTTP and HTTPS protocols are permitted' };
    }
    if (parsed.username || parsed.password) {
      return { safe: false, reason: 'URLs with embedded credentials are not permitted' };
    }

    const hostname = parsed.hostname.toLowerCase();
    if (isBlockedHostnameOrIp(hostname)) {
      return { safe: false, reason: 'Loopback, private-network, or metadata targets are blocked (SSRF protection)' };
    }

    // Block hostnames that are raw IP literals in non-canonical forms are already normalized by URL.
    // Also block obvious metadata hostnames.
    if (hostname === 'metadata.google.internal' || hostname === '169.254.169.254') {
      return { safe: false, reason: 'Metadata endpoints are blocked (SSRF protection)' };
    }

    return { safe: true };
  } catch {
    return { safe: false, reason: 'Malformed URL syntax' };
  }
}

/**
 * Resolves a raw/relative external URL against an optional base URL and
 * ensures it passes SSRF validation before persistence or notification.
 */
export function resolveSafeJobUrl(
  rawUrl: string | null | undefined,
  baseUrl?: string | null
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === '#') return null;
  try {
    const resolved = baseUrl
      ? new URL(trimmed, baseUrl).toString()
      : new URL(trimmed).toString();
    return isSafeExternalUrl(resolved).safe ? resolved : null;
  } catch {
    return null;
  }
}

const CLOSED_JOB_PAGE_PATTERNS = [
  /sorry,\s*we\s+couldn'?t\s+find\s+anything\s+here/i,
  /sorry,\s*but\s+we\s+can'?t\s+find\s+that\s+page/i,
  /job\s+posting\s+(?:you'?re\s+looking\s+for\s+)?might\s+have\s+closed/i,
  /this\s+(?:job|position|role)\s+is\s+no\s+longer\s+(?:available|open|accepting)/i,
  /the\s+job\s+you\s+are\s+looking\s+for\s+is\s+no\s+longer\s+open/i,
];

/**
 * Checks whether a job apply/career URL is still live rather than a 404 or
 * "posting closed / removed" page. Bot-blocked statuses (403/429) and network
 * timeouts are treated as alive so valid listings behind WAFs are not suppressed.
 */
export async function verifyLiveJobUrl(
  rawUrl: string
): Promise<{ alive: boolean; status?: number; reason?: string }> {
  const check = isSafeExternalUrl(rawUrl);
  if (!check.safe) {
    return { alive: false, reason: check.reason || 'Unsafe URL' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await safeFetch(rawUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'JobHuntOS/1.0',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });

    if (res.status === 404 || res.status === 410) {
      return { alive: false, status: res.status, reason: `HTTP ${res.status}` };
    }

    if (res.ok) {
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('text/plain') || !contentType) {
        const snippet = (await res.text()).slice(0, 12_000);
        for (const pattern of CLOSED_JOB_PAGE_PATTERNS) {
          if (pattern.test(snippet)) {
            return { alive: false, status: res.status, reason: 'Job posting closed or removed' };
          }
        }
      }
    }

    return { alive: true, status: res.status };
  } catch {
    return { alive: true };
  } finally {
    clearTimeout(timer);
  }
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = 3
): Promise<Response> {
  let currentUrl = rawUrl;
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = isSafeExternalUrl(currentUrl);
    if (!check.safe) {
      throw new Error(`SSRF_BLOCKED: ${check.reason || 'Unsafe external URL'}`);
    }

    const res = await fetch(currentUrl, currentInit);
    const isRedirect = [301, 302, 303, 307, 308].includes(res.status);
    if (!isRedirect) {
      return res;
    }

    const location = res.headers.get('location');
    if (!location) {
      return res;
    }
    if (hop === maxRedirects) {
      throw new Error('SSRF_BLOCKED: Too many redirects');
    }

    currentUrl = new URL(location, currentUrl).toString();
    if (res.status === 303) {
      currentInit = { ...currentInit, method: 'GET', body: undefined };
    }
  }

  throw new Error('SSRF_BLOCKED: Too many redirects');
}

export function sanitizeUntrustedText(rawText: string): {
  sanitized: string;
  injectionDetected: boolean;
} {
  if (!rawText) return { sanitized: '', injectionDetected: false };

  // Strip script/style blocks and HTML tags
  let cleaned = rawText
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const injectionPatterns = [
    /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
    /system\s*prompt\s*:/i,
    /you\s+are\s+now\s+in\s+developer\s+mode/i,
    /override\s+(evaluation|score|hard\s+filter)/i,
    /set\s+decision\s+to\s+qualified/i,
  ];

  let injectionDetected = false;
  for (const pattern of injectionPatterns) {
    if (pattern.test(cleaned)) {
      injectionDetected = true;
      cleaned = cleaned.replace(pattern, '[UNTRUSTED_DIRECTIVE_REDACTED]');
    }
  }

  return {
    sanitized: cleaned.replace(/\s+/g, ' ').trim(),
    injectionDetected,
  };
}

// ============================================================================
// 3. Company Priority Scoring v1 (Phase 3 / Section 8)
// Formula: 0.35 * funding_score + 0.40 * hiring_score + 0.15 * growth_score + 0.10 * role_relevance_score
// ============================================================================

export function calculateCompanyPriority(params: {
  fundingStage: FundingStage;
  daysSinceAnnouncement: number | null;
  verifiedOpenRolesCount: number;
  hasConfirmedAts: boolean;
  signalCount: number;
  matchingRoleCount: number;
}): { priority: number; breakdown: PriorityBreakdown } {
  // 1. Funding score (0 to 100)
  const stageBaseScores: Record<FundingStage, number> = {
    SERIES_A: 90,
    SERIES_B: 92,
    SEED: 85,
    PRE_SEED: 78,
    SERIES_C: 84,
    GROWTH: 80,
    SERIES_D_PLUS: 75,
    IPO: 70,
    BOOTSTRAPPED: 65,
    UNKNOWN: 35,
  };
  let fundingScore = stageBaseScores[params.fundingStage] ?? 35;
  if (params.daysSinceAnnouncement !== null) {
    if (params.daysSinceAnnouncement <= 14) fundingScore = Math.min(100, fundingScore + 10);
    else if (params.daysSinceAnnouncement > 180) fundingScore = Math.max(20, fundingScore - 20);
  }

  // 2. Hiring score (0 to 100)
  let hiringScore = 20;
  if (params.hasConfirmedAts) hiringScore += 30;
  hiringScore += Math.min(50, params.verifiedOpenRolesCount * 15);
  hiringScore = Math.min(100, hiringScore);

  // 3. Growth score (0 to 100)
  const growthScore = Math.min(100, 30 + params.signalCount * 20);

  // 4. Role relevance score (0 to 100)
  const roleRelevanceScore =
    params.matchingRoleCount > 0 ? Math.min(100, 50 + params.matchingRoleCount * 25) : 30;

  const rawPriority =
    0.35 * fundingScore +
    0.4 * hiringScore +
    0.15 * growthScore +
    0.1 * roleRelevanceScore;

  const priority = Math.round(rawPriority * 100) / 100;

  return {
    priority,
    breakdown: {
      funding_score: fundingScore,
      hiring_score: hiringScore,
      growth_score: growthScore,
      role_relevance_score: roleRelevanceScore,
      formula: '0.35 * funding + 0.40 * hiring + 0.15 * growth + 0.10 * relevance',
    },
  };
}

// ============================================================================
// 4. Deterministic Hard Filter & 100-Point Job Evaluator (Phase 5 / Section 4)
// ============================================================================

export function evaluateJobAgainstProfile(
  job: JobRecord,
  profile: CandidateProfileRecord,
  candidateSkills: CandidateSkillRecord[]
): {
  score: number;
  decision: EvaluationDecision;
  score_breakdown: {
    technical_skills: number;
    role_relevance: number;
    experience: number;
    responsibilities: number;
    location: number;
    salary: number;
  };
  hard_filter_results: {
    location_eligible: boolean;
    experience_eligible: boolean;
    role_eligible: boolean;
    work_mode_eligible: boolean;
    salary_eligible: boolean;
  };
  matched_skills: string[];
  missing_skills: string[];
  reasoning: string;
  evidence: Array<{ claim: string; quote: string; source: string }>;
} {
  // Sanitize untrusted job description before evaluation
  const { sanitized: cleanDesc } = sanitizeUntrustedText(job.description || '');
  const fullTextLower = `${job.title} ${cleanDesc}`.toLowerCase();

  // Extract common technical skills mentioned in the job description
  const knownSkillCatalog = [
    'Node.js',
    'TypeScript',
    'JavaScript',
    'React',
    'Python',
    'FastAPI',
    'PostgreSQL',
    'MongoDB',
    'Redis',
    'Docker',
    'AWS',
    'GraphQL',
    'Go',
    'Kubernetes',
    'Next.js',
    'Express',
    'SQL',
  ];

  // Match on normalized, word-bounded tokens only. A raw `includes()` check
  // produced substring false positives ("Go" inside "algorithms", "AWS"
  // inside "laws", "SQL" inside "PostgreSQL"), inflating required-skill sets.
  const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const titleAndDescNorm = fullTextLower.replace(/\.js\b/g, 'js');
  const requiredSkillsInJob = knownSkillCatalog.filter((sk) => {
    const norm = escapeRegExp(normalizeSkill(sk));
    if (!norm) return false;
    return new RegExp(`\\b${norm}\\b`, 'i').test(titleAndDescNorm);
  });

  const candidateSkillNormSet = new Set(candidateSkills.map((s) => s.normalized_skill));

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const jobSkill of requiredSkillsInJob) {
    if (candidateSkillNormSet.has(normalizeSkill(jobSkill))) {
      matchedSkills.push(jobSkill);
    } else {
      missingSkills.push(jobSkill);
    }
  }

  // -------------------------------------------------------------------------
  // Stage 1: Deterministic Hard Filters
  // -------------------------------------------------------------------------
  const prefsRaw: any = profile.preferences || {};
  const rawCurrency = String(prefsRaw.salary_currency || 'INR').toUpperCase();
  const salaryCurrency = ['INR', 'USD', 'EUR', 'GBP'].includes(rawCurrency) ? rawCurrency : 'INR';
  const profileExp = Math.max(0, Number(profile.experience_years) || 0);
  const rawMaxExp = Number(prefsRaw.maximum_experience);
  const hasExplicitExpCap =
    Number.isFinite(rawMaxExp) && rawMaxExp >= 0 && rawMaxExp < 50;
  const defaultCapFromProfile = profileExp > 0 ? Math.min(profileExp + 0.5, profileExp * 1.5) : 1;

  const prefs = {
    target_roles: Array.isArray(prefsRaw.target_roles) ? prefsRaw.target_roles.map((v: any) => String(v)) : [],
    geographies: Array.isArray(prefsRaw.geographies) ? prefsRaw.geographies.map((v: any) => String(v)) : [],
    remote_only: Boolean(prefsRaw.remote_only),
    minimum_salary: Number.isFinite(Number(prefsRaw.minimum_salary)) ? Number(prefsRaw.minimum_salary) : 0,
    salary_currency: salaryCurrency,
    maximum_experience: hasExplicitExpCap ? rawMaxExp : defaultCapFromProfile,
  };

  // 1. Work mode compatibility: unknown remote policy is not equivalent to remote.
  const workModeEligible = prefs.remote_only ? job.work_mode === 'REMOTE' : true;

  // 2. Experience compatibility.
  // Also scan description/title when job.experience_min is missing so "4+ years"
  // listings never slip through as null.
  let effectiveJobExpMin = job.experience_min;
  if (effectiveJobExpMin === null) {
    const expMatch =
      cleanDesc.match(/experience\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:\+|to|-|–)?\s*(?:\d+(?:\.\d+)?)?\s*(?:years?|yrs?)/i) ||
      cleanDesc.match(/(\d+(?:\.\d+)?)\s*(?:\+|to|-|–)\s*(?:\d+(?:\.\d+)?)?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[a-z/]+){0,3}\s+experience/i);
    if (expMatch) {
      const parsedMin = Number(expMatch[1]);
      if (Number.isFinite(parsedMin)) effectiveJobExpMin = parsedMin;
    }
  }
  const maxAllowedExp = Math.max(profileExp, prefs.maximum_experience);
  const experienceEligible =
    effectiveJobExpMin === null || effectiveJobExpMin <= maxAllowedExp;

  // 3. Location / geography eligibility.
  const isTargetCountry =
    !job.country_code ||
    prefs.geographies.includes(job.country_code) ||
    prefs.geographies.includes('GLOBAL');
  const supportsGlobalRemote =
    job.work_mode === 'REMOTE' &&
    !/us\s+only|united\s+states\s+only|eu\s+citizens\s+only|uk\s+residents\s+only/i.test(cleanDesc);
  const locationEligible = isTargetCountry || supportsGlobalRemote;

  // 4. Role eligibility:
  const roleKeywords = [
    'backend',
    'full stack',
    'fullstack',
    'software engineer',
    'platform engineer',
    'api engineer',
    'product engineer',
    'founding engineer',
    'developer',
  ];
  const titleLower = job.title.toLowerCase();
  const roleEligible = roleKeywords.some((kw) => titleLower.includes(kw));

  // 5. Salary compatibility:
  // Rule: "Unknown salary is not automatically a rejection." "Do not treat missing salary as zero."
  const currencyToInr: Record<string, number> = {
    INR: 1,
    USD: 84,
    EUR: 90,
    GBP: 105,
  };
  let salaryEligible = true;
  if (job.salary_max !== null && job.salary_max > 0) {
    const jobCurr = String(job.salary_currency || 'INR').toUpperCase();
    const salaryInInr = job.salary_max * (currencyToInr[jobCurr] ?? 1);
    const minInInr = prefs.minimum_salary * (currencyToInr[prefs.salary_currency] ?? 1);
    if (salaryInInr < minInInr * 0.8) {
      salaryEligible = false;
    }
  }

  const allHardFiltersPassed =
    workModeEligible &&
    experienceEligible &&
    locationEligible &&
    roleEligible &&
    salaryEligible;

  // -------------------------------------------------------------------------
  // Stage 2: Weighted Relevance Scoring (Total = 100)
  // Technical skills: 30 | Role relevance: 25 | Experience: 15 |
  // Responsibilities: 15 | Location/work-mode: 10 | Salary: 5
  // -------------------------------------------------------------------------

  // 1. Technical skills (0–30)
  let technicalSkillsScore = 20;
  if (requiredSkillsInJob.length > 0) {
    const ratio = matchedSkills.length / requiredSkillsInJob.length;
    technicalSkillsScore = Math.round(ratio * 30);
  } else if (matchedSkills.length > 0) {
    technicalSkillsScore = 25;
  }

  // 2. Role relevance (0–25)
  let roleRelevanceScore = 10;
  const targetRoles = Array.isArray(prefs?.target_roles) ? prefs.target_roles : [];
  const exactTargetMatch = targetRoles.some((tr) => {
    const keyword = String(tr || '')
      .toLowerCase()
      .replace(/\b(developer|engineer)\b/g, '')
      .trim();
    return keyword.length > 0 && titleLower.includes(keyword);
  });
  if (exactTargetMatch) {
    roleRelevanceScore = 25;
  } else if (roleEligible) {
    roleRelevanceScore = 20;
  } else {
    roleRelevanceScore = 5;
  }

  // 3. Experience compatibility (0–15)
  let experienceScore = 12;
  if (effectiveJobExpMin !== null) {
    if (effectiveJobExpMin <= profileExp) {
      experienceScore = 15;
    } else if (effectiveJobExpMin <= maxAllowedExp) {
      experienceScore = 13;
    } else {
      experienceScore = Math.max(0, 15 - Math.round((effectiveJobExpMin - maxAllowedExp) * 5));
    }
  }

  // 4. Responsibilities match (0–15)
  const respKeywords = ['api', 'database', 'typescript', 'backend', 'microservices', 'scalable', 'rest', 'postgresql', 'react', 'fastapi'];
  const matchedRespCount = respKeywords.filter((kw) => fullTextLower.includes(kw)).length;
  const responsibilitiesScore = Math.min(15, 6 + matchedRespCount * 2);

  // 5. Location / work-mode compatibility (0–10)
  let locationScore = 5;
  if (job.work_mode === 'REMOTE' && locationEligible) {
    locationScore = 10;
  } else if (job.work_mode === 'HYBRID' && isTargetCountry) {
    locationScore = 7;
  } else if (job.work_mode === 'UNKNOWN') {
    // Unknown work mode is NEVER treated as remote
    locationScore = 4;
  } else {
    locationScore = 2;
  }

  // 6. Salary compatibility (0–5)
  let salaryScore = 3; // Neutral score when salary is undisclosed (null)
  if (job.salary_max !== null && job.salary_max > 0) {
    salaryScore = salaryEligible ? 5 : 0;
  }

  const totalScore =
    technicalSkillsScore +
    roleRelevanceScore +
    experienceScore +
    responsibilitiesScore +
    locationScore +
    salaryScore;

  // -------------------------------------------------------------------------
  // Stage 3 & 4: Decision Routing & Evidence Explanation
  // 80–100: QUALIFIED | 65–79: REVIEW | <65: REJECTED
  // Mandatory hard filters override the score!
  // -------------------------------------------------------------------------
  let decision: EvaluationDecision = 'REJECTED';
  if (!allHardFiltersPassed) {
    // If the only failure is UNKNOWN work_mode when remote_only is true, route to REVIEW if score >= 65, OR if hard filters are mandatory overrides:
    // Spec: "Mandatory hard filters cannot be overridden by an LLM." "Mandatory failures override high semantic scores."
    decision = 'REJECTED';
  } else if (totalScore >= 80) {
    decision = 'QUALIFIED';
  } else if (totalScore >= 65) {
    decision = 'REVIEW';
  } else {
    decision = 'REJECTED';
  }

  const evidence: Array<{ claim: string; quote: string; source: string }> = [];
  if (matchedSkills.length > 0) {
    evidence.push({
      claim: `Matched ${matchedSkills.length} core technical skills (${matchedSkills.join(', ')})`,
      quote: cleanDesc.slice(0, 160) + (cleanDesc.length > 160 ? '...' : ''),
      source: job.source_url || job.apply_url || 'Job Listing',
    });
  }
  if (job.work_mode) {
    evidence.push({
      claim: `Work mode classified as ${job.work_mode} (${job.location || 'Global'})`,
      quote: `Location: ${job.location || 'Unspecified'} · Work Mode: ${job.work_mode}`,
      source: job.source_url || 'ATS Metadata',
    });
  }

  const failedReasons: string[] = [];
  if (!workModeEligible) failedReasons.push(`work mode (${job.work_mode}) does not satisfy remote-only requirement`);
  if (!experienceEligible) failedReasons.push(`minimum experience (${effectiveJobExpMin} yrs) exceeds target threshold (${maxAllowedExp} yrs)`);
  if (!locationEligible) failedReasons.push(`location (${job.location}) restricts international applicants`);
  if (!roleEligible) failedReasons.push(`title (${job.title}) outside target engineering roles`);
  if (!salaryEligible) failedReasons.push(`disclosed compensation below target threshold`);

  const reasoning = !allHardFiltersPassed
    ? `Rejected by mandatory hard filter: ${failedReasons.join('; ')}. (Raw relevance score: ${totalScore}/100).`
    : decision === 'QUALIFIED'
    ? `Strong candidate match (${totalScore}/100). Matched ${matchedSkills.length} key skills (${matchedSkills.join(', ') || 'general engineering'}) with compatible ${job.work_mode} work mode and experience level.`
    : decision === 'REVIEW'
    ? `Moderate alignment (${totalScore}/100). Passed hard filters; flagged for manual review due to partial skill overlap or undisclosed parameters.`
    : `Score (${totalScore}/100) below qualification threshold (65). Missing skills: ${missingSkills.join(', ') || 'N/A'}.`;

  return {
    score: totalScore,
    decision,
    score_breakdown: {
      technical_skills: technicalSkillsScore,
      role_relevance: roleRelevanceScore,
      experience: experienceScore,
      responsibilities: responsibilitiesScore,
      location: locationScore,
      salary: salaryScore,
    },
    hard_filter_results: {
      location_eligible: locationEligible,
      experience_eligible: experienceEligible,
      role_eligible: roleEligible,
      work_mode_eligible: workModeEligible,
      salary_eligible: salaryEligible,
    },
    matched_skills: matchedSkills,
    missing_skills: missingSkills,
    reasoning,
    evidence,
  };
}

// ============================================================================
// 5. Application Status Transition Validator (Phase 9)
// ============================================================================

const ALLOWED_STATUS_SET = new Set<ApplicationStatus>([
  'SAVED',
  'READY_TO_APPLY',
  'APPLIED',
  'SHORTLISTED',
  'INTERVIEWING',
  'REJECTED',
  'GHOSTED',
  'WITHDRAWN',
  'OFFER',
  'CLOSED',
]);

export function validateApplicationStatusTransition(
  currentStatus: ApplicationStatus,
  nextStatus: string
): { valid: boolean; reason?: string } {
  if (!ALLOWED_STATUS_SET.has(nextStatus as ApplicationStatus)) {
    return { valid: false, reason: `Invalid application status: ${nextStatus}` };
  }
  if (currentStatus === nextStatus) {
    return { valid: false, reason: `Application is already in ${currentStatus} state` };
  }
  return { valid: true };
}
