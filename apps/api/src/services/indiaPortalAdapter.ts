import crypto from 'node:crypto';
import type {
  CandidateProfileRecord,
  CandidateSkillRecord,
} from '../../../../packages/shared-types/src/index.ts';
import {
  isSafeExternalUrl,
  resolveSafeJobUrl,
  safeFetch,
  sanitizeUntrustedText,
} from './coreEngine.ts';

export type PortalGroup =
  | 'GOVT_AGGREGATOR'
  | 'GOVT_OFFICIAL'
  | 'PRIVATE_TECH'
  | 'PRIVATE_GENERAL';

export type PortalFetchMode = 'LIVE_FEED' | 'DIRECT_SEARCH';

export interface PortalDirectoryEntry {
  id: string;
  name: string;
  domain: string;
  group: PortalGroup;
  fetch_mode: PortalFetchMode;
  base_url: string;
  search_url: string;
  highlights: string;
  safety_note: string;
}

export type PortalCategory =
  | 'CENTRAL_GOVT'
  | 'STATE_GOVT'
  | 'BANKING'
  | 'RAILWAY'
  | 'DEFENCE'
  | 'PSU'
  | 'TECH_STARTUP'
  | 'GENERAL';

export type EligibilityStatus = 'ELIGIBLE' | 'CHECK_ELIGIBILITY' | 'NOT_ELIGIBLE';

export interface PortalEligibilityResult {
  status: EligibilityStatus;
  score: number;
  required_qualifications: string[];
  age_limit: string | null;
  last_date: string | null;
  vacancies: number | null;
  official_domain: string | null;
  matched_criteria: string[];
  unmet_criteria: string[];
  summary: string;
}

export interface PortalNotificationItem {
  id: string;
  portal_id: string;
  portal_name: string;
  portal_group: PortalGroup;
  category: PortalCategory;
  title: string;
  description: string;
  url: string;
  official_domain: string | null;
  published_at: string | null;
  last_date: string | null;
  vacancies: number | null;
  age_limit: string | null;
  required_qualifications: string[];
  is_official_portal: boolean;
  eligibility: PortalEligibilityResult;
  fetched_at: string;
}

function buildQuerySlug(query: string): string {
  return encodeURIComponent(query.trim() || 'software engineer');
}

