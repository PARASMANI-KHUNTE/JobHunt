import React, { useState } from 'react';
import { Plus, RefreshCw, ExternalLink, Search, Building2, Loader2 } from 'lucide-react';
import type { BannerTone } from '../lib/ui.ts';

interface CompaniesAndFundingProps {
  companies: any[];
  onRunFundingScout: () => Promise<void>;
  onInvestigateCompany: (companyId: string) => Promise<void>;
  onAddCompany: (payload: Record<string, any>) => Promise<void>;
  onNotify: (tone: BannerTone, text: string) => void;
}

export const CompaniesAndFundingView: React.FC<CompaniesAndFundingProps> = ({
  companies,
  onRunFundingScout,
  onInvestigateCompany,
  onAddCompany,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [showAddForm, setShowAddForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [investigatingId, setInvestigatingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [website, setWebsite] = useState('');
  const [careerPage, setCareerPage] = useState('');
  const [atsProvider, setAtsProvider] = useState('AUTO');
  const [countryCode, setCountryCode] = useState('IN');
  const [headquarters, setHeadquarters] = useState('');
  const [industry, setIndustry] = useState('Developer Tools & Cloud');
  const [roundType, setRoundType] = useState('SEED');
  const [fundingAmount, setFundingAmount] = useState('4500000');

  const filtered = companies.filter((c) => {
    if (stageFilter !== 'ALL' && c.latest_funding?.round_type !== stageFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.domain && c.domain.toLowerCase().includes(q)) ||
        (c.industry && c.industry.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleSubmitCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('error', 'Company name is required.');
      return;
    }
    setBusy(true);
    try {
      await onAddCompany({
        name: name.trim(),
        website: website.trim() || null,
        career_page: careerPage.trim() || null,
        ...(atsProvider !== 'AUTO' ? { ats_provider: atsProvider } : {}),
        country_code: countryCode,
        headquarters: headquarters.trim() || null,
        industry,
        round_type: roundType,
        funding_amount: fundingAmount ? Number(fundingAmount) : null,
        currency: 'USD',
      });
      setName('');
      setWebsite('');
      setCareerPage('');
      setAtsProvider('AUTO');
      setHeadquarters('');
      setShowAddForm(false);
      onNotify('success', 'Company registered & deduplicated. Run Investigate to register ATS source.');
    } catch (err: any) {
      onNotify('error', err.message || 'Could not register company.');
    } finally {
      setBusy(false);
    }
  };

  const handleScout = async () => {
    setBusy(true);
    try {
      await onRunFundingScout();
      onNotify('success', 'Funding Scout swept RSS startup news feeds.');
    } catch (err: any) {
      onNotify('error', err.message || 'Funding Scout run failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleInvestigate = async (companyId: string, companyName: string) => {
    setInvestigatingId(companyId);
    try {
      await onInvestigateCompany(companyId);
      onNotify('success', `Investigated ${companyName} and checked ATS endpoints.`);
    } catch (err: any) {
      onNotify('error', err.message || `Investigation of ${companyName} failed.`);
    } finally {
      setInvestigatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-amber-200/80">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-white border border-stone-200 rounded-xl">
            {(['ALL', 'SEED', 'SERIES_A', 'SERIES_B'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  stageFilter === st
                    ? 'bg-amber-600 text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {st === 'ALL' ? 'All Stages' : st.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search companies"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company or domain..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleScout}
            className="px-3.5 py-2 bg-white hover:bg-amber-50 border border-stone-200 text-stone-700 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-700 ${busy ? 'animate-spin' : ''}`} />
            <span>Sweep Funding Feeds</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? 'Cancel' : 'Add Company'}</span>
          </button>
        </div>
      </div>

      {/* Add Company Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmitCompany}
          className="p-5 rounded-2xl bg-white border border-amber-200/80 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-amber-100 pb-3">
            <h3 className="text-sm font-bold text-stone-900">
              Register Target Company (Canonical Domain Deduplication)
            </h3>
            <span className="text-xs text-emerald-700 font-medium">SSRF Protected</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Company Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Retool"
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900"
              />
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Official Website URL</label>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://retool.com"
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900 font-mono"
              />
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Careers / ATS Board URL</label>
              <input
                type="url"
                value={careerPage}
                onChange={(e) => setCareerPage(e.target.value)}
                placeholder="https://boards.greenhouse.io/retool"
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900 font-mono"
              />
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">ATS Provider</label>
              <select
                value={atsProvider}
                onChange={(e) => setAtsProvider(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900"
              >
                <option value="AUTO">Auto-detect from URL / Probe</option>
                <option value="GREENHOUSE">GREENHOUSE</option>
                <option value="ASHBY">ASHBY</option>
                <option value="LEVER">LEVER</option>
              </select>
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Country Code</label>
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900"
              >
                <option value="IN">IN (India)</option>
                <option value="US">US (United States)</option>
                <option value="GB">GB (United Kingdom)</option>
                <option value="DE">DE (Germany)</option>
                <option value="SG">SG (Singapore)</option>
              </select>
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Headquarters</label>
              <input
                type="text"
                value={headquarters}
                onChange={(e) => setHeadquarters(e.target.value)}
                placeholder="Bengaluru, India"
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900"
              />
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Funding Stage</label>
              <select
                value={roundType}
                onChange={(e) => setRoundType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900"
              >
                <option value="PRE_SEED">PRE_SEED</option>
                <option value="SEED">SEED</option>
                <option value="SERIES_A">SERIES_A</option>
                <option value="SERIES_B">SERIES_B</option>
                <option value="GROWTH">GROWTH</option>
              </select>
            </div>
            <div>
              <label className="block text-stone-700 mb-1 font-medium">Funding Amount (USD)</label>
              <input
                type="number"
                value={fundingAmount}
                onChange={(e) => setFundingAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-amber-50/30 border border-stone-200 text-stone-900 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{busy ? 'Saving...' : 'Save & Compute Priority'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Registry Table */}
      <div className="bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
            Company &amp; Funding Registry ({filtered.length})
          </h2>
          <span className="text-[11px] text-stone-500 font-mono tabular-nums">
            0.35·Funding + 0.40·Hiring + 0.15·Growth + 0.10·Relevance
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-amber-100 text-[11px] font-semibold text-stone-500 bg-amber-50/20">
                <th className="py-3 px-4">Company &amp; Domain</th>
                <th className="py-3 px-4">Latest Funding</th>
                <th className="py-3 px-4">ATS &amp; Open Roles</th>
                <th className="py-3 px-4 text-right">Priority</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center space-y-2">
                    <Building2 className="w-8 h-8 text-amber-400 mx-auto" />
                    <p className="text-sm font-medium text-stone-800">
                      {companies.length === 0
                        ? 'No companies discovered yet.'
                        : 'No companies match the active filters.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((comp) => {
                  const rf = comp.latest_funding;
                  const pb = comp.metadata?.priority_breakdown;
                  const careerUrl = comp.career_page || comp.metadata?.career_page;
                  return (
                    <tr key={comp.id} className="hover:bg-amber-50/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-stone-900">{comp.name}</div>
                        <div className="text-stone-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                          {comp.website ? (
                            <a
                              href={comp.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[11px] text-amber-700 hover:underline inline-flex items-center gap-1"
                            >
                              <span>{comp.domain || comp.website}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            <span className="font-mono text-[11px]">
                              {comp.domain || 'No domain'}
                            </span>
                          )}
                          <span>·</span>
                          <span>{comp.headquarters || comp.country_code || 'Global'}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {rf ? (
                          <div>
                            <div className="text-stone-900 font-medium font-mono tabular-nums">
                              {rf.round_type.replace('_', ' ')}
                              {rf.amount
                                ? ` · ${rf.currency || 'USD'} ${(rf.amount / 1_000_000).toFixed(1)}M`
                                : ' · Undisclosed'}
                            </div>
                            <div className="text-[11px] text-stone-500 font-mono tabular-nums mt-0.5">
                              {rf.source_url ? (
                                <a
                                  href={rf.source_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-amber-700 hover:underline inline-flex items-center gap-1"
                                >
                                  <span>{rf.source_name || 'Source'}</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              ) : (
                                <span>{rf.publication_date}</span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-stone-400">No funding round</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 space-y-1">
                        <div className="text-stone-700">
                          <span className="font-mono font-semibold">
                            {comp.metadata?.ats_provider || 'UNKNOWN'}
                          </span>
                          {' · '}
                          <span>{comp.open_jobs_count || 0} active</span>
                        </div>
                        {careerUrl && (
                          <a
                            href={careerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-amber-700 hover:underline inline-flex items-center gap-1 font-medium"
                          >
                            <span>Careers</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-emerald-700">
                          {Number(comp.hiring_priority).toFixed(1)}
                        </div>
                        {pb && (
                          <div className="text-[10px] text-stone-400">
                            F:{pb.funding_score} H:{pb.hiring_score}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={investigatingId === comp.id}
                          onClick={() => handleInvestigate(comp.id, comp.name)}
                          className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 text-amber-900 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          {investigatingId === comp.id && (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          )}
                          <span>{investigatingId === comp.id ? 'Checking...' : 'Investigate'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
