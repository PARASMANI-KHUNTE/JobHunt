import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  Trash2,
  RefreshCw,
  Play,
  Check,
  ExternalLink,
  Upload,
  FileText,
  X,
  Sparkles,
  Briefcase,
  GraduationCap,
  Loader2,
  Clock,
} from 'lucide-react';
import { fileToParsePayload } from '../lib/resume.ts';
import type { BannerTone } from '../lib/ui.ts';
import type {
  ParseResumePayload,
  ParseResumeResult,
  ApplyResumePayload,
  ApplyResumeResult,
  ParsedResume,
  ParsedWorkExperience,
  ParsedEducation,
} from '../lib/resume.ts';

type ReviewSkill = {
  skill_name: string;
  normalized_skill: string;
  proficiency: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';
  frequency: number;
  include: boolean;
};

type ReviewWork = ParsedWorkExperience & { include: boolean };
type ReviewEducation = ParsedEducation & { include: boolean };

interface ProfileAndAgentsProps {
  mode: 'profile' | 'agents';
  profile: any;
  agents: any[];
  agentRuns: any[];
  sources: any[];
  autoScheduler?: any;
  onUpdateProfile: (payload: Record<string, any>) => Promise<void>;
  onAddSkill: (skillName: string, proficiency: string, years: number) => Promise<void>;
  onDeleteSkill: (skillId: string) => Promise<void>;
  onTriggerAgent: (agentName: string) => Promise<void>;
  onCheckSource: (sourceId: string) => Promise<void>;
  onParseResume: (payload: ParseResumePayload) => Promise<ParseResumeResult>;
  onApplyResume: (payload: ApplyResumePayload) => Promise<ApplyResumeResult>;
  onNotify: (tone: BannerTone, text: string) => void;
}