function buildHyphenSlug(query: string): string {
  return (query.trim() || 'software engineer')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Canonical directory of Indian Government and Private Job Portals, generating
 * profile-tailored search URLs and flagging aggregator vs official `.gov.in` provenance.
 */
export function getPortalDirectory(profile?: CandidateProfileRecord | null): PortalDirectoryEntry[] {
  const roleQuery =
    profile?.preferences?.target_roles?.[0] || profile?.headline || 'software engineer';
  const q = buildQuerySlug(roleQuery);
  const hyphen = buildHyphenSlug(roleQuery);

  return [
    // Government Aggregators
    {
      id: 'freejobalert',
      name: 'FreeJobAlert',
      domain: 'freejobalert.com',
      group: 'GOVT_AGGREGATOR',
      fetch_mode: 'LIVE_FEED',
      base_url: 'https://www.freejobalert.com/',
      search_url: 'https://www.freejobalert.com/latest-notifications/',
      highlights: 'Daily Central/State govt, Bank, Railway, PSU, Police, Defence, admit cards & results.',
      safety_note: 'Aggregator only — verify official PDF and apply only on the linked .gov.in / .ac.in / .nic.in portal.',
    },
    {
      id: 'sarkariresult',
      name: 'Sarkari Result',
      domain: 'sarkariresult.com',
      group: 'GOVT_AGGREGATOR',
      fetch_mode: 'LIVE_FEED',
      base_url: 'https://www.sarkariresult.com/',
      search_url: 'https://www.sarkariresult.com/latestjob/',
      highlights: 'Fast tracker for online application forms, admit cards, and exam results.',
      safety_note: 'Watch out for clone domains — verify exact domain sarkariresult.com and apply only on official govt sites.',
    },
    {
      id: 'indgovtjobs',
      name: 'IndGovtJobs',
      domain: 'indgovtjobs.net',
      group: 'GOVT_AGGREGATOR',
      fetch_mode: 'LIVE_FEED',
      base_url: 'https://www.indgovtjobs.net/',
      search_url: 'https://www.indgovtjobs.net/category/central-government-jobs/',
      highlights: 'Categorized Central, State, Banking, Railway, and weekly Employment News roundups.',
      safety_note: 'Aggregator only — cross-check notification number and apply only on official portals.',
    },

    // Official Government Portals
    {
      id: 'employmentnews',
      name: 'Employment News',
      domain: 'employmentnews.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://employmentnews.gov.in/',
      search_url: 'https://employmentnews.gov.in/',
      highlights: 'Official weekly Govt of India publication for Central, State, PSU, and autonomous-body vacancies.',
      safety_note: 'Official .gov.in portal.',
    },
    {
      id: 'ncs',
      name: 'National Career Service (NCS)',
      domain: 'ncs.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.ncs.gov.in/',
      search_url: 'https://www.ncs.gov.in/Pages/Search.aspx',
      highlights: 'Official Govt portal listing public-sector recruitment, private postings, and job fairs.',
      safety_note: 'Official .gov.in portal.',
    },
    {
      id: 'upsc',
      name: 'UPSC',
      domain: 'upsc.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'LIVE_FEED',
      base_url: 'https://upsc.gov.in/',
      search_url: 'https://upsc.gov.in/whats-new',
      highlights: 'Civil Services, Engineering Services (IES), CDS, NDA, and Central Group-A recruitments.',
      safety_note: 'Official .gov.in portal. Apply via upsconline.nic.in.',
    },
    {
      id: 'ssc',
      name: 'SSC',
      domain: 'ssc.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://ssc.gov.in/',
      search_url: 'https://ssc.gov.in/',
      highlights: 'Staff Selection Commission (CGL, CHSL, JE, MTS, Stenographer, Selection Posts).',
      safety_note: 'Official .gov.in portal.',
    },
    {
      id: 'ibps',
      name: 'IBPS',
      domain: 'ibps.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.ibps.in/',
      search_url: 'https://www.ibps.in/',
      highlights: 'Public-sector bank PO, Clerk, SO (IT Officer), and RRB recruitment.',
      safety_note: 'Official IBPS portal.',
    },
    {
      id: 'indianrailways',
      name: 'Indian Railways / RRBs',
      domain: 'indianrailways.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://indianrailways.gov.in/',
      search_url: 'https://indianrailways.gov.in/railwayboard/view_section.jsp?lang=0&id=0,7,1281',
      highlights: 'RRB NTPC, JE, ALP, Technician, and Group-D recruitment notices.',
      safety_note: 'Official .gov.in portal.',
    },
    {
      id: 'afcat',
      name: 'AFCAT (IAF)',
      domain: 'afcat.cdac.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://afcat.cdac.in/',
      search_url: 'https://afcat.cdac.in/AFCAT/',
      highlights: 'Air Force Common Admission Test (Flying, Ground Duty Technical & Non-Technical).',
      safety_note: 'Official C-DAC / IAF portal.',
    },
    {
      id: 'indianarmy',
      name: 'Join Indian Army',
      domain: 'joinindianarmy.nic.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://joinindianarmy.nic.in/',
      search_url: 'https://joinindianarmy.nic.in/',
      highlights: 'TGC, SSC Tech, TES, CDS/OTA, and Agniveer recruitment notices.',
      safety_note: 'Official .nic.in portal.',
    },
    {
      id: 'indiannavy',
      name: 'Join Indian Navy',
      domain: 'joinindiannavy.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.joinindiannavy.gov.in/',
      search_url: 'https://www.joinindiannavy.gov.in/en/page/current-openings.html',
      highlights: '10+2 B.Tech Cadet Entry, SSC IT/Executive/Technical Officer entries.',
      safety_note: 'Official .gov.in portal.',
    },
    {
      id: 'indianairforce',
      name: 'Indian Air Force',
      domain: 'indianairforce.nic.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://indianairforce.nic.in/',
      search_url: 'https://indianairforce.nic.in/',
      highlights: 'Official Indian Air Force recruitment notifications and updates.',
      safety_note: 'Official .nic.in portal.',
    },
    {
      id: 'cgvyapam',
      name: 'CGSSB / CG Vyapam',
      domain: 'vyapamcg.cgstate.gov.in',
      group: 'GOVT_OFFICIAL',
      fetch_mode: 'LIVE_FEED',
      base_url: 'https://vyapamcg.cgstate.gov.in/',
      search_url: 'https://vyapamprofile.cgstate.gov.in/',
      highlights: 'Chhattisgarh State recruitment exams, CGSSB (cgssb.cgstate.gov.in), and Vyapam notifications.',
      safety_note: 'Official Chhattisgarh state .gov.in portal.',
    },

    // Private Tech, Startups & Freshers
    {
      id: 'cutshort',
      name: 'Cutshort',
      domain: 'cutshort.io',
      group: 'PRIVATE_TECH',
      fetch_mode: 'LIVE_FEED',
      base_url: 'https://cutshort.io/',
      search_url: `https://cutshort.io/jobs/${hyphen}-jobs`,
      highlights: 'AI-matched tech & startup hiring with upfront INR salary bands and direct hiring-team invites.',
      safety_note: 'Curated tech platform — verify company career page before sharing sensitive documents.',
    },
    {
      id: 'wellfound',
      name: 'Wellfound',
      domain: 'wellfound.com',
      group: 'PRIVATE_TECH',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://wellfound.com/',
      search_url: `https://wellfound.com/jobs?q=${q}`,
      highlights: 'Startup & tech roles (including remote-India) showing salary and equity bands upfront.',
      safety_note: 'Protected by anti-bot challenge — open directly in your browser.',
    },
    {
      id: 'instahyre',
      name: 'Instahyre',
      domain: 'instahyre.com',
      group: 'PRIVATE_TECH',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.instahyre.com/',
      search_url: 'https://www.instahyre.com/search-jobs/',
      highlights: 'Curated tech-only hiring platform built to avoid mass-application noise.',
      safety_note: 'Protected by anti-bot challenge — open directly in your browser.',
    },
    {
      id: 'hirist',
      name: 'Hirist',
      domain: 'hirist.tech',
      group: 'PRIVATE_TECH',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.hirist.tech/',
      search_url: `https://www.hirist.tech/k/${hyphen}-jobs.html`,
      highlights: 'Tech-only curated engineering, data, and product roles.',
      safety_note: 'Client-rendered SPA — open directly in your browser.',
    },
    {
      id: 'unstop',
      name: 'Unstop',
      domain: 'unstop.com',
      group: 'PRIVATE_TECH',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://unstop.com/',
      search_url: `https://unstop.com/jobs?search=${q}`,
      highlights: 'Fresher jobs, internships, hackathons, and campus/off-campus hiring challenges.',
      safety_note: 'API auth/anti-bot gated — open directly in your browser.',
    },
    {
      id: 'internshala',
      name: 'Internshala',
      domain: 'internshala.com',
      group: 'PRIVATE_TECH',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://internshala.com/',
      search_url: `https://internshala.com/jobs/${hyphen}-jobs/`,
      highlights: 'Fresher jobs and internships across tech and product teams in India.',
      safety_note: 'Protected by anti-bot challenge — open directly in your browser.',
    },

    // Private General & Corporate
    {
      id: 'naukri',
      name: 'Naukri',
      domain: 'naukri.com',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.naukri.com/',
      search_url: `https://www.naukri.com/${hyphen}-jobs`,
      highlights: 'Largest active recruiter database in India across IT, corporate, and PSU roles.',
      safety_note: 'Never pay recruitment fees; pair applications with direct recruiter outreach.',
    },
    {
      id: 'linkedin',
      name: 'LinkedIn',
      domain: 'linkedin.com',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.linkedin.com/jobs/',
      search_url: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=India`,
      highlights: 'Best used for finding hiring managers and direct recruiter outreach alongside applications.',
      safety_note: 'Login required — avoid cold Easy Apply alone; follow up with direct outreach.',
    },
    {
      id: 'indeed_in',
      name: 'Indeed India',
      domain: 'in.indeed.com',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://in.indeed.com/',
      search_url: `https://in.indeed.com/jobs?q=${q}&l=India`,
      highlights: 'High-volume aggregator pulling from company career pages; apply within 24h with JD keywords.',
      safety_note: 'Verify listing on the company career page before applying.',
    },
    {
      id: 'foundit',
      name: 'Foundit (Monster India)',
      domain: 'foundit.in',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.foundit.in/',
      search_url: `https://www.foundit.in/srp/results?query=${q}`,
      highlights: 'Mid-to-entry corporate and IT listings across India.',
      safety_note: 'Never pay any fee on job listings.',
    },
    {
      id: 'shine',
      name: 'Shine',
      domain: 'shine.com',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.shine.com/',
      search_url: `https://www.shine.com/job-search/${hyphen}-jobs`,
      highlights: 'General corporate and entry-to-mid roles.',
      safety_note: 'Never pay any fee on job listings.',
    },
    {
      id: 'iimjobs',
      name: 'IIMJobs',
      domain: 'iimjobs.com',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://www.iimjobs.com/',
      search_url: `https://www.iimjobs.com/search/${hyphen}-jobs.html`,
      highlights: 'Senior tech-management, product, consulting, and MBA-focused roles.',
      safety_note: 'Curated senior/management board.',
    },
    {
      id: 'apna',
      name: 'Apna',
      domain: 'apna.co',
      group: 'PRIVATE_GENERAL',
      fetch_mode: 'DIRECT_SEARCH',
      base_url: 'https://apna.co/',
      search_url: `https://apna.co/jobs?text=${q}`,
      highlights: 'Frontline, operations, non-tech, and Tier-2/3 local hiring across India.',
      safety_note: 'Never pay any fee on job listings.',
    },
  ];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\bopen_in_new\b/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m?.[1] ? decodeXmlEntities(m[1]) : '';
}

function inferPortalCategory(text: string): PortalCategory {
  const lower = text.toLowerCase();
  if (/\b(army|navy|air\s*force|afcat|cds|nda|agniveer|defence|bsf|crpf|cisf)\b/.test(lower)) {
    return 'DEFENCE';
  }
  if (/\b(rrb|railway|irctc|metro\s+rail)\b/.test(lower)) {
    return 'RAILWAY';
  }
  if (/\b(ibps|sbi|rbi|nabard|bank|banking|po|clerk)\b/.test(lower)) {
    return 'BANKING';
  }
  if (/\b(psu|ongc|bhel|ntpc|gail|iocl|drdo|isro|barc|bel|hal)\b/.test(lower)) {
    return 'PSU';
  }
  if (/\b(cg\s*vyapam|cgssb|chhattisgarh|psc|state\s+govt|hprca|up\s+police|haryana|goa\s+ssc)\b/.test(lower)) {
    return 'STATE_GOVT';
  }
  if (/\b(upsc|ssc|icar|central|ministry|university|professor|assistant)\b/.test(lower)) {
    return 'CENTRAL_GOVT';
  }
  return 'GENERAL';
}

const QUALIFICATION_RULES: Array<{ code: string; label: string; pattern: RegExp }> = [
  { code: 'PHD_NET', label: 'PhD / UGC-NET', pattern: /\b(ph\.?\s*d|doctorate|ugc[\s-]*net|csir[\s-]*net|professor)\b/i },
  { code: 'MEDICAL', label: 'MBBS / MD / Medical', pattern: /\b(mbbs|md\/ms|bams|bhms|bds|nursing|staff\s+nurse)\b/i },
  { code: 'LAW', label: 'LLB / Law Degree', pattern: /\b(ll\.?b|ll\.?m|advocate|judicial|legal\s+officer)\b/i },
  { code: 'POST_GRADUATE', label: 'Post Graduate (M.Tech / MCA / M.Sc / PG)', pattern: /\b(post\s*graduate|master'?s|m\.?\s*tech|m\.?\s*e\b|mca|m\.?\s*sc|m\.?\s*com|m\.?\s*a\b)\b/i },
  { code: 'MBA', label: 'MBA / PGDM', pattern: /\b(mba|pgdm)\b/i },
  { code: 'BTECH_BE', label: 'B.Tech / B.E. / Engineering', pattern: /\b(b\.?\s*tech|b\.?\s*e\b|bachelor\s+of\s+(?:engineering|technology)|engineering\s+graduate)\b/i },
  { code: 'GRADUATE', label: 'Any Graduate / Bachelor Degree', pattern: /\b(graduate|graduation|bachelor|any\s+degree|b\.?\s*sc|b\.?\s*com|b\.?\s*a\b|bca)\b/i },
  { code: 'DIPLOMA', label: 'Diploma / Polytechnic', pattern: /\b(diploma|polytechnic)\b/i },
  { code: 'ITI', label: 'ITI / Trade Certificate', pattern: /\b(i\.?t\.?i\.?|ncvt|scvt|apprentice)\b/i },
  { code: '12TH', label: '12th / 10+2 Intermediate', pattern: /\b(12th|10\+2|intermediate|hsc|higher\s+secondary)\b/i },
  { code: '10TH', label: '10th / Matriculation', pattern: /\b(10th|matric|ssc\s+pass)\b/i },
];

export function extractNotificationMetadata(title: string, description: string): {
  required_qualifications: string[];
  qualification_codes: string[];
  age_limit: string | null;
  last_date: string | null;
  vacancies: number | null;
  official_domain: string | null;
} {
  const combined = `${title} ${description}`;

  const matchedRules = QUALIFICATION_RULES.filter((r) => r.pattern.test(combined));
  const required_qualifications = matchedRules.map((r) => r.label);
  const qualification_codes = matchedRules.map((r) => r.code);

  const lastDateMatch =
    combined.match(/last\s+date\s*[:\-]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i) ||
    combined.match(/\bto\s+(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/i);
  const last_date = lastDateMatch?.[1]?.trim() || null;

  const ageMatch = combined.match(
    /(?:age\s*limit\s*[:\-]?\s*)?(\d{2}\s*(?:to|-|–)\s*\d{2}\s*years?|(?:max(?:imum)?|up\s*to)\s*\d{2}\s*years?)/i
  );
  const age_limit = ageMatch?.[1]?.trim() || null;

  const vacMatch = combined.match(/\b(\d{1,6})\s+(?:posts?|vacanc(?:y|ies)|openings?|seats?)\b/i);
  const vacancies = vacMatch ? Number(vacMatch[1]) : null;

  const domainMatch = combined.match(
    /\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:gov\.in|nic\.in|ac\.in|edu\.in|org\.in|in))\b/i
  );
  const official_domain = domainMatch?.[1]?.toLowerCase() || null;

  return {
    required_qualifications,
    qualification_codes,
    age_limit,
    last_date,
    vacancies: Number.isFinite(vacancies) ? vacancies : null,
    official_domain,
  };
}

function getCandidateQualifications(profile?: CandidateProfileRecord | null): {
  known: boolean;
  codes: Set<string>;
} {
  if (!profile) return { known: false, codes: new Set() };
  const eduText = (profile.education || [])
    .map((e) => `${e.degree || ''} ${e.field_of_study || ''} ${e.institution || ''}`)
    .join(' ');
  const combined = `${eduText} ${profile.headline || ''} ${profile.summary || ''} ${profile.resume_text || ''}`;

  const codes = new Set<string>();
  if (/\b(ph\.?\s*d|doctorate|ugc[\s-]*net)\b/i.test(combined)) {
    codes.add('PHD_NET');
    codes.add('POST_GRADUATE');
    codes.add('GRADUATE');
  }
  if (/\b(m\.?\s*tech|m\.?\s*e\b|mca|m\.?\s*sc|master|post\s*graduate)\b/i.test(combined)) {
    codes.add('POST_GRADUATE');
    codes.add('GRADUATE');
  }
  if (/\b(mba|pgdm)\b/i.test(combined)) {
    codes.add('MBA');
    codes.add('POST_GRADUATE');
    codes.add('GRADUATE');
  }
  if (/\b(b\.?\s*tech|b\.?\s*e\b|bachelor\s+of\s+(?:engineering|technology))\b/i.test(combined)) {
    codes.add('BTECH_BE');
    codes.add('GRADUATE');
    codes.add('12TH');
    codes.add('10TH');
  }
  if (/\b(b\.?\s*sc|b\.?\s*com|b\.?\s*a\b|bca|bachelor|graduate)\b/i.test(combined)) {
    codes.add('GRADUATE');
    codes.add('12TH');
    codes.add('10TH');
  }
  if (/\b(diploma|polytechnic)\b/i.test(combined)) {
    codes.add('DIPLOMA');
    codes.add('10TH');
  }
  if (/\b(12th|10\+2|intermediate)\b/i.test(combined)) {
    codes.add('12TH');
    codes.add('10TH');
  }

  return { known: codes.size > 0, codes };
}

/**
 * Evaluates a discovered government/private portal notification against the candidate's
 * education, experience, target roles, and technical skills.
 */
export function evaluatePortalNotificationEligibility(
  item: { title: string; description: string; category?: PortalCategory },
  profile?: CandidateProfileRecord | null,
  candidateSkills: CandidateSkillRecord[] = []
): PortalEligibilityResult {
  const meta = extractNotificationMetadata(item.title, item.description);
  const candEdu = getCandidateQualifications(profile);
  const textLower = `${item.title} ${item.description}`.toLowerCase();

  const matchedCriteria: string[] = [];
  const unmetCriteria: string[] = [];

  // 1. Qualification gate
  if (meta.qualification_codes.length > 0) {
    if (!candEdu.known) {
      unmetCriteria.push(
        `Education not set on profile (notification mentions: ${meta.required_qualifications.join(', ')})`
      );
    } else {
      const hasAnyMatch = meta.qualification_codes.some((code) => candEdu.codes.has(code));
      if (hasAnyMatch) {
        matchedCriteria.push(
          `Education aligns (${meta.required_qualifications.join(', ')})`
        );
      } else {
        unmetCriteria.push(
          `Requires ${meta.required_qualifications.join(' / ')} — not found in profile education`
        );
      }
    }
  } else {
    matchedCriteria.push('No hard degree restriction stated in summary (verify official PDF)');
  }

  // 2. Experience gate (if notification states min years)
  const expMatch = textLower.match(/(\d+)\s*\+?\s*years?\s+(?:of\s+)?experience/i);
  if (expMatch && profile) {
    const reqYears = Number(expMatch[1]);
    if (Number.isFinite(reqYears)) {
      if (profile.experience_years >= reqYears) {
        matchedCriteria.push(`Experience (${profile.experience_years}y) meets ${reqYears}y requirement`);
      } else {
        unmetCriteria.push(`Requires ${reqYears}+ years experience (profile: ${profile.experience_years}y)`);
      }
    }
  }

  // 3. Role & skills alignment
  const roleKeywords = [
    ...(profile?.preferences?.target_roles || []),
    ...candidateSkills.map((s) => s.skill_name),
    'software',
    'engineer',
    'developer',
    'technical',
    'it officer',
    'programmer',
    'computer',
    'scientist',
    'data',
  ]
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);

  const matchedKeywords = Array.from(
    new Set(roleKeywords.filter((kw) => textLower.includes(kw)))
  ).slice(0, 6);

  if (matchedKeywords.length > 0) {
    matchedCriteria.push(`Matches role/tech keywords: ${matchedKeywords.join(', ')}`);
  }

  // 4. Decision & Score
  const strictMismatch =
    candEdu.known &&
    meta.qualification_codes.length > 0 &&
    !meta.qualification_codes.some((code) => candEdu.codes.has(code));
  const expMismatch = unmetCriteria.some((u) => u.startsWith('Requires') && u.includes('experience'));

  let status: EligibilityStatus = 'CHECK_ELIGIBILITY';
  if (strictMismatch || expMismatch) {
    status = 'NOT_ELIGIBLE';
  } else if (candEdu.known && (matchedKeywords.length > 0 || matchedCriteria.length >= 2)) {
    status = 'ELIGIBLE';
  }

  let score = 50;
  if (status === 'ELIGIBLE') score = 80 + Math.min(20, matchedKeywords.length * 5);
  else if (status === 'CHECK_ELIGIBILITY') score = 55 + Math.min(20, matchedKeywords.length * 5);
  else score = 20;

  const summary =
    status === 'ELIGIBLE'
      ? `Likely eligible (${score}/100): ${matchedCriteria[0] || 'Criteria aligned'}. Verify age/PDF on official site.`
      : status === 'NOT_ELIGIBLE'
      ? `Not eligible (${score}/100): ${unmetCriteria.join('; ')}.`
      : `Manual check needed (${score}/100): ${unmetCriteria[0] || 'Check qualification & age limit in official notification PDF'}.`;

  return {
    status,
    score,
    required_qualifications: meta.required_qualifications,
    age_limit: meta.age_limit,
    last_date: meta.last_date,
    vacancies: meta.vacancies,
    official_domain: meta.official_domain,
    matched_criteria: matchedCriteria,
    unmet_criteria: unmetCriteria,
    summary,
  };
}

export function parseGovtRssXml(
  xml: string,
  portalId: string,
  portalName: string,
  portalGroup: PortalGroup,
  baseUrl: string,
  maxItems = 12,
  profile?: CandidateProfileRecord | null,
  skills: CandidateSkillRecord[] = []
): PortalNotificationItem[] {
  const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, maxItems);
  const now = new Date().toISOString();
  const results: PortalNotificationItem[] = [];

  for (const m of items) {
    const block = m[1] || '';
    const rawTitle = extractXmlTag(block, 'title');
    const rawDesc = extractXmlTag(block, 'description');
    const rawLink = extractXmlTag(block, 'link');
    const pubDate = extractXmlTag(block, 'pubDate');

    const { sanitized: title } = sanitizeUntrustedText(rawTitle);
    const { sanitized: description } = sanitizeUntrustedText(rawDesc);
    const url = resolveSafeJobUrl(rawLink, baseUrl);
    if (!title || !url) continue;

    const category = inferPortalCategory(`${title} ${description}`);
    const eligibility = evaluatePortalNotificationEligibility(
      { title, description, category },
      profile,
      skills
    );

    results.push({
      id: `${portalId}-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 12)}`,
      portal_id: portalId,
      portal_name: portalName,
      portal_group: portalGroup,
      category,
      title,
      description: description || title,
      url,
      official_domain: eligibility.official_domain,
      published_at: pubDate ? new Date(pubDate).toISOString() : null,
      last_date: eligibility.last_date,
      vacancies: eligibility.vacancies,
      age_limit: eligibility.age_limit,
      required_qualifications: eligibility.required_qualifications,
      is_official_portal: portalGroup === 'GOVT_OFFICIAL',
      eligibility,
      fetched_at: now,
    });
  }

  return results;
}

