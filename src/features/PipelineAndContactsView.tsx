import React, { useState, useEffect } from 'react';
import {
  Check,
  Send,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  Plus,
  Mail,
  Kanban,
  Ban,
  Loader2,
} from 'lucide-react';
import { statusTone, type BannerTone } from '../lib/ui.ts';

interface PipelineAndContactsProps {
  subView: 'pipeline' | 'outreach';
  onSubViewChange: (view: 'pipeline' | 'outreach') => void;
  applications: any[];
  contacts: any[];
  drafts: any[];
  jobs: any[];
  onUpdateApplicationStatus: (appId: string, newStatus: string, notes: string) => Promise<void>;
  onAddApplicationNote: (appId: string, notes: string) => Promise<void>;
  onResearchContacts: () => Promise<void>;
  onCreateDraft: (contactId: string, jobId: string) => Promise<void>;
  onUpdateDraft: (draftId: string, subject: string, body: string) => Promise<void>;
  onDiscardDraft: (draftId: string) => Promise<void>;
  onApproveDraft: (draftId: string) => Promise<void>;
  onSendDraft: (draftId: string, forceUnverified?: boolean) => Promise<any>;
  onNotify: (tone: BannerTone, text: string) => void;
}

const APPLICATION_STATUSES = [
  'SAVED',
  'READY_TO_APPLY',
  'APPLIED',
  'SHORTLISTED',
  'INTERVIEWING',
  'OFFER',
  'REJECTED',
  'GHOSTED',
  'WITHDRAWN',
  'CLOSED',
];