export const ProfileAndAgentsView: React.FC<ProfileAndAgentsProps> = ({
  mode,
  profile,
  agents,
  agentRuns,
  sources,
  autoScheduler,
  onUpdateProfile,
  onAddSkill,
  onDeleteSkill,
  onTriggerAgent,
  onCheckSource,
  onParseResume,
  onApplyResume,
  onNotify,
}) => {
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [headline, setHeadline] = useState(profile?.headline || '');
  const [expYears, setExpYears] = useState(String(profile?.experience_years ?? 0));
  const [resumeText, setResumeText] = useState(profile?.resume_text || '');
  const [remoteOnly, setRemoteOnly] = useState<boolean>(
    profile?.preferences?.remote_only ?? false
  );
  const [minSalary, setMinSalary] = useState(
    String(profile?.preferences?.minimum_salary ?? 0)
  );
  const [maxExp, setMaxExp] = useState(
    String(profile?.preferences?.maximum_experience ?? 99)
  );
  const [targetRoles, setTargetRoles] = useState(
    Array.isArray(profile?.preferences?.target_roles)
      ? profile.preferences.target_roles.join(', ')
      : ''
  );
  const [geographies, setGeographies] = useState(
    Array.isArray(profile?.preferences?.geographies)
      ? profile.preferences.geographies.join(', ')
      : ''
  );
  const [salaryCurrency, setSalaryCurrency] = useState(
    String(profile?.preferences?.salary_currency || 'INR')
  );
  const [telegramEnabled, setTelegramEnabled] = useState<boolean>(
    Boolean(profile?.preferences?.telegram_alerts_enabled ?? false)
  );
  const [telegramChatId, setTelegramChatId] = useState(
    String(profile?.preferences?.telegram_chat_id || '')
  );

  const profileVersion = profile?.profile_version ?? 1;
  useEffect(() => {
    setFullName(profile?.full_name || '');
    setHeadline(profile?.headline || '');
    setExpYears(String(profile?.experience_years ?? 0));
    setResumeText(profile?.resume_text || '');
    setRemoteOnly(profile?.preferences?.remote_only ?? false);
    setMinSalary(String(profile?.preferences?.minimum_salary ?? 0));
    setMaxExp(String(profile?.preferences?.maximum_experience ?? 99));
    setTargetRoles(
      Array.isArray(profile?.preferences?.target_roles)
        ? profile.preferences.target_roles.join(', ')
        : ''
    );
    setGeographies(
      Array.isArray(profile?.preferences?.geographies)
        ? profile.preferences.geographies.join(', ')
        : ''
    );
    setSalaryCurrency(String(profile?.preferences?.salary_currency || 'INR'));
    setTelegramEnabled(Boolean(profile?.preferences?.telegram_alerts_enabled ?? false));
    setTelegramChatId(String(profile?.preferences?.telegram_chat_id || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileVersion, profile?.id]);

  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillProf, setNewSkillProf] = useState('ADVANCED');
  const [newSkillYears] = useState('1.5');
  const [busy, setBusy] = useState(false);

  const [dragActive, setDragActive] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [parsed, setParsed] = useState<ParsedResume | null>(null);
  const [importFilename, setImportFilename] = useState<string | null>(null);
  const [rawResumeText, setRawResumeText] = useState('');
  const [rName, setRName] = useState('');
  const [rHeadline, setRHeadline] = useState('');
  const [rYears, setRYears] = useState('0');
  const [rSummary, setRSummary] = useState('');
  const [reviewSkills, setReviewSkills] = useState<ReviewSkill[]>([]);
  const [reviewWork, setReviewWork] = useState<ReviewWork[]>([]);
  const [reviewEdu, setReviewEdu] = useState<ReviewEducation[]>([]);

  const startReview = (result: ParseResumeResult, filename: string | null) => {
    setParsed(result.parsed);
    setImportFilename(filename);
    setRawResumeText(result.resume_text);
    setRName(result.parsed.full_name || profile?.full_name || '');
    setRHeadline(result.parsed.headline || profile?.headline || '');
    setRYears(String(result.parsed.experience_years ?? profile?.experience_years ?? 0));
    setRSummary(result.parsed.summary || '');
    setReviewSkills(
      result.parsed.skills.map((s) => ({
        skill_name: s.skill_name,
        normalized_skill: s.normalized_skill,
        proficiency: s.proficiency,
        frequency: s.frequency,
        include: true,
      }))
    );
    setReviewWork(result.parsed.work_experience.map((w) => ({ ...w, include: true })));
    setReviewEdu(result.parsed.education.map((e) => ({ ...e, include: true })));
  };

  const resetImport = () => {
    setParsed(null);
    setImportFilename(null);
    setRawResumeText('');
    setRName('');
    setRHeadline('');
    setRYears('0');
    setRSummary('');
    setReviewSkills([]);
    setReviewWork([]);
    setReviewEdu([]);
    setPasteText('');
    setShowPaste(false);
  };

  const handleParseFile = async (file: File) => {
    setBusy(true);
    try {
      const payload = await fileToParsePayload(file);
      const result = await onParseResume(payload);
      startReview(result, file.name);
    } catch (err: any) {
      onNotify('error', err.message || 'Could not parse the resume file.');
    } finally {
      setBusy(false);
    }
  };

  const handleParseText = async () => {
    if (!pasteText.trim()) {
      onNotify('error', 'Paste your resume text first.');
      return;
    }
    setBusy(true);
    try {
      const result = await onParseResume({ text: pasteText });
      startReview(result, null);
    } catch (err: any) {
      onNotify('error', err.message || 'Resume parsing failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyImport = async () => {
    const includedSkills = reviewSkills.filter((s) => s.include);
    setBusy(true);
    try {
      const payload: ApplyResumePayload = {
        full_name: rName,
        headline: rHeadline,
        summary: rSummary,
        experience_years: Number(rYears) || 0,
        resume_text: rawResumeText,
        replace_skills: true,
        work_experience: reviewWork
          .filter((w) => w.include)
          .map(({ include: _include, ...w }) => w),
        education: reviewEdu
          .filter((e) => e.include)
          .map(({ include: _include, ...e }) => e),
        skills: includedSkills.map((s) => ({
          skill_name: s.skill_name,
          proficiency: s.proficiency,
          years_experience: 1,
        })),
      };
      const result = await onApplyResume(payload);
      const version = result.profile?.profile_version ?? 'new';
      onNotify(
        'success',
        `Resume imported (${result.skills_added} skill(s) added) — Profile v${version}. Jobs & eligibility updated.`
      );
      resetImport();
    } catch (err: any) {
      onNotify('error', err.message || 'Resume import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onUpdateProfile({
        full_name: fullName,
        headline,
        experience_years: Number(expYears),
        resume_text: resumeText,
        preferences: {
          ...profile?.preferences,
          remote_only: remoteOnly,
          minimum_salary: Number(minSalary),
          maximum_experience: Number(maxExp),
          salary_currency: salaryCurrency,
          target_roles: targetRoles
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean),
          geographies: geographies
            .split(',')
            .map((s: string) => s.trim().toUpperCase())
            .filter(Boolean),
          telegram_alerts_enabled: telegramEnabled,
          telegram_chat_id: telegramChatId.trim(),
        },
      });
      onNotify('success', 'Profile saved. Jobs & Govt eligibility re-evaluated.');
    } catch (err: any) {
      onNotify('error', err.message || 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSkillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    setBusy(true);
    try {
      await onAddSkill(newSkillName.trim(), newSkillProf, Number(newSkillYears));
      setNewSkillName('');
      onNotify('success', `Skill '${newSkillName}' added and jobs re-scored.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Could not add skill.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSkill = async (skillId: string, skillName: string) => {
    setBusy(true);
    try {
      await onDeleteSkill(skillId);
      onNotify('info', `Removed '${skillName}' and re-scored active jobs.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Could not remove skill.');
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerAgentSafe = async (agentName: string, agentLabel: string) => {
    setBusy(true);
    try {
      await onTriggerAgent(agentName);
      onNotify('success', `${agentLabel} completed.`);
    } catch (err: any) {
      onNotify('error', err.message || `${agentLabel} failed.`);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckSourceSafe = async (sourceId: string, companyName: string, provider: string) => {
    setBusy(true);
    try {
      await onCheckSource(sourceId);
      onNotify('success', `Polled ${companyName} (${provider}).`);
    } catch (err: any) {
      onNotify('error', err.message || 'Source poll failed.');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 bg-amber-50/30 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:border-amber-400';

  if (mode === 'profile') {
    const hints: string[] = [];
    if (!profile?.headline) hints.push('Add headline');
    if (!profile?.resume_text?.trim()) hints.push('Import resume');
    if ((profile?.skills?.length ?? 0) < 3) hints.push('Add 3+ skills');
    if (!profile?.preferences?.minimum_salary) hints.push('Set target salary');
    const hasHistory =
      (profile?.work_experience?.length ?? 0) > 0 || (profile?.education?.length ?? 0) > 0;

    return (
      <div className="space-y-5">
        {/* Resume Import Card */}
        <div className="bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-amber-100 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <div>
                <h2 className="text-sm font-bold text-stone-900">Import from Resume</h2>
                <p className="text-xs text-stone-500">
                  Deterministic PDF / TXT / MD parser — review before applying.
                </p>
              </div>
            </div>
            {!parsed && (
              <button
                type="button"
                onClick={() => setShowPaste((v) => !v)}
                className="text-xs text-amber-700 hover:text-amber-900 font-semibold"
              >
                {showPaste ? 'Hide paste box' : 'Paste text instead'}
              </button>
            )}
          </div>

          {!parsed ? (
            <div className="space-y-3">
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleParseFile(file);
                }}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
                  dragActive
                    ? 'border-amber-500 bg-amber-50'
                    : 'border-amber-200 bg-amber-50/30 hover:border-amber-400'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,application/pdf,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleParseFile(file);
                    e.target.value = '';
                  }}
                />
                {busy ? (
                  <div className="flex flex-col items-center gap-2 text-stone-600">
                    <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
                    <span className="text-xs">Parsing resume…</span>
                  </div>
                ) : (
                  <>
                    <Upload className="w-6 h-6 mx-auto text-amber-600" />
                    <p className="text-xs text-stone-800 mt-2 font-semibold">
                      Drop your resume here, or click to browse
                    </p>
                    <p className="text-[11px] text-stone-500 mt-1">
                      PDF, TXT, or MD · max 7 MB
                    </p>
                  </>
                )}
              </div>

              {showPaste && (
                <div className="space-y-2">
                  <textarea
                    rows={5}
                    placeholder="Paste your full resume text here…"
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    className={`${inputCls} text-xs leading-relaxed`}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleParseText}
                      disabled={busy}
                      className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl"
                    >
                      Parse Text
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-stone-700">
                  <FileText className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    Review extracted data{importFilename ? ` from ${importFilename}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetImport}
                  aria-label="Cancel resume import"
                  className="text-stone-400 hover:text-stone-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-stone-700 font-medium mb-1">Full Name</label>
                  <input
                    type="text"
                    value={rName}
                    onChange={(e) => setRName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-medium mb-1">Headline</label>
                  <input
                    type="text"
                    value={rHeadline}
                    onChange={(e) => setRHeadline(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-medium mb-1">
                    Experience (Years)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={rYears}
                    onChange={(e) => setRYears(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-stone-700 font-medium mb-1">Summary</label>
                <textarea
                  rows={2}
                  value={rSummary}
                  onChange={(e) => setRSummary(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="text-xs">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-stone-700 font-medium">
                    Skills ({reviewSkills.length})
                  </label>
                  {reviewSkills.length > 0 && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setReviewSkills((prev) => prev.map((s) => ({ ...s, include: true })))
                        }
                        className="text-amber-700 font-medium"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setReviewSkills((prev) => prev.map((s) => ({ ...s, include: false })))
                        }
                        className="text-stone-500"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {reviewSkills.map((sk, idx) => (
                    <div
                      key={sk.normalized_skill}
                      className={`flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-xl border text-[11px] ${
                        sk.include
                          ? 'border-amber-300 bg-amber-50'
                          : 'border-stone-200 bg-stone-50 opacity-60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={sk.include}
                        aria-label={`Include skill ${sk.skill_name}`}
                        onChange={(e) =>
                          setReviewSkills((prev) =>
                            prev.map((s, i) =>
                              i === idx ? { ...s, include: e.target.checked } : s
                            )
                          )
                        }
                      />
                      <span className="font-medium text-stone-900">{sk.skill_name}</span>
                      <select
                        value={sk.proficiency}
                        onChange={(e) =>
                          setReviewSkills((prev) =>
                            prev.map((s, i) =>
                              i === idx
                                ? { ...s, proficiency: e.target.value as ReviewSkill['proficiency'] }
                                : s
                            )
                          )
                        }
                        className="bg-white border border-stone-200 rounded px-1 py-0.5 text-stone-700"
                      >
                        <option value="BEGINNER">BEGINNER</option>
                        <option value="INTERMEDIATE">INTERMEDIATE</option>
                        <option value="ADVANCED">ADVANCED</option>
                        <option value="EXPERT">EXPERT</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {reviewWork.length > 0 && (
                <div className="text-xs space-y-1">
                  <label className="block text-stone-700 font-medium">
                    Work Experience ({reviewWork.length})
                  </label>
                  <div className="divide-y divide-amber-100 rounded-xl border border-amber-200/80 bg-amber-50/20">
                    {reviewWork.map((w, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={w.include}
                          onChange={(e) =>
                            setReviewWork((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, include: e.target.checked } : x
                              )
                            )
                          }
                        />
                        <div className="min-w-0 flex-1 text-stone-800">
                          <span className="font-medium">{w.title || 'Engineer'}</span>
                          {w.company && <span className="text-stone-500"> @ {w.company}</span>}
                        </div>
                        <span className="text-[11px] text-stone-500 font-mono">
                          {w.start} – {w.end}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {reviewEdu.length > 0 && (
                <div className="text-xs space-y-1">
                  <label className="block text-stone-700 font-medium">
                    Education ({reviewEdu.length})
                  </label>
                  <div className="divide-y divide-amber-100 rounded-xl border border-amber-200/80 bg-amber-50/20">
                    {reviewEdu.map((ed, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={ed.include}
                          onChange={(e) =>
                            setReviewEdu((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, include: e.target.checked } : x
                              )
                            )
                          }
                        />
                        <span className="font-medium text-stone-900">{ed.degree}</span>
                        <span className="text-stone-500 truncate">
                          {ed.institution || ''} {ed.year ? `· ${ed.year}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-amber-100">
                <button
                  type="button"
                  onClick={resetImport}
                  className="text-xs text-stone-500 hover:text-stone-800 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyImport}
                  disabled={busy}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Import {reviewSkills.filter((s) => s.include).length} Skill(s) &amp; Profile</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Profile Form + Skills Matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between border-b border-amber-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  Candidate Profile &amp; Matching Rules
                </h2>
                <p className="text-xs text-stone-500">
                  Saving re-evaluates all Private jobs and Govt eligibility automatically.
                </p>
              </div>
              <span className="text-xs font-mono text-amber-800 font-semibold">
                v{profileVersion}
              </span>
            </div>

            {hints.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-stone-500">Completeness:</span>
                {hints.map((hint) => (
                  <span
                    key={hint}
                    className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] text-amber-900"
                  >
                    {hint}
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-stone-700 font-medium mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="Your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-stone-700 font-medium mb-1">
                  Experience (Years)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={expYears}
                  onChange={(e) => setExpYears(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-stone-700 font-medium mb-1">Headline</label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="text-xs">
              <label className="block text-stone-700 font-medium mb-1">
                Resume Text / Education Facts
              </label>
              <textarea
                rows={4}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                className={`${inputCls} leading-relaxed`}
              />
            </div>

            <div className="pt-3 border-t border-amber-100 space-y-3 text-xs">
              <h3 className="font-semibold text-stone-900">Filter Preferences &amp; Telegram</h3>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-stone-700 font-medium mb-1">Min Salary</label>
                  <input
                    type="number"
                    value={minSalary}
                    onChange={(e) => setMinSalary(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-medium mb-1">Currency</label>
                  <select
                    value={salaryCurrency}
                    onChange={(e) => setSalaryCurrency(e.target.value)}
                    className={inputCls}
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-medium mb-1">Max Exp (Yrs)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={maxExp}
                    onChange={(e) => setMaxExp(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 cursor-pointer text-stone-800">
                    <input
                      type="checkbox"
                      checked={remoteOnly}
                      onChange={(e) => setRemoteOnly(e.target.checked)}
                    />
                    <span>Remote-Only</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-medium mb-1">
                    Target Roles (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={targetRoles}
                    onChange={(e) => setTargetRoles(e.target.value)}
                    placeholder="Backend Engineer, Full Stack Engineer"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-medium mb-1">
                    Geographies (GLOBAL, IN, US)
                  </label>
                  <input
                    type="text"
                    value={geographies}
                    onChange={(e) => setGeographies(e.target.value)}
                    placeholder="GLOBAL, IN, US"
                    className={`${inputCls} uppercase`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="flex items-center">
                  <label className="flex items-center gap-2 cursor-pointer text-stone-800">
                    <input
                      type="checkbox"
                      checked={telegramEnabled}
                      onChange={(e) => setTelegramEnabled(e.target.checked)}
                    />
                    <span>Enable Telegram Alerts</span>
                  </label>
                </div>
                <div>
                  <label className="block text-stone-700 font-medium mb-1">Telegram Chat ID</label>
                  <input
                    type="text"
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="e.g. 123456789"
                    disabled={!telegramEnabled}
                    className={`${inputCls} disabled:opacity-50`}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl"
              >
                Save Profile &amp; Re-Evaluate
              </button>
            </div>
          </form>

          {/* Skills */}
          <div className="lg:col-span-5 bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="border-b border-amber-100 pb-3">
              <h2 className="text-sm font-bold text-stone-900">
                Candidate Skills ({profile?.skills?.length || 0})
              </h2>
              <p className="text-xs text-stone-500">Normalized &amp; deduplicated automatically.</p>
            </div>

            <form
              onSubmit={handleAddSkillSubmit}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
            >
              <input
                type="text"
                placeholder="Skill (e.g. Redis)"
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                className={inputCls}
              />
              <select
                value={newSkillProf}
                onChange={(e) => setNewSkillProf(e.target.value)}
                className={inputCls}
              >
                <option value="BEGINNER">BEGINNER</option>
                <option value="INTERMEDIATE">INTERMEDIATE</option>
                <option value="ADVANCED">ADVANCED</option>
                <option value="EXPERT">EXPERT</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-2 bg-stone-900 hover:bg-stone-800 text-white font-semibold rounded-xl inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>

            <div className="divide-y divide-amber-100 text-xs">
              {(profile?.skills || []).length === 0 ? (
                <p className="py-6 text-center text-stone-500">
                  No skills added yet. Import your resume or add your core stack above.
                </p>
              ) : (
                (profile?.skills || []).map((sk: any) => (
                  <div key={sk.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-stone-900">{sk.skill_name}</span>
                      <span className="text-stone-500 font-mono text-[11px]">
                        {' '}
                        · {sk.proficiency} ({sk.years_experience}y)
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove skill ${sk.skill_name}`}
                      disabled={busy}
                      onClick={() => handleDeleteSkill(sk.id, sk.skill_name)}
                      className="text-stone-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Work History & Education */}
        {hasHistory && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {(profile?.work_experience?.length ?? 0) > 0 && (
              <div className="bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-amber-700" />
                  <h3 className="text-sm font-bold text-stone-900">
                    Work History ({profile.work_experience.length})
                  </h3>
                </div>
                <div className="divide-y divide-amber-100 text-xs">
                  {profile.work_experience.map((w: any, idx: number) => (
                    <div key={idx} className="px-5 py-3 flex items-start justify-between gap-3">
                      <div className="font-medium text-stone-900">
                        {w.title || 'Engineer'}
                        {w.company && <span className="text-stone-500"> @ {w.company}</span>}
                      </div>
                      <span className="text-[11px] text-stone-500 font-mono whitespace-nowrap">
                        {w.start} – {w.end}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(profile?.education?.length ?? 0) > 0 && (
              <div className="bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-amber-700" />
                  <h3 className="text-sm font-bold text-stone-900">
                    Education ({profile.education.length})
                  </h3>
                </div>
                <div className="divide-y divide-amber-100 text-xs">
                  {profile.education.map((ed: any, idx: number) => (
                    <div key={idx} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-medium text-stone-900">{ed.degree}</span>
                        {ed.institution && (
                          <div className="text-[11px] text-stone-500">{ed.institution}</div>
                        )}
                      </div>
                      {ed.year && <span className="text-[11px] text-stone-500 font-mono">{ed.year}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Mode === 'agents' (Automation, Auto-Scheduler & ATS Sources)
  return (
    <div className="space-y-5">
      {/* Auto-Scheduler Status Banner */}
      <div className="bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-stone-900">
              Automatic Background Discovery Scheduler
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                autoScheduler?.enabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-stone-100 border-stone-200 text-stone-600'
              }`}
            >
              {autoScheduler?.enabled
                ? `Active · Every ${autoScheduler.interval_minutes}m`
                : 'Disabled'}
            </span>
          </div>
          <p className="text-xs text-stone-500">
            Runs Full Pipeline, Cutshort &amp; public job boards, Govt portal feeds, and follow-up
            sweeps automatically.
          </p>
        </div>
        <div className="text-xs font-mono text-stone-600 tabular-nums shrink-0">
          Runs: <strong>{autoScheduler?.total_runs ?? 0}</strong>
          {autoScheduler?.last_run_at ? ` · Last: ${autoScheduler.last_run_at.slice(11, 19)}` : ''}
        </div>
      </div>

      {/* Logical Workers */}
      <div className="bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-stone-900">Agent Workers</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {agents.map((ag) => (
            <div
              key={ag.name}
              className="p-4 rounded-xl bg-amber-50/30 border border-amber-200/70 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-stone-900">{ag.label}</span>
                  <span className="font-mono text-[11px] text-amber-700">{ag.queue}</span>
                </div>
                <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">{ag.description}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-amber-100 text-xs">
                <span className="text-stone-500 font-mono text-[11px]">{ag.cadence}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleTriggerAgentSafe(ag.name, ag.label)}
                  className="px-2.5 py-1 bg-white hover:bg-amber-100 border border-amber-200 disabled:opacity-50 text-amber-900 rounded-lg font-medium inline-flex items-center gap-1"
                >
                  <Play className="w-3 h-3" />
                  <span>Run</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ATS Sources + Run Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
              ATS Sources ({sources.length})
            </h3>
          </div>
          <div className="divide-y divide-amber-100 text-xs">
            {sources.length === 0 ? (
              <p className="p-6 text-center text-stone-500">
                No ATS sources registered yet.
              </p>
            ) : (
              sources.map((src) => (
                <div key={src.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-stone-900">
                      {src.company_name} · <span className="font-mono">{src.ats_provider}</span>
                    </div>
                    <a
                      href={src.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-amber-700 hover:underline inline-flex items-center gap-1 font-mono truncate max-w-xs"
                    >
                      <span>{src.source_url}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                    </a>
                    <div className="text-[11px] text-stone-500 font-mono">
                      Status: <span className="text-emerald-700">{src.status}</span> ·{' '}
                      {src.active_jobs_count} active
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCheckSourceSafe(src.id, src.company_name, src.ats_provider)}
                    className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-lg font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Poll</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
              Recent Agent Runs ({agentRuns.length})
            </h3>
          </div>
          <div className="divide-y divide-amber-100 text-xs max-h-96 overflow-y-auto">
            {agentRuns.length === 0 ? (
              <p className="p-6 text-center text-stone-500">No agent runs recorded yet.</p>
            ) : (
              agentRuns.map((run) => (
                <div key={run.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-stone-900">{run.agent_name}</span>
                    <span
                      className={
                        run.status === 'COMPLETED' ? 'text-emerald-700' : 'text-rose-700'
                      }
                    >
                      {run.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-400 font-mono">
                    {run.task_id} · {run.started_at?.slice(11, 19)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