export function parseSarkariResultHtml(
  html: string,
  maxItems = 12,
  profile?: CandidateProfileRecord | null,
  skills: CandidateSkillRecord[] = []
): PortalNotificationItem[] {
  const anchorRegex = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set<string>();
  const now = new Date().toISOString();
  const results: PortalNotificationItem[] = [];
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html)) !== null && results.length < maxItems) {
    const url = resolveSafeJobUrl(match[1], 'https://www.sarkariresult.com/');
    const label = decodeXmlEntities(match[2] || '');
    if (!url || !label || label.length < 15 || label.length > 180) continue;
    if (!/online\s+form|recruitment|vacancy|apply/i.test(label)) continue;
    if (seen.has(url)) continue;
    seen.add(url);

    const { sanitized: title } = sanitizeUntrustedText(label);
    const category = inferPortalCategory(title);
    const eligibility = evaluatePortalNotificationEligibility(
      { title, description: title, category },
      profile,
      skills
    );

    results.push({
      id: `sarkariresult-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 12)}`,
      portal_id: 'sarkariresult',
      portal_name: 'Sarkari Result',
      portal_group: 'GOVT_AGGREGATOR',
      category,
      title,
      description: title,
      url,
      official_domain: eligibility.official_domain,
      published_at: null,
      last_date: eligibility.last_date,
      vacancies: eligibility.vacancies,
      age_limit: eligibility.age_limit,
      required_qualifications: eligibility.required_qualifications,
      is_official_portal: false,
      eligibility,
      fetched_at: now,
    });
  }

  return results;
}