export const PipelineAndContactsView: React.FC<PipelineAndContactsProps> = ({
  subView,
  onSubViewChange,
  applications,
  contacts,
  drafts,
  jobs,
  onUpdateApplicationStatus,
  onAddApplicationNote,
  onResearchContacts,
  onCreateDraft,
  onUpdateDraft,
  onDiscardDraft,
  onApproveDraft,
  onSendDraft,
  onNotify,
}) => {
  const [selectedAppId, setSelectedAppId] = useState<string | null>(applications[0]?.id || null);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(drafts[0]?.id || null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [creatingDraftFor, setCreatingDraftFor] = useState<string | null>(null);

  const selectedDraft =
    drafts.find((d) => d.id === selectedDraftId) || drafts[0] || null;
  const [editSubject, setEditSubject] = useState<string>(selectedDraft?.subject || '');
  const [editBody, setEditBody] = useState<string>(selectedDraft?.body || '');

  useEffect(() => {
    if (selectedDraft) {
      setEditSubject(selectedDraft.subject || '');
      setEditBody(selectedDraft.body || '');
    } else {
      setEditSubject('');
      setEditBody('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDraft?.id]);

  const handleSelectDraft = (d: any) => {
    setSelectedDraftId(d.id);
    setEditSubject(d.subject);
    setEditBody(d.body);
  };

  const selectedApp =
    applications.find((a) => a.id === selectedAppId) || applications[0] || null;

  const handleTransition = async (appId: string, nextStatus: string) => {
    setBusy(true);
    try {
      await onUpdateApplicationStatus(appId, nextStatus, statusNote);
      setStatusNote('');
      onNotify('success', `Application moved to ${nextStatus}.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Status transition failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp || !statusNote.trim()) return;
    setBusy(true);
    try {
      await onAddApplicationNote(selectedApp.id, statusNote.trim());
      setStatusNote('');
      onNotify('success', 'Activity note added to timeline.');
    } catch (err: any) {
      onNotify('error', err.message || 'Could not add note.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (draftId: string) => {
    setBusy(true);
    try {
      if (
        selectedDraft &&
        selectedDraft.id === draftId &&
        (selectedDraft.subject !== editSubject || selectedDraft.body !== editBody)
      ) {
        await onUpdateDraft(draftId, editSubject, editBody);
      }
      await onApproveDraft(draftId);
      onNotify('success', 'Draft approved. Ready to send via server or Gmail.');
    } catch (err: any) {
      onNotify('error', err.message || 'Approval failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async (draftId: string) => {
    setBusy(true);
    try {
      await onDiscardDraft(draftId);
      onNotify('info', 'Draft discarded.');
    } catch (err: any) {
      onNotify('error', err.message || 'Discard failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraftForContact = async (contactId: string, jobId: string) => {
    setCreatingDraftFor(contactId);
    try {
      await onCreateDraft(contactId, jobId);
      onNotify('success', 'Draft generated (Pending Approval).');
    } catch (err: any) {
      onNotify('error', err.message || 'Draft generation failed.');
    } finally {
      setCreatingDraftFor(null);
    }
  };

  const handleSend = async (draftId: string, forceUnverified = false) => {
    setBusy(true);
    try {
      const resData = await onSendDraft(draftId, forceUnverified);
      onNotify('success', resData?.delivery_note || 'Outreach sent.');
    } catch (err: any) {
      onNotify('error', err.message || 'Send failed.');
    } finally {
      setBusy(false);
    }
  };

  const currentRecipientEmail = selectedDraft?.contact_email || '';
  const liveMailtoUrl = currentRecipientEmail
    ? `mailto:${encodeURIComponent(currentRecipientEmail)}?subject=${encodeURIComponent(
        editSubject || selectedDraft?.subject || ''
      )}&body=${encodeURIComponent(editBody || selectedDraft?.body || '')}`
    : null;
  const liveGmailUrl = currentRecipientEmail
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
        currentRecipientEmail
      )}&su=${encodeURIComponent(editSubject || selectedDraft?.subject || '')}&body=${encodeURIComponent(
        editBody || selectedDraft?.body || ''
      )}`
    : null;

  return (
    <div className="space-y-5">
      {/* Sub-navigation Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-amber-200/80">
        <div className="inline-flex p-1 bg-amber-100/70 border border-amber-200/80 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => onSubViewChange('pipeline')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              subView === 'pipeline'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Application Pipeline ({applications.length})
          </button>
          <button
            type="button"
            onClick={() => onSubViewChange('outreach')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              subView === 'outreach'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Contacts &amp; Outreach ({drafts.length})
          </button>
        </div>

        {subView === 'outreach' && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onResearchContacts();
                onNotify('success', 'Contact Finder updated company contact records.');
              } catch (err: any) {
                onNotify('error', err.message || 'Contact Finder failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="px-3.5 py-2 bg-white hover:bg-amber-50 border border-stone-200 text-stone-800 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-700 ${busy ? 'animate-spin' : ''}`} />
            <span>Find Contacts</span>
          </button>
        )}
      </div>

      {/* Subview 1: Application Lifecycle */}
      {subView === 'pipeline' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors ${
                statusFilter === 'ALL'
                  ? 'bg-amber-600 text-white font-semibold'
                  : 'bg-white text-stone-600 border border-stone-200 hover:border-amber-300'
              }`}
            >
              ALL ({applications.length})
            </button>
            {APPLICATION_STATUSES.filter(
              (st) => applications.filter((a) => a.status === st).length > 0
            ).map((st) => {
              const count = applications.filter((a) => a.status === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors ${
                    statusFilter === st
                      ? 'bg-amber-600 text-white font-semibold'
                      : 'bg-white text-stone-600 border border-stone-200 hover:border-amber-300'
                  }`}
                >
                  {st} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
                  Tracked Applications ({applications.length})
                </h2>
              </div>

              {applications.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Kanban className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-medium text-stone-800">No applications tracked yet.</p>
                  <p className="text-xs text-stone-500">
                    Save matches from Private Jobs to track them here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-amber-100">
                  {applications
                    .filter((app) => statusFilter === 'ALL' || app.status === statusFilter)
                    .map((app) => {
                      const isSelected = selectedApp?.id === app.id;
                      return (
                        <div
                          key={app.id}
                          onClick={() => setSelectedAppId(app.id)}
                          className={`p-4 cursor-pointer transition-colors ${
                            isSelected ? 'bg-amber-50/90' : 'hover:bg-amber-50/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1">
                              <h3 className="text-sm font-semibold text-stone-900">
                                {app.job_title}
                              </h3>
                              <div className="text-xs text-stone-600 flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-stone-900">
                                  {app.company_name}
                                </span>
                                <span>·</span>
                                <span>{app.work_mode}</span>
                                <span>·</span>
                                <span className="font-mono tabular-nums">
                                  Score: {app.score ?? '—'}/100
                                </span>
                              </div>
                              {app.follow_up_at && (() => {
                                const isDue =
                                  ['APPLIED', 'SHORTLISTED', 'INTERVIEWING'].includes(app.status) &&
                                  Date.parse(app.follow_up_at) <= Date.now();
                                return (
                                  <p
                                    className={`text-[11px] font-mono tabular-nums ${
                                      isDue ? 'text-amber-700 font-semibold' : 'text-stone-400'
                                    }`}
                                  >
                                    Follow-up {isDue ? 'due' : 'scheduled'}:{' '}
                                    {app.follow_up_at.slice(0, 10)}
                                  </p>
                                );
                              })()}
                            </div>

                            <span
                              className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border shrink-0 ${statusTone(
                                app.status
                              )}`}
                            >
                              {app.status}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
              {selectedApp ? (
                <>
                  <div className="border-b border-amber-100 pb-3 space-y-1.5">
                    <span className="text-xs text-stone-500">{selectedApp.company_name}</span>
                    <h2 className="text-base font-bold text-stone-900">{selectedApp.job_title}</h2>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-stone-600">
                        Status: <strong className="text-amber-800">{selectedApp.status}</strong>
                      </span>
                      {(selectedApp.job_apply_url || selectedApp.company_career_page) && (
                        <a
                          href={selectedApp.job_apply_url || selectedApp.company_career_page}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-700 hover:underline inline-flex items-center gap-1 font-semibold"
                        >
                          <span>Open Listing</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-stone-700">
                      Move Stage
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {APPLICATION_STATUSES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy || selectedApp.status === st}
                          onClick={() => handleTransition(selectedApp.id, st)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors ${
                            selectedApp.status === st
                              ? 'bg-amber-600 text-white font-semibold'
                              : 'bg-amber-50/40 hover:bg-amber-100 text-stone-700 border border-amber-200/80'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={handleAddNote}
                    className="space-y-2 pt-2 border-t border-amber-100"
                  >
                    <label className="block text-xs font-semibold text-stone-700">
                      Log Activity Note
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={statusNote}
                        onChange={(e) => setStatusNote(e.target.value)}
                        placeholder="e.g. Completed technical screen..."
                        className="flex-1 px-3 py-1.5 bg-amber-50/30 border border-stone-200 rounded-xl text-xs text-stone-900"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium rounded-xl shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </form>

                  <div className="pt-3 border-t border-amber-100 space-y-2">
                    <h3 className="text-xs font-semibold text-stone-700">
                      History ({selectedApp.history?.length || 0})
                    </h3>
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {(selectedApp.history || []).map((ev: any) => (
                        <div
                          key={ev.id}
                          className="p-2.5 rounded-xl bg-amber-50/40 border border-amber-100 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between font-mono text-[11px] text-stone-500">
                            <span>
                              {ev.old_status
                                ? `${ev.old_status} → ${ev.new_status}`
                                : ev.new_status}
                            </span>
                            <span className="tabular-nums">
                              {ev.occurred_at.slice(0, 19).replace('T', ' ')}
                            </span>
                          </div>
                          <p className="text-stone-700">{ev.notes}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-stone-500 py-8 text-center">
                  Select an application to manage its stage.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Subview 2: Contacts & Outreach */}
      {subView === 'outreach' && (
        <div className="space-y-5">
          <div className="bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
                Company Contacts ({contacts.length})
              </h2>
              <span className="text-[11px] text-stone-500">
                Unverified emails stay gated until manually confirmed
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-amber-100 text-[11px] font-semibold text-stone-500 bg-amber-50/20">
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Company</th>
                    <th className="py-3 px-4">Email &amp; Status</th>
                    <th className="py-3 px-4 text-right">Outreach</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {contacts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 px-4 text-center text-stone-500">
                        No contacts discovered yet.
                      </td>
                    </tr>
                  ) : (
                    contacts.map((ct) => {
                      const companyJob = jobs.find((j) => j.company_id === ct.company_id);
                      return (
                        <tr key={ct.id} className="hover:bg-amber-50/40">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-stone-900">{ct.name}</div>
                            <div className="text-stone-500">{ct.designation}</div>
                          </td>
                          <td className="py-3 px-4 font-medium text-stone-800">
                            {ct.company_name}
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <span className="text-stone-800">{ct.email || 'Not Published'}</span>
                            <span className="text-stone-400"> · </span>
                            <span
                              className={
                                ct.email_status === 'VERIFIED' ||
                                ct.email_status === 'PUBLICLY_LISTED'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }
                            >
                              {ct.email_status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {companyJob ? (
                              <button
                                type="button"
                                disabled={busy || creatingDraftFor === ct.id}
                                onClick={() => handleCreateDraftForContact(ct.id, companyJob.id)}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 text-amber-900 rounded-lg text-xs font-medium inline-flex items-center gap-1"
                              >
                                {creatingDraftFor === ct.id ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Plus className="w-3 h-3" />
                                )}
                                <span>Draft</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-stone-400">No job yet</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 bg-white border border-amber-200/80 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/40">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
                  Outreach Draft Queue ({drafts.length})
                </h3>
              </div>
              <div className="divide-y divide-amber-100">
                {drafts.length === 0 ? (
                  <p className="p-6 text-center text-xs text-stone-500">
                    No drafts yet. Click Draft on a contact or job.
                  </p>
                ) : (
                  drafts.map((dr) => {
                    const isSel = selectedDraft?.id === dr.id;
                    return (
                      <div
                        key={dr.id}
                        onClick={() => handleSelectDraft(dr)}
                        className={`p-4 cursor-pointer transition-colors ${
                          isSel ? 'bg-amber-50/90' : 'hover:bg-amber-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-stone-900">
                              {dr.contact_name}
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {dr.company_name} · {dr.job_title}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono font-semibold ${
                              dr.status === 'SENT'
                                ? 'text-emerald-700'
                                : dr.status === 'APPROVED'
                                ? 'text-sky-700'
                                : dr.status === 'DISCARDED'
                                ? 'text-stone-400'
                                : 'text-amber-700'
                            }`}
                          >
                            {dr.status}
                          </span>
                        </div>
                        <p className="text-xs text-stone-600 truncate mt-1">{dr.subject}</p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-amber-200/80 rounded-2xl p-5 shadow-sm space-y-4">
              {selectedDraft ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-amber-100">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-bold text-stone-900">
                        {selectedDraft.contact_name} ({selectedDraft.contact_designation})
                      </h3>
                      <p className="text-xs text-stone-500 font-mono">
                        To: <span className="text-stone-900">{selectedDraft.contact_email || 'UNPUBLISHED'}</span> ·{' '}
                        <span className="text-amber-700">{selectedDraft.contact_email_status}</span>
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-amber-800">
                      {selectedDraft.status}
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block text-stone-700 font-medium mb-1">Subject</label>
                      <input
                        type="text"
                        disabled={selectedDraft.status === 'SENT'}
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        className="w-full px-3 py-2 bg-amber-50/30 border border-stone-200 rounded-xl text-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-stone-700 font-medium mb-1">Body</label>
                      <textarea
                        rows={7}
                        disabled={selectedDraft.status === 'SENT'}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        className="w-full px-3 py-2 bg-amber-50/30 border border-stone-200 rounded-xl text-stone-900 leading-relaxed"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-100">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedDraft.status !== 'SENT' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await onUpdateDraft(selectedDraft.id, editSubject, editBody);
                                onNotify('success', 'Draft edits saved.');
                              } catch (err: any) {
                                onNotify('error', err.message || 'Save failed.');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-medium rounded-xl"
                          >
                            Save Edits
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDiscard(selectedDraft.id)}
                            className="px-3 py-1.5 bg-white hover:bg-rose-50 border border-stone-200 text-stone-600 hover:text-rose-700 text-xs font-medium rounded-xl inline-flex items-center gap-1"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Discard</span>
                          </button>
                        </>
                      )}

                      {(selectedDraft.status === 'PENDING_APPROVAL' ||
                        selectedDraft.status === 'FAILED') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprove(selectedDraft.id)}
                          className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Approve Draft</span>
                        </button>
                      )}

                      {selectedDraft.status === 'APPROVED' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSend(selectedDraft.id)}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Send Email</span>
                          </button>
                          {(selectedDraft.contact_email_status === 'INFERRED' ||
                            selectedDraft.contact_email_status === 'NOT_FOUND') && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSend(selectedDraft.id, true)}
                              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-medium rounded-xl inline-flex items-center gap-1"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Send Unverified</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {selectedDraft.status !== 'PENDING_APPROVAL' && currentRecipientEmail && (
                      <div className="flex items-center gap-2">
                        {liveGmailUrl && (
                          <a
                            href={liveGmailUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-medium rounded-xl inline-flex items-center gap-1"
                          >
                            <span>Gmail</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {liveMailtoUrl && (
                          <a
                            href={liveMailtoUrl}
                            className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-medium rounded-xl inline-flex items-center gap-1"
                          >
                            <Mail className="w-3 h-3" />
                            <span>Mail App</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-stone-500 py-8 text-center">
                  Select a draft to review and approve.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
