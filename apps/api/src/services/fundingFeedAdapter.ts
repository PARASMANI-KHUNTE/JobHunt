import {
  isSafeExternalUrl,
  normalizeFundingStage,
  safeFetch,
  sanitizeUntrustedText,
} from './coreEngine.ts';

export interface ParsedFundingSignal {
  name: string;
  website: string | null;
  round_type: string;
  amount: number | null;
  currency: string | null;
  publication_date: string | null;
  announcement_date: string | null;
  source_url: string;
  summary: string;
}

export const DEFAULT_FUNDING_FEEDS = [
  'https://techcrunch.com/category/startups/feed/',
  'https://inc42.com/feed/',
  'https://www.ycombinator.com/blog/rss/',
];

const FUNDING_KEYWORDS_REGEX =
  /\b(raises|raised|funding|seed|pre-seed|series\s+[a-d]|secures|closes|million|billion|crore)\b/i;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m?.[1] ? decodeXmlEntities(m[1]) : '';
}

function extractLink(block: string): string {
  const linkTag = extractTag(block, 'link');
  if (linkTag) return linkTag;
  const atomHref = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  return atomHref?.[1]?.trim() || '';
}

function parseFundingAmount(text: string): { amount: number | null; currency: string | null } {
  const usdMatch = text.match(/\$\s*(\d+(?:\.\d+)?)\s*(m|mn|million|b|bn|billion|k)?\b/i);
  if (usdMatch) {
    const num = Number(usdMatch[1]);
    const unit = (usdMatch[2] || '').toLowerCase();
    const mult =
      unit.startsWith('b')
        ? 1_000_000_000
        : unit.startsWith('m')
        ? 1_000_000
        : unit === 'k'
        ? 1_000
        : 1;
    if (Number.isFinite(num)) {
      return { amount: Math.round(num * mult), currency: 'USD' };
    }
  }

  const inrMatch = text.match(/(?:₹|INR)\s*(\d+(?:\.\d+)?)\s*(cr|crore|lakh|m|million)?\b/i);
  if (inrMatch) {
    const num = Number(inrMatch[1]);
    const unit = (inrMatch[2] || '').toLowerCase();
    const mult = unit.startsWith('cr') ? 10_000_000 : unit === 'lakh' ? 100_000 : 1;
    if (Number.isFinite(num)) {
      return { amount: Math.round(num * mult), currency: 'INR' };
    }
  }

  return { amount: null, currency: null };
}

function extractCompanyNameFromHeadline(title: string): string {
  const match = title.match(
    /^([A-Z0-9][A-Za-z0-9&.\- ]{1,45}?)\s+(?:raises|raised|secures|secured|closes|closed|lands|bags|nabs)\b/i
  );
  if (match?.[1]) {
    return match[1].trim();
  }
  return title.split(/[:\-–|]/)[0]?.trim().slice(0, 50) || 'Startup';
}

function toIsoDate(rawDate: string): string | null {
  if (!rawDate) return null;
  const parsed = Date.parse(rawDate);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

export function parseFundingRssXml(xml: string, feedUrl: string): ParsedFundingSignal[] {
  const itemMatches = [
    ...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
    ...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi),
  ];

  const signals: ParsedFundingSignal[] = [];
  for (const m of itemMatches) {
    const block = m[1] || '';
    const rawTitle = extractTag(block, 'title');
    const rawDesc = extractTag(block, 'description') || extractTag(block, 'summary');
    const combined = `${rawTitle} ${rawDesc}`;
    if (!rawTitle || !FUNDING_KEYWORDS_REGEX.test(combined)) continue;

    const rawLink = extractLink(block) || feedUrl;
    const linkCheck = isSafeExternalUrl(rawLink);
    const sourceUrl = linkCheck.safe ? rawLink : feedUrl;

    const { sanitized: cleanTitle } = sanitizeUntrustedText(rawTitle);
    const { sanitized: cleanSummary } = sanitizeUntrustedText(rawDesc);
    const pubDate =
      toIsoDate(extractTag(block, 'pubDate')) ||
      toIsoDate(extractTag(block, 'published')) ||
      toIsoDate(extractTag(block, 'updated'));

    const { amount, currency } = parseFundingAmount(combined);
    const roundType = normalizeFundingStage(combined);
    const name = extractCompanyNameFromHeadline(cleanTitle);

    signals.push({
      name,
      website: null,
      round_type: roundType,
      amount,
      currency,
      publication_date: pubDate,
      announcement_date: pubDate,
      source_url: sourceUrl,
      summary: cleanSummary.slice(0, 400),
    });
  }

  return signals;
}

export async function fetchLiveFundingFeeds(
  feedUrls: string[] = DEFAULT_FUNDING_FEEDS
): Promise<{ signals: ParsedFundingSignal[]; sourcesChecked: number; errors: string[] }> {
  const signals: ParsedFundingSignal[] = [];
  const errors: string[] = [];
  let sourcesChecked = 0;

  for (const feedUrl of feedUrls) {
    const check = isSafeExternalUrl(feedUrl);
    if (!check.safe) {
      errors.push(`${feedUrl}: ${check.reason || 'Blocked URL'}`);
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      sourcesChecked++;
      const res = await safeFetch(feedUrl, {
        headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
        signal: controller.signal,
      });
      if (!res.ok) {
        errors.push(`${feedUrl}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      signals.push(...parseFundingRssXml(xml, feedUrl));
    } catch (err: any) {
      errors.push(`${feedUrl}: ${err?.message || 'Fetch error'}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return { signals, sourcesChecked, errors };
}
