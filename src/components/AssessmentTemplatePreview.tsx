import React, { useState } from 'react';
import {
  ChevronRight, ClipboardList, Download, Eye, Info, Check,
  RotateCcw, User as UserIcon, Stethoscope
} from 'lucide-react';
import { SPECIALTIES, SpecialtyIcon, isSpecialistRole } from '../constants/specialties';
import { SYMPTOM_CHECKLIST } from '../constants/symptoms';
import { SpecialistExamForm, clinicalCls } from './ExamForms';

type TemplateKey = 'PRE_SCREENING' | string;

interface Props {
  userRole: string;
  userName?: string;
  onBack?: () => void;
  title?: string;
}

const DEMO_FIELDS = [
  'Student Name *', 'Date of Birth *', 'Age (Auto)', 'Sex (Male / Female / Other) *',
  'Class', 'Section', 'Blood Group', 'Registration Number *',
  "Father's Name", "Father's Occupation", "Mother's Name", "Mother's Occupation",
  'Address', 'Pin Code', 'Mobile Number',
];

const VITALS_FIELDS = ['Height (cm)', 'Weight (kg)', 'BMI (Auto-calculated + Category)'];

export default function AssessmentTemplatePreview({ userRole, userName, onBack, title }: Props) {
  const defaultTemplate: TemplateKey = isSpecialistRole(userRole)
    ? (userRole === 'Other' ? 'Community_Medicine' : userRole)
    : 'PRE_SCREENING';

  const [resetVersion, setResetVersion] = useState(0);
  const [selectedTab, setSelectedTab] = useState<TemplateKey>(defaultTemplate);
  const [previewDataByDept, setPreviewDataByDept] = useState<Record<string, any>>({});
  const [checkedSymptoms, setCheckedSymptoms] = useState<string[]>([]);
  const [sampleHeight, setSampleHeight] = useState('');
  const [sampleWeight, setSampleWeight] = useState('');

  const currentExamData = previewDataByDept[selectedTab] || { status: 'N' };
  const updateCurrentExamData = (d: any) => {
    setPreviewDataByDept(prev => ({ ...prev, [selectedTab]: d }));
  };

  const handleResetPreview = () => {
    setResetVersion(v => v + 1);
    if (selectedTab === 'PRE_SCREENING') {
      setCheckedSymptoms([]);
      setSampleHeight('');
      setSampleWeight('');
    } else {
      setPreviewDataByDept(prev => ({ ...prev, [selectedTab]: { status: 'N' } }));
    }
  };

  const calcSampleBmi = () => {
    const h = parseFloat(sampleHeight) / 100;
    const w = parseFloat(sampleWeight);
    if (!h || !w || h <= 0) return '--';
    return (w / (h * h)).toFixed(1);
  };

  const toggleSymptom = (symptom: string) => {
    setCheckedSymptoms(prev =>
      prev.includes(symptom) ? prev.filter(s => s !== symptom) : [...prev, symptom],
    );
  };

  return (
    <div className="assessment-preview mx-auto w-full min-w-0 max-w-6xl space-y-5 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center space-x-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="flex items-center space-x-1 text-sm font-medium text-slate-400 hover:text-cyan-400 transition-colors"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
                <span>Back</span>
              </button>
            )}
            <h2 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
              <Eye className="w-5 h-5 text-cyan-400" />
              <span>{title || 'Questions & Assessment Templates'}</span>
            </h2>
          </div>
          <p className="text-slate-400 text-sm mt-1">
            Inspect pre-screening symptoms and department clinical assessment forms without an active camp.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetPreview}
          className="inline-flex items-center space-x-1.5 self-start sm:self-auto px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold transition-all"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Dry Run</span>
        </button>
      </div>

      {/* Info Notice */}
      <div className="flex items-start space-x-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-300">
        <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-cyan-400" />
        <div>
          <span className="font-bold">Template Preview Mode (Dry Run):</span>{' '}
          You can click through all questions, complaints, dentition diagram, and Normal / Observation / Referral sections to inspect the template. Nothing entered here is saved to the database.
        </div>
      </div>

      {/* Template Switcher */}
      <div className="template-tabs flex flex-wrap gap-2 bg-slate-900/80 backdrop-blur-xl p-2 rounded-2xl border border-slate-800">
        <button
          type="button"
          aria-pressed={selectedTab === 'PRE_SCREENING'}
          onClick={() => setSelectedTab('PRE_SCREENING')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
            selectedTab === 'PRE_SCREENING'
              ? 'bg-violet-500/20 text-violet-300 border-violet-500/40 shadow-sm'
              : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>School Pre-Screening ({SYMPTOM_CHECKLIST.length} Qs)</span>
        </button>

        {SPECIALTIES.map(spec => {
          const active = selectedTab === spec.key;
          const isMine = userRole === spec.key;
          return (
            <button
              key={spec.key}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedTab(spec.key)}
              className={`flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                active
                  ? spec.darkColor
                  : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <SpecialtyIcon specialty={spec.key} className="w-3.5 h-3.5" />
              <span>{spec.label}</span>
              {isMine && (
                <span className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px]">Your Dept</span>
              )}
              {spec.femaleOnly && (
                <span className="ml-0.5 text-[10px] opacity-75">(F)</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Template Body */}
      {selectedTab === 'PRE_SCREENING' ? (
        <div className="clinical-workstation rounded-2xl border border-[#E5E7EB] bg-[#F7F9FB] p-5 sm:p-6 space-y-6 text-[#1F2937]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
            <div>
              <h3 className="text-base font-bold text-[#1F2937] flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-[#2563EB]" />
                <span>School Intake: Demographics, Vitals &amp; Observed Symptoms</span>
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Standard pre-screening questionnaire filled by School POC / registration staff before specialist review.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.open('/api/students/csv-template', '_blank')}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#374151] transition-colors self-start"
            >
              <Download className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Download CSV Template</span>
            </button>
          </div>

          {/* Demographics & Vitals overview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                1. Student &amp; Family Fields ({DEMO_FIELDS.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_FIELDS.map(field => (
                  <span
                    key={field}
                    className="rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1 text-xs font-medium text-[#374151]"
                  >
                    {field}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-white p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                2. Vitals &amp; Auto-BMI ({VITALS_FIELDS.length})
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={clinicalCls.label}>Height (cm)</label>
                  <input
                    type="number"
                    value={sampleHeight}
                    onChange={e => setSampleHeight(e.target.value)}
                    placeholder="e.g. 140"
                    className={clinicalCls.input}
                  />
                </div>
                <div>
                  <label className={clinicalCls.label}>Weight (kg)</label>
                  <input
                    type="number"
                    value={sampleWeight}
                    onChange={e => setSampleWeight(e.target.value)}
                    placeholder="e.g. 35"
                    className={clinicalCls.input}
                  />
                </div>
                <div>
                  <label className={clinicalCls.label}>BMI (Auto)</label>
                  <div className="min-h-[44px] flex items-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-sm font-bold text-[#1F2937]">
                    {calcSampleBmi()}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 19 Symptom Checklist */}
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <div className="flex items-center space-x-2">
                <ClipboardList className="h-4 w-4 text-[#2563EB]" />
                <h4 className="text-sm font-bold uppercase tracking-wider text-[#374151]">
                  3. Teacher-Observed Symptoms Checklist ({SYMPTOM_CHECKLIST.length} Questions)
                </h4>
              </div>
              {checkedSymptoms.length > 0 && (
                <span className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-semibold text-[#B45309]">
                  {checkedSymptoms.length} selected in dry run
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {SYMPTOM_CHECKLIST.map((symptom, index) => {
                const active = checkedSymptoms.includes(symptom);
                return (
                  <button
                    key={symptom}
                    type="button"
                    onClick={() => toggleSymptom(symptom)}
                    className={`flex items-center space-x-3 rounded-lg border px-3 py-2.5 text-left text-xs transition-all ${
                      active
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E3A8A]'
                        : 'border-[#E5E7EB] bg-white text-[#374151] hover:border-[#D1D5DB]'
                    }`}
                  >
                    <div
                      className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border-2 ${
                        active ? 'border-[#2563EB] bg-[#2563EB]' : 'border-[#D1D5DB] bg-white'
                      }`}
                    >
                      {active && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                    </div>
                    <span className="leading-snug">
                      <span className="font-mono text-[#9CA3AF] mr-1.5">{index + 1}.</span>
                      {symptom}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="clinical-workstation rounded-2xl border border-[#E5E7EB] bg-[#F7F9FB] p-5 sm:p-6 text-[#1F2937]">
          <div className="mb-5 flex items-center justify-between border-b border-[#E5E7EB] pb-3">
            <div className="flex items-center space-x-2 text-xs text-[#6B7280]">
              <Stethoscope className="w-4 h-4 text-[#2563EB]" />
              <span>
                Specialist Assessment Template —{' '}
                <strong className="text-[#1F2937]">
                  {SPECIALTIES.find(s => s.key === selectedTab)?.label || selectedTab}
                </strong>
              </span>
            </div>
            <span className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7280]">
              Interactive Preview
            </span>
          </div>

          <div key={selectedTab + resetVersion} className="rounded-lg border border-[#E5E7EB] bg-white p-6">
            <SpecialistExamForm
              category={selectedTab}
              data={currentExamData}
              onChange={updateCurrentExamData}
              doctorInfo={{ name: userName || 'Clinician Preview', role: selectedTab }}
              campName="Template Preview"
              previewMode={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}
