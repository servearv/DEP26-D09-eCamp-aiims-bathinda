import React, { useState } from 'react';
import {
  AlertTriangle, Eye, Ear, Stethoscope, Activity, Check,
  Calendar, HeartPulse, Scan, ClipboardList, Printer, Trash2,
  PlusCircle, FileText, Loader2
} from 'lucide-react';
import { ComplaintSelector } from './complaints/ComplaintSelector';
import { DentitionDiagram } from './complaints/DentitionDiagram';
import { LateralitySelector } from './complaints/LateralitySelector';
import { OtherComplaintInput } from './complaints/OtherComplaintInput';
import {
  DENTAL_COMPLAINTS,
  ENT_EAR_COMPLAINTS,
  ENT_NOSE_COMPLAINTS,
  ENT_THROAT_COMPLAINTS,
  OPHTHALMOLOGY_COMPLAINTS,
  DERMATOLOGY_COMPLAINTS,
  PEDIATRIC_COMPLAINTS,
  OBGYN_COMPLAINTS,
} from './complaints/ComplaintTypes';
import type { ChiefComplaint } from './complaints/ComplaintTypes';
import { bpWarning, pulseWarning } from '../lib/vitals';
import { SpecialtyIcon } from '../constants/specialties';
import { printSlips, openPrintWindow } from '../lib/printSlip';

// ── Clinical design tokens (layout / surface only) ──
export const clinicalCls = {
  input:
    'min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2.5 text-[15px] leading-snug text-[#1F2937] transition-all placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20',
  inputLg:
    'min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-4 py-3 text-base leading-snug text-[#1F2937] transition-all placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20',
  select:
    'min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2.5 text-[15px] text-[#1F2937] transition-all focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20',
  selectSm:
    'min-h-[32px] rounded-md border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs text-[#374151] transition-all focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/25',
  textarea:
    'min-h-[120px] w-full resize-y rounded-lg border border-[#E5E7EB] bg-white px-3 py-3 text-[15px] leading-relaxed text-[#1F2937] transition-all placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20',
  label: 'mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#6B7280]',
  sectionTitle: 'text-xs font-semibold uppercase tracking-wider text-[#6B7280]',
  btnPrimary: 'rounded-lg bg-[#2563EB] px-4 py-2.5 font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8]',
  btnSecondary: 'rounded-lg border border-[#E5E7EB] bg-white px-4 py-2.5 font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB]',
  btnGhost: 'rounded-lg px-3 py-2 font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6]',
};

export interface ExamFormProps {
  data: any;
  onChange: (d: any) => void;
  disabled?: boolean;
  doctorInfo?: any;
  studentInfo?: any;
  campName?: string;
  previewMode?: boolean;
  onSubmitExam?: () => void;
  savingExam?: boolean;
  hasSavedRecord?: boolean;
}

export function FormSelect({ label, value, onChange, options, id, disabled }: {
  label: string; value: string; onChange: (v: string) => void; options: string[]; id: string; disabled?: boolean;
}) {
  const [customValue, setCustomValue] = useState('');
  const isOther = value === 'Other' || (value && !options.includes(value) && value !== '');
  const showCustom = options.includes('Other') && isOther;
  return (
    <div>
      <label htmlFor={id} className={clinicalCls.label}>{label}</label>
      <select id={id} value={isOther && value !== 'Other' ? 'Other' : value} disabled={disabled} onChange={e => {
        if (e.target.value === 'Other') onChange('Other'); else { onChange(e.target.value); setCustomValue(''); }
      }} className={`${clinicalCls.select} w-full disabled:opacity-50`}>
        {options.map(o => <option key={o} value={o}>{o || '—'}</option>)}
      </select>
      {showCustom && !disabled && (
        <input type="text" placeholder="Specify..." value={value === 'Other' ? customValue : value}
          onChange={e => { setCustomValue(e.target.value); onChange(e.target.value || 'Other'); }}
          className={`${clinicalCls.input} mt-1.5`} />
      )}
    </div>
  );
}

export function FormInput({ label, value, onChange, type = 'text', placeholder = '', id, disabled, error }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; id: string; disabled?: boolean; error?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={clinicalCls.label}>{label}</label>
      <input id={id} type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} disabled={disabled}
        className={`${clinicalCls.input} disabled:opacity-50 ${error ? 'border-red-300 focus:ring-red-500/30 focus:border-red-500' : ''}`} />
      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
    </div>
  );
}

export function SectionHeading({ title, icon }: { title: string; icon: React.ReactNode }) {
  return (
    <div className="mb-6 flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
      <span className="text-[#9CA3AF]">{icon}</span>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">{title}</h3>
    </div>
  );
}