export function parseOfficialGovtNoticesHtml(
  html: string,
  portalId: string,
  portalName: string,
  baseUrl: string,
  officialDomain: string,
  maxItems = 8,
  profile?: CandidateProfileRecord | null,
  skills: CandidateSkillRecord[] = []
): PortalNotificationItem[] {
  const anchorRegex = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set<string>();
  const now = new Date().toISOString();
  const results: PortalNotificationItem[] = [];
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html)) !== null && results.length < maxItems) {
    const url = resolveSafeJobUrl(match[1], baseUrl);
    const label = decodeXmlEntities(match[2] || '');
    if (!url || !label || label.length < 15 || label.length > 200) continue;
    if (
      /^(examination calendar|active examinations|previous exam details|online recruitment application|schedule for recruitment tests|recruitment cases kept on hold)/i.test(
        label
      )
    ) {
      continue;
    }
    if (
      !/recruitment|examination|advertisement|vacancy|notice|apply|result|admission|engineer|officer/i.test(
        label
      )
    ) {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);

    const { sanitized: title } = sanitizeUntrustedText(label);
    const category = inferPortalCategory(`${portalName} ${title}`);
    const eligibility = evaluatePortalNotificationEligibility(
      { title, description: title, category },
      profile,
      skills
    );

    results.push({
      id: `${portalId}-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 12)}`,
      portal_id: portalId,
      portal_name: portalName,
      portal_group: 'GOVT_OFFICIAL',
      category,
      title,
      description: title,
      url,
      official_domain: eligibility.official_domain || officialDomain,
      published_at: null,
      last_date: eligibility.last_date,
      vacancies: eligibility.vacancies,
      age_limit: eligibility.age_limit,
      required_qualifications: eligibility.required_qualifications,
      is_official_portal: true,
      eligibility,
      fetched_at: now,
    });
  }

  return results;
}

