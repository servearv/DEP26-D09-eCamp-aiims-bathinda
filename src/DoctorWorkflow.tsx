import React, { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  Search, Plus, ChevronDown, ChevronRight, X,
  ArrowRight, AlertTriangle, Eye, Ear, Stethoscope,
  Activity, Check, UserPlus, Calendar, HeartPulse, Scan,
  Users, CheckCircle, Loader2, ClipboardList, FileText, RefreshCw, History
} from 'lucide-react';
import GeneralInfoForm, { GeneralInfoSummary } from './GeneralInfoForm';
import { formatBP } from './lib/vitals';
import { SPECIALTIES, specialtyAppliesTo, SpecialtyIcon } from './constants/specialties';
import { SYMPTOM_CHECKLIST } from './constants/symptoms';
import { clinicalCls as cls, FormSelect, FormInput, SpecialistExamForm } from './components/ExamForms';
import AssessmentTemplatePreview from './components/AssessmentTemplatePreview';

// ── Types ──
type User = { username: string; role: string; name: string; specialization?: string };

interface Student {
  student_id: number; name: string; age: number; dob: string; gender: string;
  student_class: string; section: string; blood_group: string;
  father_name: string; phone: string; is_examined?: number;
  examined_categories?: string;
  registration_number?: string;
  event_id?: number;
}

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const CLASSES = ['', 'Nursery', 'LKG', 'UKG', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const SECTIONS = ['', 'A', 'B', 'C', 'D', 'E'];

const DOMAIN_TAGS = SPECIALTIES.map(s => ({ key: s.key, short: s.short, color: s.tagColor }));

// ── IndexedDB Offline Queue ──
const DB_NAME = 'aiims_offline';
const STORE = 'exam_queue';
function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function queueOperation<T>(operation: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode = 'readonly'): Promise<T> {
  const db = await openIDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = operation(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function queueOffline(payload: any) {
  await queueOperation(store => store.add({ ...payload, queued_at: Date.now() }), 'readwrite');
}

async function queuedFor(username: string) {
  const rows = await queueOperation(store => store.getAll());
  return rows.filter(row => row.doctor_id === username);
}

async function syncOfflineQueue(username: string) {
  for (const item of await queuedFor(username)) {
    const { id, queued_at, ...payload } = item;
    const res = await fetch('/api/health-records/exam', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    if (!res.ok || !(await res.json()).success) throw new Error('Sync failed');
    // The original IndexedDB transaction has closed during the network request.
    await queueOperation(store => store.delete(id), 'readwrite');
  }
}

async function getOfflineQueueCount(username: string): Promise<number> {
  try { return (await queuedFor(username)).length; } catch { return 0; }
}

function DomainProgressBar({ examinedCategories, gender }: { examinedCategories?: string; gender?: string }) {
  const done = new Set((examinedCategories || '').split(',').filter(Boolean));
  return (
    <div className="flex flex-wrap items-center gap-1">
      {DOMAIN_TAGS.filter(d => specialtyAppliesTo(d.key, gender)).map(d => {
        const isDone = done.has(d.key) || done.has('FullExam');
        return (
          <span
            key={d.key}
            className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${isDone ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]' : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#9CA3AF]'
              }`}
          >
            {isDone && <CheckCircle className="h-2.5 w-2.5 text-[#16A34A]" />}
            {d.short}
          </span>
        );
      })}
    </div>
  );
}

// ── Add Student Modal ──
function AddStudentModal({ onClose, onCreated, userId, campId }: {
  onClose: () => void; onCreated: (s: Student) => void; userId: string; campId: number;
}) {
  const [f, setF] = useState({ name: '', age: '', dob: '', gender: '', student_class: '', section: '', blood_group: '', father_name: '', phone: '', registration_number: '' });
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [showSymptoms, setShowSymptoms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  const upd = (k: string, v: string) => {
    setF(p => {
      const next = { ...p, [k]: v };
      // Auto-calc age from DOB
      if (k === 'dob' && v) {
        const today = new Date(); const bd = new Date(v);
        let age = today.getFullYear() - bd.getFullYear();
        const m = today.getMonth() - bd.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
        if (age >= 0) next.age = String(age);
      }
      return next;
    });
    setErrors(p => ({ ...p, [k]: '' }));
  };
  const toggleSymptom = (s: string) => {
    setSymptoms(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);
  };
  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = 'Name is required';
    if (!f.student_class) e.student_class = 'Class is required';
    if (!f.dob) e.dob = 'Date of birth is required';
    if (!f.gender) e.gender = 'Sex is required';
    if (!f.registration_number.trim()) e.registration_number = 'Registration number is required';
    if (f.phone?.trim() && !/^\d{10}$/.test(f.phone.replace(/\D/g, ''))) e.phone = 'Valid 10-digit phone is required';
    setErrors(e); return Object.keys(e).length === 0;
  };
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); if (!validate()) return; setSaving(true);
    try {
      const searchRes = await fetch(`/api/students/search?event_id=${campId}&query=${encodeURIComponent(f.registration_number.trim())}`);
      const searchData = await searchRes.json();
      if (searchData.some((s: any) => s.registration_number === f.registration_number.trim())) {
        setErrors(p => ({ ...p, registration_number: 'Registration number already exists in this camp' }));
        setSaving(false);
        return;
      }

      const res = await fetch('/api/students', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, age: f.age ? parseInt(f.age) : null, user_id: userId, event_id: campId }),
      });
      const data = await res.json();
      if (data.success) {
        if (symptoms.length > 0) {
          await fetch(`/api/students/${data.student.student_id}/general-info`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event_id: campId, symptoms, filled_by: userId }),
          });
        }
        onCreated(data.student); onClose();
      }
    } catch { alert('Error creating student'); }
    finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-2xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto border border-gray-200" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"><X className="w-5 h-5" /></button>
        <h3 className="text-lg font-bold text-gray-900 mb-5 flex items-center"><UserPlus className="w-5 h-5 mr-2 text-blue-600" /> Register New Student</h3>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className={cls.label}>Student Name *</label>
              <input ref={nameRef} value={f.name} onChange={e => upd('name', e.target.value)} required
                className={`${cls.inputLg} ${errors.name ? 'border-red-300 focus:ring-red-500/30 focus:border-red-500' : ''}`} placeholder="Full name" />
              {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
            </div>
            <div>
              <label className={cls.label}>Sex *</label>
              <div className="flex space-x-3 mt-1">
                {[{ v: 'M', label: 'Male' }, { v: 'F', label: 'Female' }].map(opt => (
                  <button key={opt.v} type="button" onClick={() => upd('gender', opt.v)}
                    className={`flex-1 py-2.5 rounded-lg font-semibold text-sm transition-all border flex items-center justify-center space-x-2 ${f.gender === opt.v ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'
                      }`}>
                    {f.gender === opt.v && <Check className="w-3.5 h-3.5" />}<span>{opt.label}</span>
                  </button>
                ))}
              </div>
              {errors.gender && <p className="text-red-500 text-xs mt-1">{errors.gender}</p>}
            </div>
            <div>
              <label className={cls.label}>Class *</label>
              <select value={f.student_class} onChange={e => upd('student_class', e.target.value)}
                className={`${cls.select} w-full ${errors.student_class ? 'border-red-300' : ''}`}>
                {CLASSES.map(o => <option key={o} value={o}>{o || '— Select —'}</option>)}
              </select>
            </div>
            <FormSelect label="Section" value={f.section} onChange={v => upd('section', v)} options={SECTIONS} id="add-section" />
            <FormSelect label="Blood Group" value={f.blood_group} onChange={v => upd('blood_group', v)} options={BLOOD_GROUPS} id="add-bg" />
            <FormInput label="Father's Name" value={f.father_name} onChange={v => upd('father_name', v)} id="add-father" placeholder="Optional" />
            <FormInput label="Registration Number *" value={f.registration_number} onChange={v => upd('registration_number', v)} id="add-reg" placeholder="School reg. number" error={errors.registration_number} />
            <FormInput label="Contact Number" value={f.phone} onChange={v => upd('phone', v)} id="add-phone" placeholder="Optional" type="tel" error={errors.phone} />
            <div>
              <label className={cls.label}>Date of Birth *</label>
              <input type="date" value={f.dob} onChange={e => upd('dob', e.target.value)}
                className={`${cls.input} ${errors.dob ? 'border-red-300' : ''}`} />
              {errors.dob && <p className="text-red-500 text-xs mt-1">{errors.dob}</p>}
            </div>
          </div>

          {/* Symptoms Checklist */}
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <button type="button" onClick={() => setShowSymptoms(!showSymptoms)}
              className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
              <div className="flex items-center space-x-2">
                <ClipboardList className="w-4 h-4 text-amber-500" />
                <span className="text-sm font-semibold text-gray-700">Observed Symptoms</span>
                {symptoms.length > 0 && (
                  <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded text-xs font-bold">{symptoms.length}</span>
                )}
              </div>
              {showSymptoms ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
            </button>
            {showSymptoms && (
              <div className="px-4 pb-4 border-t border-gray-100 pt-3">
                <p className="text-xs text-gray-500 mb-2">Check all symptoms observed in the child:</p>
                <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto">
                  {SYMPTOM_CHECKLIST.map(symptom => {
                    const active = symptoms.includes(symptom);
                    return (
                      <button key={symptom} type="button" onClick={() => toggleSymptom(symptom)}
                        className={`flex items-center space-x-2.5 px-3 py-2 rounded-lg text-xs text-left transition-all border ${active ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-white text-gray-600 border-gray-100 hover:border-gray-300'
                          }`}>
                        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${active ? 'bg-amber-500 border-amber-500' : 'border-gray-300'
                          }`}>
                          {active && <Check className="w-2.5 h-2.5 text-white" />}
                        </div>
                        <span>{symptom}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button type="submit" disabled={saving}
            className={`w-full ${cls.btnPrimary} py-3.5 text-base disabled:opacity-50`}>
            {saving ? 'Saving...' : 'Register & Continue →'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════
// ██ ACTIVE CAMPS DIRECTORY
// ════════════════════════════════════════════════
function ActiveCampsDirectory({ user, onVolunteer, onPreviewTemplate }: { user: User; onVolunteer: (campId: number, campName: string, schoolId?: number) => void; onPreviewTemplate: () => void; }) {
  const [camps, setCamps] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<number | null>(null);
  useEffect(() => {
    fetch('/api/events/active').then(r => r.json()).then(data => { setCamps(Array.isArray(data) ? data : []); setLoading(false); }).catch(() => setLoading(false));
  }, []);
  const formatDate = (d: string) => {
    if (!d) return ''; const dt = new Date(d); if (isNaN(dt.getTime())) return d;
    return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getFullYear()).slice(-2)}`;
  };
  const handleVolunteer = async (camp: any) => {
    setJoining(camp.event_id);
    try {
      await fetch(`/api/events/${camp.event_id}/volunteer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user.username, category: user.role }),
      });
      onVolunteer(camp.event_id, camp.school_name, camp.school_id);
    } catch { alert('Failed to join camp'); } finally { setJoining(null); }
  };

  const [searchQuery, setSearchQuery] = useState('');
  const filteredCamps = camps.filter(c => (c.school_name || '').toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div className="clinical-camps flex-1 min-h-0 overflow-y-auto w-full max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 pt-2 border-b border-gray-100 pb-6">
        <div>
          <h2 className="text-3xl font-bold text-gray-900 tracking-tight">Screening Camps</h2>
          <p className="text-gray-500 text-sm mt-1.5">Select an active camp to begin clinical screening, or preview assessment templates.</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <button
            type="button"
            onClick={onPreviewTemplate}
            className={`${cls.btnSecondary} inline-flex items-center justify-center gap-2 text-sm px-4 py-2.5 rounded-xl font-semibold whitespace-nowrap border-gray-200 shadow-sm`}
          >
            <Eye className="w-4 h-4 text-[#2563EB]" />
            <span>Assessment Templates</span>
          </button>
          <div className="relative w-full md:w-80 flex-shrink-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 w-4.5 h-4.5" />
            <input
              type="text"
              placeholder="Search camps..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`${cls.input} pl-11 py-2.5 bg-white shadow-sm border-gray-200 text-sm w-full`}
            />
          </div>
        </div>
      </div>

      {loading ? <div className="text-center py-12 text-gray-400">Loading camps...</div>
        : filteredCamps.length === 0 ? (
          <div className="bg-white p-12 rounded-2xl border border-gray-100 text-center w-full shadow-sm space-y-4">
            <Calendar className="w-12 h-12 text-gray-300 mx-auto" />
            <div>
              <p className="text-gray-500 font-medium">No active camps available.</p>
              {searchQuery && <p className="text-gray-400 text-sm mt-1">Try adjusting your search query.</p>}
            </div>
            <button
              type="button"
              onClick={onPreviewTemplate}
              className={`${cls.btnPrimary} inline-flex items-center gap-2 text-sm px-5 py-2.5 rounded-xl font-semibold`}
            >
              <Eye className="w-4 h-4" />
              <span>View Assessment &amp; Questions Template</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredCamps.map((camp: any) => (
              <div key={camp.event_id} className="w-full text-left bg-white rounded-2xl border border-gray-200 hover:border-blue-300 transition-all p-5 hover:shadow-md group">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">

                  {/* Left region: Icon + School Name & Date */}
                  <div className="flex items-center space-x-5 flex-1 min-w-0">
                    <div className="w-14 h-14 rounded-2xl bg-blue-50/80 flex items-center justify-center flex-shrink-0 border border-blue-100/50 group-hover:scale-105 transition-transform">
                      <Calendar className="w-6 h-6 text-blue-600" />
                    </div>
                    <div className="min-w-0 truncate">
                      <h3 className="text-gray-900 font-bold text-lg truncate pr-4">{camp.school_name}</h3>
                      <div className="flex items-center space-x-3 text-sm text-gray-500 mt-1">
                        <span className="flex items-center font-medium bg-gray-50 px-2.5 py-0.5 rounded-md border border-gray-100">
                          <Calendar className="w-3.5 h-3.5 mr-1.5 text-gray-400" />
                          {formatDate(camp.start_date)}{camp.end_date && ` → ${formatDate(camp.end_date)}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right region: Metrics & Actions */}
                  <div className="flex flex-wrap md:flex-nowrap items-center gap-6 md:gap-8 flex-shrink-0">

                    {/* Detailed Stats */}
                    <div className="flex items-center gap-6 hidden sm:flex border-r border-gray-100 pr-8">
                      <div className="flex flex-col justify-center">
                        <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-0.5 text-center">Staff</span>
                        <span className="text-sm font-semibold text-gray-700 flex items-center justify-center">
                          <Users className="w-4 h-4 mr-1.5 text-blue-400/80" />
                          {camp.volunteer_count ?? 0}
                        </span>
                      </div>
                      <div className="flex flex-col justify-center">
                        <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-0.5 text-center">Screened</span>
                        <span className="text-sm font-semibold text-gray-700 flex items-center justify-center bg-emerald-50 px-2 rounded font-mono text-emerald-700">
                          {camp.screened_count ?? 0} / {camp.student_count ?? 0}
                        </span>
                      </div>
                    </div>

                    {/* Actions Area */}
                    <div className="flex items-center space-x-4">
                      <span className={`px-4 py-1.5 rounded-lg text-xs font-bold border ${(camp.computed_status || camp.tag) === 'Ongoing' ? 'bg-emerald-50 text-emerald-600 border-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.1)]' : (camp.computed_status || camp.tag) === 'Completed' ? 'bg-gray-50 text-gray-500 border-gray-200' : 'bg-blue-50 text-blue-600 border-blue-200'}`}>
                        {(camp.computed_status || camp.tag) === 'Ongoing' ? 'Live' : (camp.computed_status || camp.tag)}
                      </span>
                      <button onClick={() => handleVolunteer(camp)} disabled={joining === camp.event_id}
                        className={`${cls.btnPrimary} flex items-center space-x-2 text-sm px-6 py-2.5 rounded-xl disabled:opacity-50 font-bold transition-all`}>
                        <span>{joining === camp.event_id ? 'Joining...' : 'Join Camp'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

// ── Other Specialists' Records (Read-Only) ──
function RecordField({ label, value, className = '' }: { label: string; value?: string; className?: string }) {
  if (!value) return null;
  return (
    <div className={className}>
      <span className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">{label}</span>
      <p className="text-sm text-gray-700 mt-0.5 leading-snug">{value}</p>
    </div>
  );
}

function RecordPill({ label, color }: { label: string; color: string }) {
  return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${color}`}>{label}</span>;
}

function StatusBadge({ status }: { status: string }) {
  const cfg = status === 'N'
    ? { label: '✓ Normal', bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200' }
    : status === 'O'
      ? { label: '⦿ Observation', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' }
      : status === 'R'
        ? { label: '⚑ Referred', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' }
        : { label: status || '—', bg: 'bg-gray-50', text: 'text-gray-500', border: 'border-gray-200' };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-bold border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
      {cfg.label}
    </span>
  );
}

function RemarksBlock({ data }: { data: any }) {
  const hasRemarks = data.remarks || data.clinicalFindings || data.diagnosis || data.referralReason;
  if (!hasRemarks) return null;
  return (
    <div className="mt-2.5 pt-2 border-t border-gray-100 space-y-1">
      {data.clinicalFindings && (
        <p className="text-xs text-gray-500"><span className="text-gray-400 font-medium">Findings:</span> {data.clinicalFindings}</p>
      )}
      {data.diagnosis && (
        <p className="text-xs text-gray-500"><span className="text-gray-400 font-medium">Diagnosis:</span> {data.diagnosis}</p>
      )}
      {data.remarks && (
        <p className="text-xs text-gray-500 italic">"{data.remarks}"</p>
      )}
      {data.referralReason && (
        <p className="text-xs text-gray-500"><span className="text-gray-400 font-medium">Referral:</span> {data.referralReason}</p>
      )}
      {data.referralDept && (
        <p className="text-xs text-gray-500"><span className="text-gray-400 font-medium">Refer to:</span> {data.referralDept}</p>
      )}
      {data.urgency && (
        <p className="text-xs text-gray-500"><span className="text-gray-400 font-medium">Urgency:</span> {data.urgency}</p>
      )}
      {(data.medicines || []).length > 0 && (
        <div className="text-xs text-gray-500">
          <span className="text-gray-400 font-medium">Rx:</span>
          {data.medicines.map((m: any, i: number) => (
            <span key={i} className="ml-1">{m.name} {m.dosage} {m.frequency}{m.duration ? ` ×${m.duration}` : ''}{i < data.medicines.length - 1 ? ',' : ''}</span>
          ))}
        </div>
      )}
      {data.advice && (
        <p className="text-xs text-gray-500"><span className="text-gray-400 font-medium">Advice:</span> {data.advice}</p>
      )}
    </div>
  );
}

// ── Specialist-Specific Read-Only Cards ──

function EyeRecordCard({ d }: { d: any }) {
  const eyeComplaints = d.eyeComplaints || { complaints: [], otherComplaint: '' };
  const hasComplaints = (eyeComplaints.complaints || []).length > 0 || eyeComplaints.otherComplaint;
  
  return (
    <div className="space-y-2">
      {/* Chief Complaints */}
      {hasComplaints && (
        <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-blue-600 uppercase tracking-wider block mb-1.5">Chief Complaints</span>
          {(eyeComplaints.complaints || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {(eyeComplaints.complaints || []).map((c: any, i: number) => (
                <span key={i} className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-md font-medium">
                  {c.complaint}{c.side && c.complaint !== 'Spectacles' ? ` (${c.side === 'both' ? 'B/L' : c.side === 'left' ? 'L' : 'R'})` : ''}
                </span>
              ))}
            </div>
          )}
          {eyeComplaints.otherComplaint && (
            <p className="text-xs text-blue-800 mt-1"><span className="font-semibold">Other:</span> {eyeComplaints.otherComplaint}</p>
          )}
        </div>
      )}
      
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-green-50 border border-green-100 rounded-lg px-3 py-2 text-center">
          <span className="text-[10px] text-green-600 uppercase tracking-wider block">Right Eye</span>
          <span className="text-base font-bold text-green-800 mt-0.5 block">{d.rightEye || '—'}</span>
        </div>
        <div className="bg-green-50 border border-green-100 rounded-lg px-3 py-2 text-center">
          <span className="text-[10px] text-green-600 uppercase tracking-wider block">Left Eye</span>
          <span className="text-base font-bold text-green-800 mt-0.5 block">{d.leftEye || '—'}</span>
        </div>
        <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 text-center">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider block">Spectacles</span>
          <span className={`text-sm font-bold mt-0.5 block ${d.accessories === 'Yes' ? 'text-blue-600' : 'text-gray-400'}`}>
            {d.accessories === 'Yes' ? '🤓 Yes' : d.accessories === 'No' ? 'No' : '—'}
          </span>
        </div>
      </div>
      <RemarksBlock data={d} />
    </div>
  );
}

function DentalRecordCard({ d }: { d: any }) {
  const dentalComplaints = d.dentalComplaints || { complaints: [], affectedTeeth: [], otherComplaint: '' };
  const hasComplaints = (dentalComplaints.complaints || []).length > 0 || (dentalComplaints.affectedTeeth || []).length > 0 || dentalComplaints.otherComplaint;
  
  return (
    <div className="space-y-2">
      {/* Chief Complaints */}
      {hasComplaints && (
        <div className="bg-sky-50 border border-sky-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-sky-600 uppercase tracking-wider block mb-1.5">Chief Complaints</span>
          {(dentalComplaints.complaints || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {(dentalComplaints.complaints || []).map((c: string, i: number) => (
                <span key={i} className="text-[10px] bg-sky-100 text-sky-800 px-2 py-0.5 rounded-md font-medium">{c}</span>
              ))}
            </div>
          )}
          {(dentalComplaints.affectedTeeth || []).length > 0 && (
            <p className="text-xs text-sky-800 mt-1">
              <span className="font-semibold">Affected Teeth:</span> {(dentalComplaints.affectedTeeth || []).sort((a: number, b: number) => a - b).join(', ')}
            </p>
          )}
          {dentalComplaints.otherComplaint && (
            <p className="text-xs text-sky-800 mt-1"><span className="font-semibold">Other:</span> {dentalComplaints.otherComplaint}</p>
          )}
        </div>
      )}
      
      {d.teethGums && (
        <div className="bg-sky-50 border border-sky-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-sky-600 uppercase tracking-wider">Teeth & Gums Findings</span>
          <p className="text-sm text-sky-800 mt-1 font-medium">{d.teethGums}</p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-gray-400">Implants</span>
          <span className={`text-xs font-bold ${d.implants === 'Yes' ? 'text-sky-600' : 'text-gray-400'}`}>{d.implants || '—'}</span>
        </div>
        <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 flex items-center justify-between">
          <span className="text-xs text-gray-400">Braces</span>
          <span className={`text-xs font-bold ${d.braces === 'Yes' ? 'text-sky-600' : 'text-gray-400'}`}>{d.braces || '—'}</span>
        </div>
      </div>
      <RemarksBlock data={d} />
    </div>
  );
}

function ENTRecordCard({ d }: { d: any }) {
  const entComplaints = d.entComplaints || {
    ear: { complaints: [], otherComplaint: '' },
    nose: { complaints: [], otherComplaint: '' },
    throat: { complaints: [], otherComplaint: '' },
  };
  
  const hasEarComplaints = (entComplaints.ear.complaints || []).length > 0 || entComplaints.ear.otherComplaint;
  const hasNoseComplaints = (entComplaints.nose.complaints || []).length > 0 || entComplaints.nose.otherComplaint;
  const hasThroatComplaints = (entComplaints.throat.complaints || []).length > 0 || entComplaints.throat.otherComplaint;
  
  return (
    <div className="space-y-2">
      {/* Ear Chief Complaints */}
      {hasEarComplaints && (
        <div className="bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-amber-600 uppercase tracking-wider block mb-1.5">👂 Ear Complaints</span>
          {(entComplaints.ear.complaints || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {(entComplaints.ear.complaints || []).map((c: any, i: number) => (
                <span key={i} className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-medium">
                  {c.complaint}{c.side ? ` (${c.side === 'both' ? 'B/L' : c.side === 'left' ? 'L' : 'R'})` : ''}
                </span>
              ))}
            </div>
          )}
          {entComplaints.ear.otherComplaint && (
            <p className="text-xs text-amber-800 mt-1"><span className="font-semibold">Other:</span> {entComplaints.ear.otherComplaint}</p>
          )}
        </div>
      )}
      
      {/* Nose Chief Complaints */}
      {hasNoseComplaints && (
        <div className="bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-amber-600 uppercase tracking-wider block mb-1.5">👃 Nose Complaints</span>
          {(entComplaints.nose.complaints || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {(entComplaints.nose.complaints || []).map((c: string, i: number) => (
                <span key={i} className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-medium">{c}</span>
              ))}
            </div>
          )}
          {entComplaints.nose.otherComplaint && (
            <p className="text-xs text-amber-800 mt-1"><span className="font-semibold">Other:</span> {entComplaints.nose.otherComplaint}</p>
          )}
        </div>
      )}
      
      {/* Throat Chief Complaints */}
      {hasThroatComplaints && (
        <div className="bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-amber-600 uppercase tracking-wider block mb-1.5">🗣️ Throat Complaints</span>
          {(entComplaints.throat.complaints || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {(entComplaints.throat.complaints || []).map((c: string, i: number) => (
                <span key={i} className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-medium">{c}</span>
              ))}
            </div>
          )}
          {entComplaints.throat.otherComplaint && (
            <p className="text-xs text-amber-800 mt-1"><span className="font-semibold">Other:</span> {entComplaints.throat.otherComplaint}</p>
          )}
        </div>
      )}
      
      {/* Examination Findings */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: '👂 Ear', value: d.ear, key: 'ear' },
          { label: '👃 Nose', value: d.nose, key: 'nose' },
          { label: '🗣 Throat', value: d.throat, key: 'throat' },
        ].map(item => (
          <div key={item.key} className="bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
            <span className="text-[10px] text-amber-600 uppercase tracking-wider block">Findings</span>
            <p className="text-sm text-amber-800 mt-1 font-medium leading-snug">{item.value || 'NAD'}</p>
          </div>
        ))}
      </div>
      <RemarksBlock data={d} />
    </div>
  );
}

function SkinRecordCard({ d }: { d: any }) {
  const skinComplaints = d.skinComplaints || { complaints: [], otherComplaint: '' };
  const hasComplaints = (skinComplaints.complaints || []).length > 0 || skinComplaints.otherComplaint;
  
  return (
    <div className="space-y-2">
      {/* Chief Complaints */}
      {hasComplaints && (
        <div className="bg-violet-50 border border-violet-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-violet-600 uppercase tracking-wider block mb-1.5">Chief Complaints</span>
          {(skinComplaints.complaints || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mb-1">
              {(skinComplaints.complaints || []).map((c: string, i: number) => (
                <span key={i} className="text-[10px] bg-violet-100 text-violet-800 px-2 py-0.5 rounded-md font-medium">{c}</span>
              ))}
            </div>
          )}
          {skinComplaints.otherComplaint && (
            <p className="text-xs text-violet-800 mt-1"><span className="font-semibold">Other:</span> {skinComplaints.otherComplaint}</p>
          )}
        </div>
      )}
      
      {d.skinExam && (
        <div className="bg-violet-50 border border-violet-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-violet-600 uppercase tracking-wider">Examination Findings</span>
          <p className="text-sm text-violet-800 mt-1 font-medium">{d.skinExam}</p>
        </div>
      )}
      <RemarksBlock data={d} />
    </div>
  );
}

function CommunityMedRecordCard({ d }: { d: any }) {
  const vaccStatus = d.vaccinationStatus || {};
  const vaccEntries = Object.entries(vaccStatus) as [string, string][];
  const vaccColor = (s: string) =>
    s === 'given' ? 'text-green-700 bg-green-50 border-green-200' :
      s === 'not_given' ? 'text-red-700 bg-red-50 border-red-200' :
        'text-gray-500 bg-gray-50 border-gray-200';
  const vaccIcon = (s: string) => s === 'given' ? '✓' : s === 'not_given' ? '✗' : '?';
  const pastHistory = Array.isArray(d.pastHistory) ? d.pastHistory : [];
  const SYSTEMS = ['locomotor', 'abdomen', 'respiratory', 'cardiovascular', 'cns'];
  const SYSTEM_LABELS: Record<string, string> = {
    locomotor: 'Locomotor', abdomen: 'Abdomen', respiratory: 'Respiratory',
    cardiovascular: 'Cardiovascular', cns: 'CNS'
  };
  const sysEntries = SYSTEMS.filter(s => d[s]).map(s => ({ key: s, val: d[s], detail: d[`${s}Detail`] }));

  return (
    <div className="space-y-2">
      {/* Past History */}
      {(pastHistory.length > 0 || d.pastHistoryOther) && (
        <div className="bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-rose-600 uppercase tracking-wider block mb-1.5">Past History</span>
          {pastHistory.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pastHistory.map((h: string) => (
                <span key={h} className="text-[11px] text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-md font-medium">{h}</span>
              ))}
            </div>
          )}
          {d.pastHistoryOther && <p className="text-xs text-rose-600 mt-1">Other: {d.pastHistoryOther}</p>}
        </div>
      )}

      {/* Vaccinations */}
      {vaccEntries.length > 0 && (
        <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider block mb-1.5">Immunisation</span>
          <div className="grid grid-cols-2 gap-1.5">
            {vaccEntries.map(([name, status]) => (
              <div key={name} className={`flex items-center justify-between px-2 py-1 rounded-md border text-[11px] ${vaccColor(status)}`}>
                <span className="font-medium">{name}</span>
                <span className="font-bold">{vaccIcon(status)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Present Complaint & Medication */}
      {(d.presentComplaint || d.currentMedication) && (
        <div className="grid grid-cols-2 gap-2">
          {d.presentComplaint && (
            <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
              <span className="text-[10px] text-blue-600 uppercase tracking-wider">Present Complaint</span>
              <p className="text-sm text-blue-800 mt-1 font-medium">{d.presentComplaint}</p>
            </div>
          )}
          {d.currentMedication && (
            <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
              <span className="text-[10px] text-blue-600 uppercase tracking-wider">Current Medication</span>
              <p className="text-sm text-blue-800 mt-1 font-medium">{d.currentMedication}</p>
            </div>
          )}
        </div>
      )}

      {/* BP / Pulse */}
      {(formatBP(d) || d.pulse) && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {formatBP(d) && <span><span className="text-gray-400">BP:</span> <span className="font-bold text-gray-700">{formatBP(d)}</span></span>}
          {d.pulse && <span><span className="text-gray-400">Pulse:</span> <span className="font-bold text-gray-700">{d.pulse} /min</span></span>}
        </div>
      )}

      {/* Anaemia */}
      {d.anaemia && (
        <div className="flex items-center space-x-2">
          <span className="text-xs text-gray-400">Anaemia:</span>
          <span className={`text-xs font-bold px-2 py-0.5 rounded-md border ${d.anaemia === 'No' ? 'text-green-700 bg-green-50 border-green-200'
              : d.anaemia === 'Yes' ? 'text-red-700 bg-red-50 border-red-200'
                : 'text-amber-700 bg-amber-50 border-amber-200'
            }`}>{d.anaemia}</span>
        </div>
      )}

      {/* Systemic Examination */}
      {sysEntries.length > 0 && (
        <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider block mb-1.5">Systemic</span>
          <div className="grid grid-cols-1 gap-1">
            {sysEntries.map(s => (
              <div key={s.key} className="flex items-center justify-between py-1 text-xs">
                <span className="text-gray-500 font-medium">{SYSTEM_LABELS[s.key] || s.key}</span>
                <span className={`font-bold px-2 py-0.5 rounded border ${s.val === 'NAD' ? 'text-green-700 bg-green-50 border-green-200' : 'text-red-700 bg-red-50 border-red-200'
                  }`}>
                  {s.val === 'Abnormal' && s.detail ? `Abnormal: ${s.detail}` : s.val}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {d.otherFindings && (
        <RecordField label="Other Findings" value={d.otherFindings} />
      )}

      <RemarksBlock data={d} />
    </div>
  );
}

function ComplaintChips({ block, tone }: { block: any; tone: string }) {
  const list: string[] = Array.isArray(block?.complaints) ? block.complaints : [];
  if (!list.length && !block?.otherComplaint) return null;
  return (
    <div className={`rounded-lg border px-3 py-2 ${tone}`}>
      <span className="block mb-1.5 text-[10px] uppercase tracking-wider opacity-80">Chief Complaints</span>
      {list.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-1">
          {list.map(c => <span key={c} className="rounded-md bg-white/70 px-2 py-0.5 text-[10px] font-medium">{c}</span>)}
        </div>
      )}
      {block?.otherComplaint && <p className="mt-1 text-xs"><span className="font-semibold">Other:</span> {block.otherComplaint}</p>}
    </div>
  );
}

function SystemsSummary({ d }: { d: any }) {
  const rows = ['respiratory', 'cardiovascular', 'abdomen', 'cns'].filter(k => d[k]);
  if (!rows.length) return null;
  const LABEL: Record<string, string> = { respiratory: 'Respiratory', cardiovascular: 'Cardiovascular', abdomen: 'Abdomen', cns: 'CNS' };
  return (
    <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
      <span className="text-[10px] text-gray-500 uppercase tracking-wider block mb-1.5">Systemic</span>
      {rows.map(k => (
        <div key={k} className="flex items-center justify-between py-0.5 text-xs">
          <span className="text-gray-500 font-medium">{LABEL[k]}</span>
          <span className={`font-bold px-2 py-0.5 rounded border ${d[k] === 'NAD' ? 'text-green-700 bg-green-50 border-green-200' : 'text-red-700 bg-red-50 border-red-200'}`}>
            {d[k] === 'Abnormal' && d[`${k}Detail`] ? `Abnormal: ${d[`${k}Detail`]}` : d[k]}
          </span>
        </div>
      ))}
    </div>
  );
}

function PediatricsRecordCard({ d }: { d: any }) {
  return (
    <div className="space-y-2">
      <ComplaintChips block={d.pedComplaints} tone="bg-teal-50 border-teal-100 text-teal-800" />
      <div className="grid grid-cols-2 gap-2">
        <RecordField label="Growth" value={(d.growthFlags || []).join(', ')} />
        <RecordField label="Deficiency signs" value={(d.deficiencySigns || []).join(', ')} />
        <RecordField label="BP / Pulse" value={[formatBP(d), d.pulse ? `${d.pulse} /min` : ''].filter(Boolean).join(' · ')} />
        <RecordField label="Immunisation" value={d.immunisation} />
      </div>
      <SystemsSummary d={d} />
      <RecordField label="Developmental / behavioural" value={d.developmentalConcerns} />
      <RemarksBlock data={d} />
    </div>
  );
}

function OBGYNRecordCard({ d }: { d: any }) {
  const flags = [
    d.dysmenorrhoea === 'Yes' && 'Dysmenorrhoea',
    d.heavyBleeding === 'Yes' && 'Heavy bleeding',
    d.abnormalDischarge === 'Yes' && 'Abnormal discharge',
  ].filter(Boolean).join(', ');
  const menarche = d.menarche === 'Yes' ? `Yes${d.menarcheAge ? ` (age ${d.menarcheAge})` : ''}` : d.menarche;
  const cycles = [d.cycleRegularity, d.cycleLength && `${d.cycleLength}-day cycle`, d.flowDays && `${d.flowDays}-day flow`].filter(Boolean).join(', ');
  return (
    <div className="space-y-2">
      <ComplaintChips block={d.obgComplaints} tone="bg-pink-50 border-pink-100 text-pink-800" />
      <div className="grid grid-cols-2 gap-2">
        <RecordField label="Menarche" value={menarche} />
        <RecordField label="Cycles" value={cycles} />
        <RecordField label="Concerns" value={flags} />
        <RecordField label="Hygiene practice" value={d.hygienePractice} />
        <RecordField label="Anaemia" value={d.anaemia} />
        <RecordField label="Counselling" value={(d.counselling || []).join(', ')} />
      </div>
      <RemarksBlock data={d} />
    </div>
  );
}

/** Fallback for unrecognized specialty — show key-value pairs cleanly. */
function GenericRecordCard({ d }: { d: any }) {
  const entries = Object.entries(d).filter(([k]) => !['status', 'assessment', 'clinicalFindings', 'diagnosis', 'remarks', 'medicines', 'advice', 'referralReason', 'referralDept', 'urgency'].includes(k));
  if (entries.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {entries.map(([k, v]) => {
          if (v === null || v === undefined || v === '') return null;
          let display: string;
          if (Array.isArray(v)) display = v.map(i => typeof i === 'object' ? Object.entries(i).map(([a, b]) => `${a}: ${b}`).join(', ') : String(i)).join(' | ');
          else if (typeof v === 'object') display = Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(', ');
          else display = String(v);
          return <div key={k}><RecordField label={k.replace(/_/g, ' ')} value={display} /></div>;
        })}
      </div>
      <RemarksBlock data={d} />
    </div>
  );
}

function SpecialistRecordBody({ category, d }: { category: string; d: any }) {
  switch (category) {
    case 'Eye_Specialist': return <EyeRecordCard d={d} />;
    case 'Dental': return <DentalRecordCard d={d} />;
    case 'ENT': return <ENTRecordCard d={d} />;
    case 'Skin_Specialist': return <SkinRecordCard d={d} />;
    case 'Community_Medicine': return <CommunityMedRecordCard d={d} />;
    case 'Pediatrics': return <PediatricsRecordCard d={d} />;
    case 'OBGYN': return <OBGYNRecordCard d={d} />;
    default: return <GenericRecordCard d={d} />;
  }
}

// Category metadata (read-only other-records rows)
const SPECIALIST_META: Record<string, { icon: React.ReactNode; label: string }> = {
  Eye_Specialist: { icon: <Eye className="h-4 w-4 text-[#6B7280]" />, label: 'Ophthalmology' },
  Dental: { icon: <span className="text-sm">🦷</span>, label: 'Dental' },
  ENT: { icon: <Ear className="h-4 w-4 text-[#6B7280]" />, label: 'ENT' },
  Skin_Specialist: { icon: <Scan className="h-4 w-4 text-[#6B7280]" />, label: 'Dermatology' },
  Community_Medicine: { icon: <Stethoscope className="h-4 w-4 text-[#6B7280]" />, label: 'Community Medicine' },
  Pediatrics: { icon: <SpecialtyIcon specialty="Pediatrics" className="h-4 w-4 text-[#6B7280]" />, label: 'Paediatrics' },
  OBGYN: { icon: <SpecialtyIcon specialty="OBGYN" className="h-4 w-4 text-[#6B7280]" />, label: 'Obstetrics & Gynaecology' },
};

function OtherRecordsPanel({ studentId, eventId, currentCategory }: {
  studentId: number; eventId: number; currentCategory: string;
}) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/students/${studentId}/all-records?event_id=${eventId}`)
      .then(r => r.json())
      .then(d => { setRecords(d.records || []); setLoading(false); })
      .catch(() => setLoading(false));
  }, [studentId, eventId]);

  // Also listen for real-time updates
  useEffect(() => {
    try {
      const socket = io(window.location.origin, { transports: ['websocket', 'polling'] });
      socket.on('exam_saved', (data: any) => {
        if (data.student_id === studentId || !data.student_id) {
          fetch(`/api/students/${studentId}/all-records?event_id=${eventId}`)
            .then(r => r.json())
            .then(d => setRecords(d.records || []))
            .catch(() => { });
        }
      });
      return () => { socket.disconnect(); };
    } catch { }
  }, [studentId, eventId]);

  const otherRecords = records.filter(r => r.category !== currentCategory);
  const evaluatedCount = otherRecords.length;
  const totalOtherSpecs = Object.keys(SPECIALIST_META).filter(k => k !== currentCategory).length;

  return (
    <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
      <button type="button" onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-left transition-colors hover:bg-[#F3F4F6]">
        <div className="flex min-w-0 items-center gap-3">
          <ClipboardList className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[#1F2937]">Other specialists</span>
            <span className="text-xs text-[#6B7280]">
              {loading ? 'Loading…' : `${evaluatedCount} of ${totalOtherSpecs} completed`}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!loading && evaluatedCount > 0 && (
            <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-xs font-semibold text-[#374151]">
              {evaluatedCount}
            </span>
          )}
          {open ? <ChevronDown className="h-4 w-4 text-[#9CA3AF]" /> : <ChevronRight className="h-4 w-4 text-[#9CA3AF]" />}
        </div>
      </button>

      {open && (
        <div className="divide-y divide-[#F3F4F6]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8">
              <Loader2 className="h-4 w-4 animate-spin text-[#9CA3AF]" />
              <span className="text-sm text-[#6B7280]">Loading…</span>
            </div>
          ) : otherRecords.length === 0 ? (
            <div className="py-8 text-center">
              <ClipboardList className="mx-auto mb-2 h-9 w-9 text-[#E5E7EB]" />
              <p className="text-sm font-medium text-[#6B7280]">No other specialist records yet</p>
              <p className="mt-1 text-xs text-[#9CA3AF]">They appear here when colleagues save an exam</p>
            </div>
          ) : (
            otherRecords.map((r, i) => {
              const d = r.parsed_data || {};
              const meta = SPECIALIST_META[r.category] || {
                icon: <Activity className="h-4 w-4 text-[#6B7280]" />,
                label: r.category.replace(/_/g, ' '),
              };
              const ts = r.timestamp
                ? new Date(r.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                : null;

              return (
                <div key={i} className="bg-[#FAFBFC] px-4 py-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="text-[#9CA3AF]">{meta.icon}</span>
                      <span className="text-sm font-semibold text-[#1F2937]">{meta.label}</span>
                      <span className="truncate text-xs text-[#9CA3AF]">
                        · {r.doctor_name || r.doctor_id || '—'}{ts ? ` · ${ts}` : ''}
                      </span>
                    </div>
                    {d.status ? <StatusBadge status={d.status} /> : null}
                  </div>
                  <div className="rounded-md border border-[#E5E7EB] bg-white px-3 py-2">
                    <SpecialistRecordBody category={r.category} d={d} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

// ── Previous Evaluations Modal (cross-camp) ──
function PreviousEvaluationsModal({ student, schoolId, onClose }: {
  student: Student; schoolId: number | null; onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    if (!student.registration_number || !schoolId) {
      setLoading(false);
      return;
    }
    const params = new URLSearchParams({
      school_id: String(schoolId),
      registration_number: student.registration_number,
      current_event_id: String(student.event_id || ''),
    });
    fetch(`/api/students/previous-records?${params}`)
      .then(r => r.json())
      .then(data => {
        setRecords(data.records || []);
        setEvents(data.events || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [student, schoolId]);

  const formatDate = (d: string) => {
    if (!d) return ''; const dt = new Date(d); if (isNaN(dt.getTime())) return d;
    return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
  };

  const catLabel = (c: string) => c.replace(/_/g, ' ');
  const statusLabel = (s: string) => s === 'N' ? 'Normal' : s === 'O' ? 'Observation' : s === 'R' ? 'Referred' : s;
  const statusColor = (s: string) => s === 'N' ? 'text-emerald-600 bg-emerald-50 border-emerald-200' : s === 'R' ? 'text-red-600 bg-red-50 border-red-200' : 'text-amber-600 bg-amber-50 border-amber-200';

  // Group records by event_id
  const recordsByEvent: Record<number, any[]> = {};
  for (const r of records) {
    const eid = r.event_id;
    if (!recordsByEvent[eid]) recordsByEvent[eid] = [];
    recordsByEvent[eid].push(r);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white border border-gray-200 rounded-2xl w-full max-w-2xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"><X className="w-5 h-5" /></button>
        <h3 className="text-lg font-bold text-gray-900 mb-1 flex items-center">
          <History className="w-5 h-5 mr-2 text-indigo-600" />
          Previous Evaluations
        </h3>
        <p className="text-xs text-gray-500 mb-4">
          {student.name} · Reg: {student.registration_number || '—'}
        </p>

        {loading ? (
          <div className="text-center py-12 text-gray-400 flex items-center justify-center space-x-2">
            <Loader2 className="w-5 h-5 animate-spin" /><span>Loading records...</span>
          </div>
        ) : !student.registration_number ? (
          <div className="text-center py-12">
            <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No registration number assigned.</p>
            <p className="text-gray-400 text-xs mt-1">A registration number is needed to track students across camps.</p>
          </div>
        ) : records.length === 0 ? (
          <div className="text-center py-12">
            <ClipboardList className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No previous evaluations found.</p>
            <p className="text-gray-400 text-xs mt-1">This is the first examination for this student.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {events.map(evt => {
              const evtRecords = recordsByEvent[evt.event_id] || [];
              if (evtRecords.length === 0) return null;
              return (
                <div key={evt.event_id} className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
                  <div className="px-4 py-3 bg-indigo-50 border-b border-gray-200 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Calendar className="w-4 h-4 text-indigo-600" />
                      <span className="text-sm font-bold text-gray-900">{evt.school_name}</span>
                    </div>
                    <span className="text-xs text-gray-500">
                      {formatDate(evt.start_date)}{evt.end_date ? ` → ${formatDate(evt.end_date)}` : ''}
                    </span>
                  </div>
                  {evt.general_info && (evt.general_info.height || evt.general_info.weight) && (
                    <div className="px-4 py-2 border-b border-gray-100 flex items-center space-x-4 text-xs text-gray-500">
                      {evt.general_info.height && <span>Height: <b className="text-gray-700">{evt.general_info.height} cm</b></span>}
                      {evt.general_info.weight && <span>Weight: <b className="text-gray-700">{evt.general_info.weight} kg</b></span>}
                      {evt.general_info.bmi && <span>BMI: <b className="text-gray-700">{evt.general_info.bmi}</b></span>}
                    </div>
                  )}
                  <div className="p-3 space-y-2">
                    {evtRecords.map((r: any, i: number) => {
                      const d = r.parsed_data || {};
                      return (
                        <div key={i} className="bg-white rounded-lg px-3 py-2 border border-gray-100">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-indigo-600">{catLabel(r.category)}</span>
                            <div className="flex items-center space-x-2">
                              {d.status && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${statusColor(d.status)}`}>
                                  {statusLabel(d.status)}
                                </span>
                              )}
                              <span className="text-[10px] text-gray-400">{r.doctor_name || r.doctor_id || '—'}</span>
                            </div>
                          </div>
                          <SpecialistRecordBody category={r.category} d={d} />
                          {d.clinicalFindings && <p className="text-[11px] text-gray-500 mt-1"><span className="text-gray-400 font-medium">Findings:</span> {d.clinicalFindings}</p>}
                          {d.diagnosis && <p className="text-[11px] text-gray-500 mt-0.5"><span className="text-gray-400 font-medium">Dx:</span> {d.diagnosis}</p>}
                          {d.referralReason && <p className="text-[11px] text-gray-500 mt-0.5"><span className="text-gray-400 font-medium">Referral:</span> {d.referralReason}</p>}
                          {(d.medicines || []).length > 0 && (
                            <div className="text-[11px] text-gray-500 mt-0.5">
                              <span className="text-gray-400 font-medium">Rx:</span>
                              {d.medicines.map((m: any, j: number) => (
                                <span key={j} className="ml-1">{m.name} {m.dosage} {m.frequency} {m.duration}{j < d.medicines.length - 1 ? ',' : ''}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════
// ██ MAIN DOCTOR WORKFLOW
// ════════════════════════════════════════════════
export default function DoctorWorkflow({ user }: { user: User }) {
  const [selectedCampId, setSelectedCampId] = useState<number | null>(null);
  const [selectedCampName, setSelectedCampName] = useState('');
  const [selectedCampSchoolId, setSelectedCampSchoolId] = useState<number | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState(false);

  if (!selectedCampId) {
    if (previewTemplate) {
      return (
        <div className="flex-1 min-h-0 overflow-y-auto bg-slate-950 px-4 md:px-8 py-6">
          <AssessmentTemplatePreview
            userRole={user.role}
            userName={user.name}
            onBack={() => setPreviewTemplate(false)}
          />
        </div>
      );
    }
    return (
      <ActiveCampsDirectory
        user={user}
        onVolunteer={(id, name, schoolId) => { setSelectedCampId(id); setSelectedCampName(name); setSelectedCampSchoolId(schoolId ?? null); }}
        onPreviewTemplate={() => setPreviewTemplate(true)}
      />
    );
  }
  return <ClinicalWorkflow user={user} campId={selectedCampId} campName={selectedCampName} campSchoolId={selectedCampSchoolId} onBack={() => { setSelectedCampId(null); setSelectedCampName(''); setSelectedCampSchoolId(null); }} />;
}

// ════════════════════════════════════════════════
// ██ CLINICAL WORKFLOW (3-region workstation layout)
// ════════════════════════════════════════════════
function ClinicalWorkflow({ user, campId, campName, campSchoolId, onBack }: {
  user: User; campId: number; campName: string; campSchoolId: number | null; onBack: () => void;
}) {
  const specialistCategory = user.role;
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPrevEvals, setShowPrevEvals] = useState(false);
  const [filterClass, setFilterClass] = useState('');
  const [filterSection, setFilterSection] = useState('');
  const [filterGender, setFilterGender] = useState('');
  const [filterExamined, setFilterExamined] = useState('');
  const [examData, setExamData] = useState<any>({ status: 'N' });
  const [hasSavedRecord, setHasSavedRecord] = useState(false);
  const [showFullRecord, setShowFullRecord] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'queued' | 'error'>('idle');
  const [online, setOnline] = useState(navigator.onLine);
  const [offlineCount, setOfflineCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDirtyRef = useRef(false);

  // Online/offline logic
  useEffect(() => {
    const checkQueue = async () => setOfflineCount(await getOfflineQueueCount(user.username));
    checkQueue();
    const on = async () => {
      setOnline(true);
      setSyncing(true);
      try { await syncOfflineQueue(user.username); } catch { setSaveStatus('error'); } finally { setSyncing(false); }
      checkQueue();
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const intv = setInterval(checkQueue, 5000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(intv); };
  }, [user.username]);

  const handleManualSync = async () => {
    if (!online) return;
    setSyncing(true);
    setSaveStatus('saving');
    try {
      await syncOfflineQueue(user.username);
      setSaveStatus('idle');
    } catch {
      setSaveStatus('error');
    } finally {
      setOfflineCount(await getOfflineQueueCount(user.username));
      setSyncing(false);
    }
  };

  // Search
  const doSearch = useCallback(async (q?: string) => {
    const query = q ?? searchQuery;
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    if (filterClass) params.set('class', filterClass);
    if (filterSection) params.set('section', filterSection);
    if (filterGender) params.set('gender', filterGender);
    if (filterExamined) params.set('examined', filterExamined);
    params.set('event_id', String(campId));
    try {
      const res = await fetch(`/api/students/search?${params}`);
      if (res.ok) setSearchResults(await res.json());
    } catch { /* ignore network errors */ }
  }, [searchQuery, filterClass, filterSection, filterGender, filterExamined, campId]);

  // Load all students on mount
  useEffect(() => { doSearch(); }, [campId]);
  // Re-fetch when filters change
  useEffect(() => { doSearch(); }, [filterClass, filterSection, filterGender, filterExamined]);

  // Real-time Socket.IO listener for live updates
  useEffect(() => {
    try {
      const socket = io(window.location.origin, { transports: ['websocket', 'polling'] });
      const refresh = (data: any) => {
        if (!data?.event_id || data.event_id === campId) doSearch();
      };
      socket.on('student_created', refresh);
      socket.on('students_bulk_created', refresh);
      socket.on('exam_saved', refresh);
      return () => { socket.disconnect(); };
    } catch { }
  }, [campId, doSearch]);

  const markStudentExaminedLocally = useCallback((studentId: number) => {
    const mergeCats = (prev?: string) => {
      const set = new Set((prev || '').split(',').filter(Boolean));
      set.add(specialistCategory);
      return Array.from(set).join(',');
    };
    setSelectedStudent(prev =>
      prev && prev.student_id === studentId
        ? { ...prev, is_examined: 1, examined_categories: mergeCats(prev.examined_categories) }
        : prev,
    );
    setSearchResults(prev =>
      prev.map(st =>
        st.student_id === studentId
          ? { ...st, is_examined: 1, examined_categories: mergeCats(st.examined_categories) }
          : st,
      ),
    );
  }, [specialistCategory]);

  // Save exam data for a given student
  const saveExamForStudent = useCallback(async (studentObj: Student, data: any) => {
    setSaveStatus('saving');
    const payload = {
      student_id: studentObj.student_id,
      event_id: campId,
      doctor_id: user.username,
      specialist_category: specialistCategory,
      exam_data: data,
    };
    try {
      if (online) {
        const res = await fetch('/api/health-records/exam', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        const result = await res.json();
        if (result.success) {
          isDirtyRef.current = false;
          setHasSavedRecord(true);
          markStudentExaminedLocally(studentObj.student_id);
          setSaveStatus('saved');
          setTimeout(() => setSaveStatus('idle'), 2000);
          return true;
        }
        setSaveStatus('error');
        return false;
      } else {
        await queueOffline(payload);
        isDirtyRef.current = false;
        setSaveStatus('queued');
        setTimeout(() => setSaveStatus('idle'), 2000);
        return true;
      }
    } catch {
      if (online) {
        try {
          await queueOffline(payload);
          isDirtyRef.current = false;
          setSaveStatus('queued');
          return true;
        } catch { /* Neither the server nor local storage accepted the exam. */ }
      }
      setSaveStatus('error');
      return false;
    }
  }, [campId, user.username, specialistCategory, online, markStudentExaminedLocally]);

  const flushPendingSave = useCallback(async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (selectedStudent && isDirtyRef.current) {
      return saveExamForStudent(selectedStudent, examData);
    }
    return true;
  }, [selectedStudent, examData, saveExamForStudent]);

  // Load existing exam data when student selected
  const selectStudent = async (s: Student) => {
    if (!(await flushPendingSave())) return;

    setSelectedStudent({ ...s, event_id: campId });
    setSearchQuery('');
    isDirtyRef.current = false;

    // Load existing record for this specialist
    try {
      const res = await fetch(`/api/students/${s.student_id}/all-records?event_id=${campId}`);
      const d = await res.json();
      const myRecord = (d.records || []).find((r: any) => r.category === specialistCategory);
      if (myRecord?.parsed_data) {
        setExamData(myRecord.parsed_data);
        setHasSavedRecord(true);
      } else {
        setExamData({ status: 'N' });
        setHasSavedRecord(false);
      }
    } catch {
      setExamData({ status: 'N' });
      setHasSavedRecord(false);
    }
  };

  const handleExamChange = (newData: any) => {
    setExamData(newData);
    isDirtyRef.current = true;
    const studentSnapshot = selectedStudent;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      if (studentSnapshot) saveExamForStudent(studentSnapshot, newData);
    }, 800);
  };

  const handleManualSave = async () => {
    if (!selectedStudent) return;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    await saveExamForStudent(selectedStudent, examData);
    doSearch();
  };

  const handleDone = async () => {
    if (!(await flushPendingSave())) return;
    setSelectedStudent(null);
    setExamData({ status: 'N' });
    setHasSavedRecord(false);
    setShowPrevEvals(false);
    await doSearch();
    searchRef.current?.focus();
  };

  const handleBack = async () => {
    if (!(await flushPendingSave())) return;
    try {
      await fetch(`/api/events/${campId}/volunteer`, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user.username }),
      });
    } catch { } onBack();
  };

  const specBadgeColor = 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]';

  const rosterTotal = searchResults.length;
  const rosterExamined = searchResults.filter(s => !!s.is_examined).length;

  return (
    <div className="clinical-workstation flex h-full w-full min-w-0 flex-col overflow-hidden text-[15px] text-[#1F2937]">
      {/* ── STICKY TOP BAR ── */}
      <div className="clinical-topbar sticky top-0 z-30 flex h-14 min-h-[56px] flex-shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-[#F7F9FB] px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <button type="button" onClick={handleBack} className="flex shrink-0 items-center gap-1 text-sm font-medium text-[#6B7280] transition-colors hover:text-[#2563EB]">
            <ChevronRight className="h-4 w-4 rotate-180" /><span className="hidden sm:inline">Exit</span>
          </button>
          <div className="hidden h-6 w-px shrink-0 bg-[#E5E7EB] sm:block" />
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold leading-tight text-[#1F2937]">{campName}</h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${specBadgeColor}`}>{specialistCategory.replace(/_/g, ' ')}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
          {saveStatus === 'saving' && !syncing && (
            <span className="flex items-center gap-1 text-xs text-[#B45309]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /><span>Saving…</span>
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="flex items-center gap-1 text-xs text-[#16A34A]">
              <Check className="h-3.5 w-3.5" /><span>Saved</span>
            </span>
          )}
          {saveStatus === 'queued' && (
            <span role="status" className="text-xs text-amber-700">Saved locally. Sync pending.</span>
          )}
          {saveStatus === 'error' && (
            <span className="flex items-center gap-1 text-xs text-[#DC2626]">
              <AlertTriangle className="h-3.5 w-3.5" /><span>Error</span>
            </span>
          )}

          {syncing && (
            <span className="flex items-center gap-1 text-xs font-medium text-[#2563EB]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /><span>Syncing</span>
            </span>
          )}

          {!online ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-semibold text-[#B91C1C]">
              <Activity className="h-3.5 w-3.5" />Offline
            </span>
          ) : !syncing ? (
            <span className="hidden rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#166534] sm:inline-flex">Online</span>
          ) : null}

          {offlineCount > 0 && (
            <button type="button" onClick={handleManualSync} disabled={!online || syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#FEF3C7] disabled:opacity-50"
              title={online ? 'Sync pending exams' : 'Waiting for connection'}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Queue {offlineCount}</span>
            </button>
          )}

          <div className="hidden rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs text-[#6B7280] lg:block">
            <span className="text-[#9CA3AF]">Roster </span>
            <span className="font-semibold text-[#1F2937]">{rosterExamined}</span>
            <span className="text-[#9CA3AF]"> / {rosterTotal}</span>
            <span className="text-[#9CA3AF]"> screened</span>
          </div>
        </div>
      </div>

      {/* ── MAIN BODY: LEFT + RIGHT ── */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden flex-col md:flex-row">
        {/* ── LEFT PANE: Student List ── */}
        <div className={`clinical-left-pane flex-shrink-0 flex-col overflow-hidden border-[#E5E7EB] bg-[#F1F4F8] ${
          selectedStudent ? 'hidden md:flex' : 'flex'
        } w-full md:w-[min(100%,340px)] md:min-w-[280px] md:max-w-[340px] border-b md:border-b-0 md:border-r`}>
          {/* Search */}
          <div className="flex-shrink-0 space-y-2 border-b border-[#E5E7EB] bg-[#F7F9FB] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input ref={searchRef} type="text" placeholder="Search students..."
                value={searchQuery} onChange={e => { setSearchQuery(e.target.value); doSearch(e.target.value); }}
                onKeyDown={e => e.key === 'Enter' && doSearch()}
                className={`${cls.input} pl-9 py-2.5 text-sm`} />
            </div>
            {/* Compact Filters */}
            <div className="flex items-center space-x-1.5 flex-wrap gap-y-1.5">
              <select value={filterClass} onChange={e => setFilterClass(e.target.value)} className={cls.selectSm}>
                <option value="">Class</option>{CLASSES.filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={filterSection} onChange={e => setFilterSection(e.target.value)} className={cls.selectSm}>
                <option value="">Sec</option>{SECTIONS.filter(Boolean).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={filterExamined} onChange={e => setFilterExamined(e.target.value)} className={cls.selectSm}>
                <option value="">Status</option><option value="0">Pending</option><option value="1">Done</option>
              </select>
              <select value={filterGender} onChange={e => setFilterGender(e.target.value)} className={cls.selectSm}>
                <option value="">Sex</option><option value="M">M</option><option value="F">F</option>
              </select>
              {(filterClass || filterSection || filterExamined || filterGender) && (
                <button type="button" onClick={() => { setFilterClass(''); setFilterSection(''); setFilterExamined(''); setFilterGender(''); }} className="text-[10px] font-medium text-[#DC2626] transition-colors hover:text-[#991B1B]">Clear</button>
              )}
            </div>
            {/* Add Student */}
            <button type="button" onClick={() => setShowAddModal(true)}
              className={`${cls.btnPrimary} flex w-full items-center justify-center gap-1.5 py-2.5 text-sm`}>
              <Plus className="h-4 w-4" /><span>Add student</span>
            </button>
          </div>

          {/* Student List */}
          <div className="flex-1 overflow-y-auto">
            {searchResults.length === 0 ? (
              <div className="text-center py-12 px-4">
                <Users className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                <p className="text-xs text-gray-400">No students found</p>
              </div>
            ) : (
              <div className="py-1">
                {searchResults.map(s => {
                  const isSelected = selectedStudent?.student_id === s.student_id;
                  return (
                    <button key={s.student_id} type="button" onClick={() => selectStudent(s)}
                      className={`flex w-full items-center gap-3 border-l-[3px] border-solid px-3 py-2.5 text-left transition-colors ${isSelected ? 'border-l-[#2563EB] bg-white shadow-sm' : 'border-l-transparent hover:bg-white/90'
                        }`}>
                      <div className={`h-2 w-2 shrink-0 rounded-full ${s.is_examined ? 'bg-[#16A34A]' : 'bg-[#D1D5DB]'}`} />
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-sm font-semibold ${isSelected ? 'text-[#1E3A8A]' : 'text-[#1F2937]'}`}>{s.name}</p>
                        <p className="mt-0.5 text-xs text-[#6B7280]">
                          {s.student_class && `Class ${s.student_class}`}{s.section && `-${s.section}`}
                          {s.age != null && ` · ${s.age}y`} · {s.gender}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT PANE: Clinical Workspace ── */}
        <div className={`clinical-right-pane min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F7F9FB] ${
          !selectedStudent ? 'hidden md:block' : 'block'
        }`}>
          {!selectedStudent ? (
            /* Empty state */
            <div className="flex h-full flex-col items-center justify-center px-8 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#E5E7EB] bg-white">
                <Stethoscope className="h-8 w-8 text-[#D1D5DB]" />
              </div>
              <h3 className="text-lg font-semibold text-[#6B7280]">Select a student</h3>
              <p className="mt-1 max-w-sm text-sm text-[#9CA3AF]">Choose from the roster on the left to open the clinical workspace.</p>
            </div>
          ) : (
            <div className="max-w-full min-w-0 space-y-8 px-4 py-6 sm:px-8">
              {/* ── A. Student Context Header ── */}
              <div className="flex flex-col gap-4 border-b border-[#E5E7EB] pb-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-lg font-bold text-[#1D4ED8]">
                    {selectedStudent.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-2xl font-bold tracking-tight text-[#1F2937]">{selectedStudent.name}</h3>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-[#6B7280]">
                      {selectedStudent.age != null && <span>{selectedStudent.age} yrs</span>}
                      {selectedStudent.gender && <span>{selectedStudent.gender === 'M' ? 'Male' : 'Female'}</span>}
                      {selectedStudent.student_class && (
                        <span>Class {selectedStudent.student_class}{selectedStudent.section && `-${selectedStudent.section}`}</span>
                      )}
                    </div>
                    {selectedStudent.father_name && (
                      <p className="mt-1 text-sm text-[#6B7280]">
                        <span className="font-medium text-[#9CA3AF]">Father </span>{selectedStudent.father_name}
                      </p>
                    )}
                    <div className="mt-3">
                      <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">Domain progress</p>
                      <DomainProgressBar examinedCategories={selectedStudent.examined_categories} gender={selectedStudent.gender} />
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setShowFullRecord(true)}
                    className={`${cls.btnSecondary} inline-flex items-center gap-2 text-sm`}>
                    <FileText className="h-4 w-4" /><span>Full record</span>
                  </button>
                  <button type="button" onClick={handleDone}
                    className={`${cls.btnGhost} inline-flex items-center gap-2 text-sm`}>
                    <X className="h-4 w-4" /><span>Done</span>
                  </button>
                  {/* Previous Evaluations button */}
                  {selectedStudent.registration_number && (
                    <button onClick={() => setShowPrevEvals(true)}
                      className="bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-600 border border-indigo-500/30 px-3 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center space-x-1.5"
                      title="View previous evaluations from other camps">
                      <History className="w-4 h-4" /><span className="hidden md:inline">History</span>
                    </button>
                  )}
                </div>
              </div>

              {/* General Info Summary (read-only for specialists) */}
              <GeneralInfoSummary studentId={selectedStudent.student_id} eventId={campId} />

              {/* ── B. Specialist-specific form ── */}
              <div className="rounded-lg border border-[#E5E7EB] bg-white p-6">
                {specialistCategory === 'OBGYN' && !specialtyAppliesTo('OBGYN', selectedStudent.gender) ? (
                  <div className="py-10 text-center">
                    <SpecialtyIcon specialty="OBGYN" className="mx-auto mb-3 h-8 w-8 text-[#D1D5DB]" />
                    <p className="text-sm font-semibold text-[#6B7280]">Not applicable</p>
                    <p className="mt-1 text-xs text-[#9CA3AF]">The OBGYN examination is only for female students.</p>
                  </div>
                ) : (
                  <SpecialistExamForm
                    category={specialistCategory}
                    data={examData}
                    onChange={handleExamChange}
                    doctorInfo={user}
                    studentInfo={selectedStudent}
                    campName={campName}
                    onSubmitExam={handleManualSave}
                    savingExam={saveStatus === 'saving'}
                    hasSavedRecord={hasSavedRecord}
                  />
                )}
              </div>

              {/* ── E. Other specialists' records (read-only) ── */}
              <OtherRecordsPanel studentId={selectedStudent.student_id} eventId={campId} currentCategory={specialistCategory} />

              {/* Previous Evaluations Modal */}
              {showPrevEvals && (
                <PreviousEvaluationsModal
                  student={selectedStudent}
                  schoolId={campSchoolId}
                  onClose={() => setShowPrevEvals(false)}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {showAddModal && <AddStudentModal onClose={() => setShowAddModal(false)} onCreated={(s) => selectStudent(s)} userId={user.username} campId={campId} />}

      {showFullRecord && selectedStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1F2937]/40 p-4 backdrop-blur-sm" onClick={() => setShowFullRecord(false)}>
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] shadow-lg" onClick={e => e.stopPropagation()}>
            <div className="p-3 sm:p-4">
              <GeneralInfoForm
                student={selectedStudent as any}
                eventId={campId}
                user={{ username: user.username, role: user.role, name: user.name || user.username }}
                onClose={() => setShowFullRecord(false)}
                readOnly={true}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