// --- Ophthalmology Form ---
export function EyeExamForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const eyeComplaints = data.eyeComplaints || { complaints: [], otherComplaint: '' };

  const updateEyeComplaints = (field: string, value: any) => {
    u('eyeComplaints', { ...eyeComplaints, [field]: value });
  };

  const toggleEyeComplaint = (complaint: string) => {
    const complaints: ChiefComplaint[] = eyeComplaints.complaints || [];
    const existing = complaints.find((c: ChiefComplaint) => c.complaint === complaint);
    if (existing) {
      updateEyeComplaints('complaints', complaints.filter((c: ChiefComplaint) => c.complaint !== complaint));
    } else {
      updateEyeComplaints('complaints', [...complaints, { complaint, side: 'both' as const }]);
    }
  };

  const updateEyeComplaintSide = (complaint: string, side: 'left' | 'right' | 'both') => {
    const complaints: ChiefComplaint[] = eyeComplaints.complaints || [];
    updateEyeComplaints(
      'complaints',
      complaints.map((c: ChiefComplaint) => (c.complaint === complaint ? { ...c, side } : c)),
    );
  };

  const selectedEyeComplaints = (eyeComplaints.complaints || []).map((c: ChiefComplaint) => c.complaint);

  return (
    <div className="space-y-6">
      <SectionHeading title="Ophthalmology Examination" icon={<Eye className="w-4 h-4" />} />

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <ClipboardList className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Chief Complaints</h3>
        </div>

        <ComplaintSelector
          title="Select eye complaints"
          complaints={OPHTHALMOLOGY_COMPLAINTS}
          selected={selectedEyeComplaints}
          onChange={(selected) => {
            const current = selectedEyeComplaints;
            const added = selected.filter(s => !current.includes(s));
            const removed = current.filter(c => !selected.includes(c));
            added.forEach(c => toggleEyeComplaint(c));
            removed.forEach(c => toggleEyeComplaint(c));
          }}
          disabled={disabled}
        />

        {(eyeComplaints.complaints || [])
          .filter((c: ChiefComplaint) => c.complaint !== 'Spectacles')
          .map((c: ChiefComplaint) => (
            <div key={c.complaint}>
              <LateralitySelector
                complaint={c.complaint}
                value={c.side}
                onChange={(side) => updateEyeComplaintSide(c.complaint, side)}
                disabled={disabled}
                label={`Which eye for "${c.complaint}"?`}
              />
            </div>
          ))}

        <OtherComplaintInput
          value={eyeComplaints.otherComplaint || ''}
          onChange={(value) => updateEyeComplaints('otherComplaint', value)}
          disabled={disabled}
          label="Other Eye Complaints"
          placeholder="Describe any other eye complaints not listed above..."
        />
      </div>

      <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <Eye className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Vision Assessment</h3>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <FormSelect label="Vision - Right Eye" value={data.rightEye || '6/6'} onChange={v => u('rightEye', v)}
            options={['6/6', '6/9', '6/12', '6/18', '6/24', '6/36', '6/60', 'Other']} id="eye-r" disabled={disabled} />
          <FormSelect label="Vision - Left Eye" value={data.leftEye || '6/6'} onChange={v => u('leftEye', v)}
            options={['6/6', '6/9', '6/12', '6/18', '6/24', '6/36', '6/60', 'Other']} id="eye-l" disabled={disabled} />
          <div>
            <label className={clinicalCls.label}>Spectacles / Lenses</label>
            <div className="flex space-x-2">
              {['Yes', 'No'].map(o => (
                <button key={o} type="button" onClick={() => !disabled && u('accessories', o)} disabled={disabled}
                  className={`min-h-[44px] flex-1 rounded-lg border text-sm font-semibold transition-all ${data.accessories === o ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
    </div>
  );
}

// --- Dental Form ---
export function DentalExamForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const dentalComplaints = data.dentalComplaints || { complaints: [], affectedTeeth: [], otherComplaint: '' };

  const updateDentalComplaints = (field: string, value: any) => {
    u('dentalComplaints', { ...dentalComplaints, [field]: value });
  };

  const toggleTooth = (toothNumber: number) => {
    const teeth = dentalComplaints.affectedTeeth || [];
    const newTeeth = teeth.includes(toothNumber)
      ? teeth.filter((t: number) => t !== toothNumber)
      : [...teeth, toothNumber];
    updateDentalComplaints('affectedTeeth', newTeeth);
  };

  return (
    <div className="space-y-6">
      <SectionHeading title="Dental Examination" icon={<span className="text-base">🦷</span>} />

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <ClipboardList className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Chief Complaints</h3>
        </div>

        <ComplaintSelector
          title="Select presenting complaints"
          complaints={DENTAL_COMPLAINTS}
          selected={dentalComplaints.complaints || []}
          onChange={(selected) => updateDentalComplaints('complaints', selected)}
          disabled={disabled}
        />

        <OtherComplaintInput
          value={dentalComplaints.otherComplaint || ''}
          onChange={(value) => updateDentalComplaints('otherComplaint', value)}
          disabled={disabled}
          label="Other Dental Complaints"
          placeholder="Describe any other dental complaints not listed above..."
        />
      </div>

      <div className="space-y-3 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <span className="text-xl">🦷</span>
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Affected Teeth</h3>
        </div>
        <p className="text-sm text-[#6B7280]">Click on teeth to mark them as affected</p>
        <DentitionDiagram
          selectedTeeth={dentalComplaints.affectedTeeth || []}
          onToothSelect={toggleTooth}
          disabled={disabled}
        />
      </div>

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <Scan className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Detailed Examination</h3>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <label htmlFor="dental-exam" className={clinicalCls.label}>
              Teeth &amp; gums examination findings
            </label>
            <textarea
              id="dental-exam"
              value={data.teethGums || ''}
              onChange={e => u('teethGums', e.target.value)}
              disabled={disabled}
              rows={6}
              placeholder='e.g. "Caries CBA ABE, Gingivitis present"'
              className={`${clinicalCls.textarea} min-h-[160px] disabled:opacity-50`}
            />
          </div>
          <div className="flex flex-col gap-6">
            <div>
              <label className={clinicalCls.label}>Dental implants</label>
              <div className="flex gap-2">
                {['Yes', 'No'].map(o => (
                  <button key={o} type="button" onClick={() => !disabled && u('implants', o)} disabled={disabled}
                    className={`min-h-[44px] flex-1 rounded-lg border text-sm font-semibold transition-all ${data.implants === o ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>{o}</button>
                ))}
              </div>
            </div>
            <div>
              <label className={clinicalCls.label}>Braces</label>
              <div className="flex gap-2">
                {['Yes', 'No'].map(o => (
                  <button key={o} type="button" onClick={() => !disabled && u('braces', o)} disabled={disabled}
                    className={`min-h-[44px] flex-1 rounded-lg border text-sm font-semibold transition-all ${data.braces === o ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>{o}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
    </div>
  );
}

// --- ENT Form ---
export function ENTExamForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const entComplaints = data.entComplaints || {
    ear: { complaints: [], otherComplaint: '' },
    nose: { complaints: [], otherComplaint: '' },
    throat: { complaints: [], otherComplaint: '' },
  };

  const updateENTComplaints = (section: string, field: string, value: any) => {
    u('entComplaints', {
      ...entComplaints,
      [section]: { ...entComplaints[section], [field]: value },
    });
  };

  const toggleEarComplaint = (complaint: string) => {
    const complaints: ChiefComplaint[] = entComplaints.ear.complaints || [];
    const existing = complaints.find((c: ChiefComplaint) => c.complaint === complaint);
    if (existing) {
      updateENTComplaints('ear', 'complaints', complaints.filter((c: ChiefComplaint) => c.complaint !== complaint));
    } else {
      updateENTComplaints('ear', 'complaints', [...complaints, { complaint, side: 'both' as const }]);
    }
  };

  const updateEarComplaintSide = (complaint: string, side: 'left' | 'right' | 'both') => {
    const complaints: ChiefComplaint[] = entComplaints.ear.complaints || [];
    updateENTComplaints(
      'ear',
      'complaints',
      complaints.map((c: ChiefComplaint) => (c.complaint === complaint ? { ...c, side } : c)),
    );
  };

  const selectedEarComplaints = (entComplaints.ear.complaints || []).map((c: ChiefComplaint) => c.complaint);

  return (
    <div className="space-y-6">
      <SectionHeading title="ENT Examination" icon={<Ear className="w-4 h-4" />} />

      <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <span className="text-xl">👂</span>
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Ear Examination</h3>
        </div>

        <ComplaintSelector
          title="Select ear complaints"
          complaints={ENT_EAR_COMPLAINTS}
          selected={selectedEarComplaints}
          onChange={(selected) => {
            const current = selectedEarComplaints;
            const added = selected.filter(s => !current.includes(s));
            const removed = current.filter(c => !selected.includes(c));
            added.forEach(c => toggleEarComplaint(c));
            removed.forEach(c => toggleEarComplaint(c));
          }}
          disabled={disabled}
        />

        {(entComplaints.ear.complaints || []).map((c: ChiefComplaint) => (
          <div key={c.complaint}>
            <LateralitySelector
              complaint={c.complaint}
              value={c.side}
              onChange={(side) => updateEarComplaintSide(c.complaint, side)}
              disabled={disabled}
            />
          </div>
        ))}

        <OtherComplaintInput
          value={entComplaints.ear.otherComplaint || ''}
          onChange={(value) => updateENTComplaints('ear', 'otherComplaint', value)}
          disabled={disabled}
          label="Other Ear Complaints"
          placeholder="Describe any other ear complaints..."
        />
      </div>

      <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <span className="text-xl">👃</span>
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Nose Examination</h3>
        </div>

        <ComplaintSelector
          title="Select nose complaints"
          complaints={ENT_NOSE_COMPLAINTS}
          selected={entComplaints.nose.complaints || []}
          onChange={(selected) => updateENTComplaints('nose', 'complaints', selected)}
          disabled={disabled}
        />

        <OtherComplaintInput
          value={entComplaints.nose.otherComplaint || ''}
          onChange={(value) => updateENTComplaints('nose', 'otherComplaint', value)}
          disabled={disabled}
          label="Other Nose Complaints"
          placeholder="Describe any other nose complaints..."
        />
      </div>

      <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <span className="text-xl">🗣️</span>
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Throat Examination</h3>
        </div>

        <ComplaintSelector
          title="Select throat complaints"
          complaints={ENT_THROAT_COMPLAINTS}
          selected={entComplaints.throat.complaints || []}
          onChange={(selected) => updateENTComplaints('throat', 'complaints', selected)}
          disabled={disabled}
        />

        <OtherComplaintInput
          value={entComplaints.throat.otherComplaint || ''}
          onChange={(value) => updateENTComplaints('throat', 'otherComplaint', value)}
          disabled={disabled}
          label="Other Throat Complaints"
          placeholder="Describe any other throat complaints..."
        />
      </div>

      <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <Scan className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Detailed Examination Notes</h3>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <FormInput label="Ear Findings" value={data.ear || ''} onChange={v => u('ear', v)} id="ent-ear" placeholder='e.g. "B/L EAC Wax"' disabled={disabled} />
          <FormInput label="Nose Findings" value={data.nose || ''} onChange={v => u('nose', v)} id="ent-nose" placeholder="NAD or specify" disabled={disabled} />
          <FormInput label="Throat Findings" value={data.throat || ''} onChange={v => u('throat', v)} id="ent-throat" placeholder="NAD or specify" disabled={disabled} />
        </div>
      </div>

      <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
    </div>
  );
}

// --- Skin Form ---
export function SkinExamForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const skinComplaints = data.skinComplaints || { complaints: [], otherComplaint: '' };

  const updateSkinComplaints = (field: string, value: any) => {
    u('skinComplaints', { ...skinComplaints, [field]: value });
  };

  return (
    <div className="space-y-6">
      <SectionHeading title="Dermatology Examination" icon={<Scan className="w-4 h-4" />} />

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <ClipboardList className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Chief Complaints</h3>
        </div>

        <ComplaintSelector
          title="Select dermatological complaints"
          complaints={DERMATOLOGY_COMPLAINTS}
          selected={skinComplaints.complaints || []}
          onChange={(selected) => updateSkinComplaints('complaints', selected)}
          disabled={disabled}
        />

        <OtherComplaintInput
          value={skinComplaints.otherComplaint || ''}
          onChange={(value) => updateSkinComplaints('otherComplaint', value)}
          disabled={disabled}
          label="Other Skin/Hair/Nail Complaints"
          placeholder="Describe any other dermatological complaints not listed above..."
        />
      </div>

      <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <Scan className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Detailed Examination</h3>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <FormInput label="Skin, Nails & Hair Examination Findings" value={data.skinExam || ''} onChange={v => u('skinExam', v)}
            id="skin-exam" placeholder='e.g. "Seborrheic dermatitis / crusting on scalp"' disabled={disabled} />
        </div>
      </div>

      <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
    </div>
  );
}

// --- Small selection helpers used by the Paediatrics / OBGYN forms ---
function ChoiceRow({ label, options, value, onSelect, disabled }: {
  label: string; options: string[]; value?: string; onSelect: (v: string) => void; disabled?: boolean;
}) {
  return (
    <div>
      <label className={clinicalCls.label}>{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.map(o => (
          <button key={o} type="button" disabled={disabled} onClick={() => !disabled && onSelect(value === o ? '' : o)}
            className={`min-h-[40px] rounded-lg border px-3 py-2 text-sm font-semibold transition-all disabled:opacity-50 ${value === o ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'}`}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChipList({ label, options, value, onChange, disabled }: {
  label: string; options: string[]; value?: string[]; onChange: (v: string[]) => void; disabled?: boolean;
}) {
  const sel = Array.isArray(value) ? value : [];
  return (
    <div>
      <label className={clinicalCls.label}>{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.map(o => {
          const active = sel.includes(o);
          return (
            <button key={o} type="button" disabled={disabled}
              onClick={() => !disabled && onChange(active ? sel.filter(x => x !== o) : [...sel, o])}
              className={`min-h-[40px] rounded-lg border px-3 py-2 text-sm font-medium transition-all disabled:opacity-50 ${active ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'}`}>
              {active && <Check className="w-3 h-3 inline mr-1" />}{o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SystemsExam({ data, onChange, disabled }: { data: any; onChange: (d: any) => void; disabled?: boolean }) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const SYSTEMS = [
    { key: 'respiratory', label: 'Respiratory System' },
    { key: 'cardiovascular', label: 'Cardiovascular System' },
    { key: 'abdomen', label: 'Abdomen' },
    { key: 'cns', label: 'Central Nervous System' },
  ];
  return (
    <div className="space-y-3">
      {SYSTEMS.map(sys => (
        <div key={sys.key}>
          <label className={clinicalCls.label}>{sys.label}</label>
          <div className="flex space-x-2">
            {['NAD', 'Abnormal'].map(o => (
              <button key={o} type="button" onClick={() => !disabled && u(sys.key, data[sys.key] === o ? '' : o)} disabled={disabled}
                className={`min-h-[40px] rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${data[sys.key] === o ? (o === 'NAD' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]') : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>{o}</button>
            ))}
            {data[sys.key] === 'Abnormal' && (
              <input value={data[`${sys.key}Detail`] || ''} onChange={e => u(`${sys.key}Detail`, e.target.value)} disabled={disabled}
                placeholder="Specify..." className={`flex-1 ${clinicalCls.input}`} />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ComplaintsBlock({ field, title, complaints, data, onChange, disabled }: {
  field: string; title: string; complaints: readonly string[]; data: any; onChange: (d: any) => void; disabled?: boolean;
}) {
  const block = data[field] || { complaints: [], otherComplaint: '' };
  const upd = (k: string, v: any) => onChange({ ...data, [field]: { ...block, [k]: v } });
  return (
    <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
      <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
        <ClipboardList className="h-4 w-4 text-[#2563EB]" />
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Chief Complaints</h3>
      </div>
      <ComplaintSelector title={title} complaints={complaints} selected={block.complaints || []}
        onChange={sel => upd('complaints', sel)} disabled={disabled} />
      <OtherComplaintInput value={block.otherComplaint || ''} onChange={v => upd('otherComplaint', v)} disabled={disabled}
        label="Other Complaints" placeholder="Describe any other complaints not listed above..." />
    </div>
  );
}

// --- Paediatrics Form ---
export function PediatricsExamForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  return (
    <div className="space-y-6">
      <SectionHeading title="Paediatric Examination" icon={<SpecialtyIcon specialty="Pediatrics" className="w-4 h-4" />} />

      <ComplaintsBlock field="pedComplaints" title="Select presenting complaints" complaints={PEDIATRIC_COMPLAINTS}
        data={data} onChange={onChange} disabled={disabled} />

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <Activity className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Growth, Nutrition & Vitals</h3>
        </div>
        <p className="text-xs text-[#6B7280]">Height, weight and BMI entered by the school are shown in the general info above.</p>
        <ChipList label="Growth & nutrition" options={['Normal growth', 'Underweight', 'Stunting', 'Wasting', 'Overweight', 'Obese']}
          value={data.growthFlags} onChange={v => u('growthFlags', v)} disabled={disabled} />
        <ChipList label="Signs of deficiency" options={['Pallor', "Bitot's spots", 'Angular stomatitis', 'Rickets', 'Goitre', 'Dental fluorosis', 'None']}
          value={data.deficiencySigns} onChange={v => u('deficiencySigns', v)} disabled={disabled} />
        <VitalsInputs data={data} onChange={onChange} disabled={disabled} />
      </div>

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <HeartPulse className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Systemic Examination</h3>
        </div>
        <SystemsExam data={data} onChange={onChange} disabled={disabled} />
        <FormInput label="Developmental / behavioural concerns" value={data.developmentalConcerns || ''} onChange={v => u('developmentalConcerns', v)}
          id="ped-dev" placeholder='e.g. "Speech delay, attention difficulty" or leave blank' disabled={disabled} />
        <ChoiceRow label="Immunisation status" options={['Up to date', 'Incomplete', 'Unknown']}
          value={data.immunisation} onSelect={v => u('immunisation', v)} disabled={disabled} />
      </div>

      <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
    </div>
  );
}

// --- Obstetrics & Gynaecology Form ---
export function OBGYNExamForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  return (
    <div className="space-y-6">
      <SectionHeading title="Obstetrics & Gynaecology Examination" icon={<SpecialtyIcon specialty="OBGYN" className="w-4 h-4" />} />

      <ComplaintsBlock field="obgComplaints" title="Select presenting complaints" complaints={OBGYN_COMPLAINTS}
        data={data} onChange={onChange} disabled={disabled} />

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <Calendar className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">Menstrual History</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ChoiceRow label="Menarche attained" options={['Yes', 'No']} value={data.menarche} onSelect={v => u('menarche', v)} disabled={disabled} />
          {data.menarche === 'Yes' && (
            <FormInput label="Age at menarche (years)" type="number" value={data.menarcheAge || ''} onChange={v => u('menarcheAge', v)} id="obg-menarche-age" placeholder="e.g. 12" disabled={disabled} />
          )}
        </div>
        {data.menarche === 'Yes' && (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <ChoiceRow label="Cycles" options={['Regular', 'Irregular']} value={data.cycleRegularity} onSelect={v => u('cycleRegularity', v)} disabled={disabled} />
              <FormInput label="Cycle length (days)" type="number" value={data.cycleLength || ''} onChange={v => u('cycleLength', v)} id="obg-cycle" placeholder="e.g. 28" disabled={disabled} />
              <FormInput label="Flow duration (days)" type="number" value={data.flowDays || ''} onChange={v => u('flowDays', v)} id="obg-flow" placeholder="e.g. 5" disabled={disabled} />
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <ChoiceRow label="Dysmenorrhoea" options={['Yes', 'No']} value={data.dysmenorrhoea} onSelect={v => u('dysmenorrhoea', v)} disabled={disabled} />
              <ChoiceRow label="Heavy bleeding" options={['Yes', 'No']} value={data.heavyBleeding} onSelect={v => u('heavyBleeding', v)} disabled={disabled} />
              <ChoiceRow label="Abnormal discharge" options={['Yes', 'No']} value={data.abnormalDischarge} onSelect={v => u('abnormalDischarge', v)} disabled={disabled} />
            </div>
            <ChoiceRow label="Menstrual hygiene practice" options={['Sanitary pad', 'Cloth', 'Menstrual cup', 'Other']}
              value={data.hygienePractice} onSelect={v => u('hygienePractice', v)} disabled={disabled} />
          </>
        )}
      </div>

      <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center space-x-2 border-b border-[#E5E7EB] pb-3">
          <HeartPulse className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#374151]">General Examination & Counselling</h3>
        </div>
        <ChoiceRow label="Signs of anaemia" options={['No', 'Pallor', 'Severe pallor']} value={data.anaemia} onSelect={v => u('anaemia', v)} disabled={disabled} />
        <ChipList label="Counselling given" options={['Menstrual hygiene', 'Nutrition / iron intake', 'Personal hygiene', 'Other']}
          value={data.counselling} onChange={v => u('counselling', v)} disabled={disabled} />
      </div>

      <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
    </div>
  );
}

// --- Shared vitals (BP / pulse) inputs ---
export function VitalsInputs({ data, onChange, disabled }: { data: any; onChange: (d: any) => void; disabled?: boolean }) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const bpWarn = bpWarning(data.bpSystolic || '', data.bpDiastolic || '');
  const pWarn = pulseWarning(data.pulse || '');
  return (
    <div>
      <div className="grid grid-cols-3 gap-4">
        <FormInput label="BP Systolic (mmHg)" type="number" value={data.bpSystolic || ''} onChange={v => u('bpSystolic', v)} id="vit-bp-sys" placeholder="e.g. 110" disabled={disabled} />
        <FormInput label="BP Diastolic (mmHg)" type="number" value={data.bpDiastolic || ''} onChange={v => u('bpDiastolic', v)} id="vit-bp-dia" placeholder="e.g. 70" disabled={disabled} />
        <FormInput label="Pulse (/min)" type="number" value={data.pulse || ''} onChange={v => u('pulse', v)} id="vit-pulse" placeholder="e.g. 88" disabled={disabled} />
      </div>
      {(bpWarn || pWarn) && (
        <p className="mt-1.5 flex items-center gap-1 text-xs text-[#B45309]">
          <AlertTriangle className="h-3.5 w-3.5" />{bpWarn || pWarn}
        </p>
      )}
    </div>
  );
}

// --- Community Medicine Form ---
export function CommunityMedForm({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const PAST_HISTORY = ['Jaundice', 'Allergies', 'Blood Transfusion', 'Major Illness/Surgery'];
  const VACCINATIONS = ['Hep-B', 'Typhoid', 'D.T. & Polio', 'Tetanus'];
  const SYSTEMS = [
    { key: 'locomotor', label: 'Locomotor System' },
    { key: 'abdomen', label: 'Abdomen' },
    { key: 'respiratory', label: 'Respiratory System' },
    { key: 'cardiovascular', label: 'Cardiovascular System' },
    { key: 'cns', label: 'Central Nervous System' },
  ];
  const toggleList = (key: string, item: string) => {
    const arr = data[key] || [];
    u(key, arr.includes(item) ? arr.filter((x: string) => x !== item) : [...arr, item]);
  };
  return (
    <>
      <div className="space-y-5">
        <SectionHeading title="Past History & Immunisation" icon={<HeartPulse className="w-4 h-4" />} />
        <div className="space-y-4">
          <div>
            <label className={clinicalCls.label}>Past History</label>
            <div className="flex flex-wrap gap-2">
              {PAST_HISTORY.map(h => {
                const active = (data.pastHistory || []).includes(h);
                return (
                  <button key={h} type="button" onClick={() => !disabled && toggleList('pastHistory', h)} disabled={disabled}
                    className={`min-h-[40px] rounded-lg border px-3 py-2 text-sm font-medium transition-all ${active ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>
                    {active && <Check className="w-3 h-3 inline mr-1" />}{h}
                  </button>
                );
              })}
            </div>
            <FormInput label="Other Past History" value={data.pastHistoryOther || ''} onChange={v => u('pastHistoryOther', v)} id="cm-ph-other" placeholder="Specify if any" disabled={disabled} />
          </div>
          <div>
            <label className={clinicalCls.label}>Immunisation Status</label>
            <div className="space-y-2">
              {VACCINATIONS.map(v => {
                const val = (data.vaccinationStatus || {})[v] || 'unknown';
                return (
                  <div key={v} className="flex items-center space-x-2">
                    <span className="text-sm text-gray-600 w-28 flex-shrink-0">{v}</span>
                    <div className="flex space-x-1.5">
                      {[
                        { key: 'given', label: 'Given', color: 'green' },
                        { key: 'not_given', label: 'Not Given', color: 'red' },
                        { key: 'unknown', label: 'Unknown', color: 'gray' },
                      ].map(opt => (
                        <button key={opt.key} type="button" disabled={disabled}
                          onClick={() => !disabled && u('vaccinationStatus', { ...(data.vaccinationStatus || {}), [v]: opt.key })}
                          className={`min-h-[36px] rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-all ${val === opt.key
                            ? opt.color === 'green' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                              : opt.color === 'red' ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                                : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563]'
                            : 'border-[#E5E7EB] bg-white text-[#9CA3AF] hover:border-[#D1D5DB]'
                            } disabled:opacity-50`}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5 mt-6">
        <SectionHeading title="General Physical Examination" icon={<Stethoscope className="w-4 h-4" />} />
        <div className="grid grid-cols-2 gap-4">
          <FormInput label="Present Complaint" value={data.presentComplaint || ''} onChange={v => u('presentComplaint', v)} id="cm-complaint" placeholder='e.g. "White crusting on scalp"' disabled={disabled} />
          <FormInput label="Current Medication" value={data.currentMedication || ''} onChange={v => u('currentMedication', v)} id="cm-med" placeholder='e.g. "Medicated shampoo"' disabled={disabled} />
        </div>
        <VitalsInputs data={data} onChange={onChange} disabled={disabled} />
        <div>
          <label className={clinicalCls.label}>General Appearance: Anaemia</label>
          <div className="flex space-x-2">
            {['No', 'Yes', 'Clinical Pallor'].map(o => (
              <button key={o} type="button" onClick={() => !disabled && u('anaemia', o)} disabled={disabled}
                className={`min-h-[44px] flex-1 rounded-lg border text-sm font-semibold transition-all ${data.anaemia === o ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>{o}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-5 mt-6">
        <SectionHeading title="Systemic Examination" icon={<HeartPulse className="w-4 h-4" />} />
        <div className="space-y-3">
          {SYSTEMS.map(sys => (
            <div key={sys.key}>
              <label className={clinicalCls.label}>{sys.label}</label>
              <div className="flex space-x-2">
                {['NAD', 'Abnormal'].map(o => (
                  <button key={o} type="button" onClick={() => !disabled && u(sys.key, o)} disabled={disabled}
                    className={`min-h-[40px] rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${data[sys.key] === o ? (o === 'NAD' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]') : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'} disabled:opacity-50`}>{o}</button>
                ))}
                {data[sys.key] === 'Abnormal' && (
                  <input value={data[`${sys.key}Detail`] || ''} onChange={e => u(`${sys.key}Detail`, e.target.value)} disabled={disabled}
                    placeholder="Specify..." className={`flex-1 ${clinicalCls.input}`} />
                )}
              </div>
            </div>
          ))}
          <FormInput label="Other Findings" value={data.otherFindings || ''} onChange={v => u('otherFindings', v)} id="cm-other" placeholder="Additional findings" disabled={disabled} />
        </div>
      </div>

      <div className="space-y-5 mt-6">
        <SectionHeading title="Final Assessment" icon={<Stethoscope className="w-4 h-4" />} />
        <StatusAndRemarks data={data} onChange={onChange} disabled={disabled} doctorInfo={doctorInfo} studentInfo={studentInfo} campName={campName} previewMode={previewMode} onSubmitExam={onSubmitExam} savingExam={savingExam} hasSavedRecord={hasSavedRecord} />
      </div>
    </>
  );
}

// --- Shared Status + Prescription/Referral component ---
const FREQUENCIES = ['OD', 'BD', 'TDS', 'QID', 'SOS', 'HS'];

export function StatusAndRemarks({ data, onChange, disabled, doctorInfo, studentInfo, campName, previewMode, onSubmitExam, savingExam, hasSavedRecord }: ExamFormProps) {
  const u = (k: string, v: any) => onChange({ ...data, [k]: v });
  const statusIsNormal = data.status === 'N';
  const isObservation = data.status === 'O';
  const isReferred = data.status === 'R';

  const addMedicine = () => {
    const meds = data.medicines || [];
    onChange({ ...data, medicines: [...meds, { name: '', dosage: '', frequency: 'OD', duration: '' }] });
  };
  const updateMedicine = (idx: number, field: string, value: string) => {
    const meds = [...(data.medicines || [])];
    meds[idx] = { ...meds[idx], [field]: value };
    onChange({ ...data, medicines: meds });
  };
  const removeMedicine = (idx: number) => {
    const meds = [...(data.medicines || [])];
    meds.splice(idx, 1);
    onChange({ ...data, medicines: meds });
  };

  const handlePrint = async () => {
    const win = openPrintWindow();
    if (!win) return;
    let generalInfo: any = null;
    const sid = studentInfo?.student_id;
    const eid = studentInfo?.event_id;
    if (sid && eid && navigator.onLine) {
      try {
        const res = await fetch(`/api/students/${sid}/general-info?event_id=${eid}`);
        if (res.ok) generalInfo = await res.json();
      } catch { /* offline — print without vitals */ }
    }
    printSlips([{
      student: studentInfo || {},
      generalInfo,
      record: {
        category: doctorInfo?.role || '',
        doctor_id: doctorInfo?.username,
        doctor_name: doctorInfo?.name,
        parsed_data: data,
      },
      campName,
    }], win);
  };

  return (
    <div className="mt-8 space-y-6 border-t border-[#E5E7EB] pt-8">
      <div>
        <label className={clinicalCls.label}>Assessment</label>
        <div className="flex overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-1">
          {[
            { v: 'N', label: 'Normal', active: 'bg-white text-[#166534] shadow-sm ring-1 ring-[#BBF7D0]' },
            { v: 'O', label: 'Observation', active: 'bg-white text-[#B45309] shadow-sm ring-1 ring-[#FDE68A]' },
            { v: 'R', label: 'Referral', active: 'bg-white text-[#B91C1C] shadow-sm ring-1 ring-[#FECACA]' },
          ].map(opt => (
            <button key={opt.v} type="button" onClick={() => !disabled && u('status', opt.v)} disabled={disabled}
              className={`min-h-[48px] flex-1 rounded-md px-2 text-center text-sm font-semibold transition-all disabled:opacity-50 ${data.status === opt.v ? opt.active : 'text-[#6B7280] hover:bg-white/80'
                }`}>
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {statusIsNormal && (
        <p className="py-2 text-sm text-[#6B7280]">No prescription or referral for a normal assessment.</p>
      )}

      {(isObservation || isReferred) && !disabled && (
        <div className="space-y-5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-6">
          <div className="flex items-center gap-2 border-b border-[#FDE68A] pb-3">
            <FileText className="h-4 w-4 text-[#B45309]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[#92400E]">Prescription</span>
          </div>
          <div className="grid grid-cols-2 gap-4 text-xs text-[#6B7280]">
            <div>
              <span className="text-[#9CA3AF]">Clinician </span>
              {doctorInfo?.name || doctorInfo?.username || '—'} · {(doctorInfo?.role || '').replace(/_/g, ' ')}
            </div>
            <div>
              <span className="text-[#9CA3AF]">Date </span>
              {new Date().toLocaleDateString('en-IN')}
            </div>
          </div>
          <div>
            <label className={clinicalCls.label}>Clinical findings</label>
            <textarea value={data.clinicalFindings || ''} onChange={e => u('clinicalFindings', e.target.value)}
              rows={3} placeholder="Summarize clinical findings..."
              className={clinicalCls.textarea} />
          </div>
          <div>
            <label className={clinicalCls.label}>Diagnosis</label>
            <input value={data.diagnosis || ''} onChange={e => u('diagnosis', e.target.value)}
              placeholder="e.g. Myopia, dental caries"
              className={clinicalCls.input} />
          </div>
          <div>
            <label className={clinicalCls.label}>Medicines (Rx)</label>
            <div className="overflow-x-auto rounded-lg border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold uppercase tracking-wide text-[#6B7280]">
                  <tr>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2 w-28">Dosage</th>
                    <th className="px-3 py-2 w-24">Freq</th>
                    <th className="px-3 py-2 w-28">Duration</th>
                    <th className="w-10 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {(data.medicines || []).map((med: any, idx: number) => (
                    <tr key={idx}>
                      <td className="p-2">
                        <input value={med.name} onChange={e => updateMedicine(idx, 'name', e.target.value)} placeholder="Medicine" className={`${clinicalCls.input} min-h-[40px]`} />
                      </td>
                      <td className="p-2">
                        <input value={med.dosage} onChange={e => updateMedicine(idx, 'dosage', e.target.value)} placeholder="Dose" className={`${clinicalCls.input} min-h-[40px]`} />
                      </td>
                      <td className="p-2">
                        <select value={med.frequency} onChange={e => updateMedicine(idx, 'frequency', e.target.value)} className={`${clinicalCls.select} min-h-[40px]`}>
                          {FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                        </select>
                      </td>
                      <td className="p-2">
                        <input value={med.duration} onChange={e => updateMedicine(idx, 'duration', e.target.value)} placeholder="Duration" className={`${clinicalCls.input} min-h-[40px]`} />
                      </td>
                      <td className="p-2 text-center">
                        <button type="button" onClick={() => removeMedicine(idx)} className="rounded p-1.5 text-[#DC2626] hover:bg-[#FEF2F2]" aria-label="Remove row">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" onClick={addMedicine}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-[#B45309] hover:text-[#92400E]">
              <PlusCircle className="h-4 w-4" /><span>Add medicine</span>
            </button>
          </div>
          <div>
            <label className={clinicalCls.label}>General advice</label>
            <textarea value={data.advice || ''} onChange={e => u('advice', e.target.value)}
              rows={3} placeholder="Follow-up, precautions…"
              className={clinicalCls.textarea} />
          </div>
        </div>
      )}

      {isReferred && !disabled && (
        <div className="space-y-5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-6">
          <div className="flex items-center gap-2 border-b border-[#FECACA] pb-3">
            <FileText className="h-4 w-4 text-[#B91C1C]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[#991B1B]">Referral</span>
          </div>
          <div>
            <label className={clinicalCls.label}>Reason for Referral</label>
            <textarea value={data.referralReason || ''} onChange={e => u('referralReason', e.target.value)}
              rows={2} placeholder="Why is this student being referred?"
              className={clinicalCls.textarea} />
          </div>
          <div>
            <label className={clinicalCls.label}>Recommended Dept / Hospital</label>
            <input value={data.referralDept || ''} onChange={e => u('referralDept', e.target.value)}
              placeholder="e.g. Ophthalmology, Civil Hospital Bathinda"
              className={clinicalCls.input} />
          </div>
          <div>
            <label className={clinicalCls.label}>Urgency</label>
            <div className="flex space-x-2">
              {['Routine', 'Priority', 'Urgent'].map(urg => (
                <button key={urg} type="button" onClick={() => u('urgency', urg)}
                  className={`min-h-[44px] flex-1 rounded-lg border text-sm font-semibold transition-all ${data.urgency === urg
                    ? urg === 'Routine' ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                      : urg === 'Priority' ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                        : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                    : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#D1D5DB]'
                    }`}>
                  {urg}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {!previewMode && !disabled && ((isObservation || isReferred) || onSubmitExam) && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {(isObservation || isReferred) && (
            <button type="button" onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2563EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#1D4ED8] transition-colors hover:bg-[#EFF6FF]">
              <Printer className="h-4 w-4" />
              <span>{isReferred ? 'Print prescription & referral slip' : 'Print prescription slip'}</span>
            </button>
          )}
          {onSubmitExam && (
            <button type="button" onClick={onSubmitExam} disabled={savingExam}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-50">
              {savingExam ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>{savingExam ? 'Saving…' : hasSavedRecord ? 'Save & Update Exam' : 'Submit Exam'}</span>
            </button>
          )}
        </div>
      )}

      {(isObservation || isReferred) && disabled && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-2">
          <span className={`text-xs font-bold uppercase ${isObservation ? 'text-amber-600' : 'text-red-600'}`}>
            {isObservation ? '📝 Prescription' : '🏥 Prescription & Referral'}
          </span>
          {data.clinicalFindings && <p className="text-xs text-gray-600"><span className="text-gray-400">Findings:</span> {data.clinicalFindings}</p>}
          {data.diagnosis && <p className="text-xs text-gray-600"><span className="text-gray-400">Dx:</span> {data.diagnosis}</p>}
          {(data.medicines || []).length > 0 && (
            <div className="text-xs text-gray-600">
              <span className="text-gray-400">Rx:</span>
              {data.medicines.map((m: any, i: number) => (
                <span key={i} className="ml-1">{m.name} {m.dosage} {m.frequency} {m.duration}{i < data.medicines.length - 1 ? ',' : ''}</span>
              ))}
            </div>
          )}
          {data.referralReason && <p className="text-xs text-gray-600"><span className="text-gray-400">Reason:</span> {data.referralReason}</p>}
          {data.referralDept && <p className="text-xs text-gray-600"><span className="text-gray-400">Refer to:</span> {data.referralDept}</p>}
          {data.urgency && <p className="text-xs text-gray-600"><span className="text-gray-400">Urgency:</span> {data.urgency}</p>}
          {data.advice && <p className="text-xs text-gray-600"><span className="text-gray-400">Advice:</span> {data.advice}</p>}
        </div>
      )}
    </div>
  );
}

/** Renders the assessment form matching `category`. */
export function SpecialistExamForm({ category, ...props }: ExamFormProps & { category: string }) {
  switch (category) {
    case 'Eye_Specialist': return <EyeExamForm {...props} />;
    case 'Dental': return <DentalExamForm {...props} />;
    case 'ENT': return <ENTExamForm {...props} />;
    case 'Skin_Specialist': return <SkinExamForm {...props} />;
    case 'Pediatrics': return <PediatricsExamForm {...props} />;
    case 'OBGYN': return <OBGYNExamForm {...props} />;
    case 'Community_Medicine':
    case 'Other':
    default:
      return <CommunityMedForm {...props} />;
  }
}