/**
 * Fetches live job notifications from accessible Indian Govt aggregators & official
 * portals and evaluates eligibility against the candidate's profile.
 */
export async function fetchLiveIndiaPortalUpdates(options: {
  profile?: CandidateProfileRecord | null;
  skills?: CandidateSkillRecord[];
  maxPerPortal?: number;
} = {}): Promise<{
  updates: PortalNotificationItem[];
  portals_checked: number;
  errors: string[];
}> {
  const maxPerPortal = Math.min(20, Math.max(3, options.maxPerPortal || 8));
  const profile = options.profile || null;
  const skills = options.skills || [];

  const updates: PortalNotificationItem[] = [];
  const errors: string[] = [];
  let portalsChecked = 0;

  const sources: Array<{
    id: string;
    name: string;
    url: string;
    kind: 'rss_fja' | 'rss_ind' | 'sarkari' | 'official_upsc' | 'official_cgvyapam';
  }> = [
    {
      id: 'freejobalert',
      name: 'FreeJobAlert',
      url: 'https://www.freejobalert.com/feed/',
      kind: 'rss_fja',
    },
    {
      id: 'indgovtjobs',
      name: 'IndGovtJobs',
      url: 'https://www.indgovtjobs.net/feed/',
      kind: 'rss_ind',
    },
    {
      id: 'sarkariresult',
      name: 'Sarkari Result',
      url: 'https://www.sarkariresult.com/latestjob/',
      kind: 'sarkari',
    },
    {
      id: 'upsc',
      name: 'UPSC',
      url: 'https://upsc.gov.in/whats-new',
      kind: 'official_upsc',
    },
    {
      id: 'cgvyapam',
      name: 'CG Vyapam',
      url: 'https://vyapamcg.cgstate.gov.in/',
      kind: 'official_cgvyapam',
    },
  ];

  for (const src of sources) {
    if (!isSafeExternalUrl(src.url).safe) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      portalsChecked++;
      const res = await safeFetch(src.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JobHuntOS/1.0)' },
        signal: controller.signal,
      });
      if (!res.ok) {
        errors.push(`${src.name}: HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      if (src.kind === 'rss_fja') {
        updates.push(
          ...parseGovtRssXml(
            text,
            'freejobalert',
            'FreeJobAlert',
            'GOVT_AGGREGATOR',
            'https://www.freejobalert.com/',
            maxPerPortal,
            profile,
            skills
          )
        );
      } else if (src.kind === 'rss_ind') {
        updates.push(
          ...parseGovtRssXml(
            text,
            'indgovtjobs',
            'IndGovtJobs',
            'GOVT_AGGREGATOR',
            'https://www.indgovtjobs.net/',
            maxPerPortal,
            profile,
            skills
          )
        );
      } else if (src.kind === 'sarkari') {
        updates.push(...parseSarkariResultHtml(text, maxPerPortal, profile, skills));
      } else if (src.kind === 'official_upsc') {
        updates.push(
          ...parseOfficialGovtNoticesHtml(
            text,
            'upsc',
            'UPSC',
            'https://upsc.gov.in/',
            'upsc.gov.in',
            maxPerPortal,
            profile,
            skills
          )
        );
      } else if (src.kind === 'official_cgvyapam') {
        updates.push(
          ...parseOfficialGovtNoticesHtml(
            text,
            'cgvyapam',
            'CG Vyapam',
            'https://vyapamcg.cgstate.gov.in/',
            'vyapamcg.cgstate.gov.in',
            maxPerPortal,
            profile,
            skills
          )
        );
      }
    } catch (err: any) {
      errors.push(`${src.name}: ${err?.message || 'Fetch failed'}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return { updates, portals_checked: portalsChecked, errors };
}
