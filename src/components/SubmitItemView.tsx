import React, { useState } from 'react';
import { UploadCloud, Sparkles, MapPin, Lock, Loader2, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import type { MatchRecord, VenueMeta, VenueType } from '../types';

interface Props {
  venues: Record<VenueType, VenueMeta>;
  categories: string[];
  onSubmitted: (result: { matches: MatchRecord[] }) => void;
}

const DEMO_PRESETS = [
  {
    label: 'Demo 1: Lost Sony Headphones (Event)',
    data: {
      type: 'lost' as const,
      title: 'Lost Sony WH-1000XM5 Headphones in black pouch',
      description: 'Misplaced my matte black Sony WH-1000XM5 wireless headphones near the Main Keynote Stage right after the AI keynote.',
      category: 'Electronics',
      brand: 'Sony',
      secretDetails: 'Orange zip tie tag inside carrying case; braided red USB-C cable inside',
      venueType: 'event' as VenueType,
      locationName: 'Main Keynote Stage',
      reporterName: 'Alex Rivera',
      reporterContact: 'alex.r@techconf.org',
    },
  },
  {
    label: 'Demo 2: Found AirPods in Blue Case (Event)',
    data: {
      type: 'found' as const,
      title: 'Found Apple AirPods Pro in Royal Blue Silicone Case',
      description: 'Picked up a pair of AirPods Pro inside a blue silicone case with a silver carabiner on a table at Food Court Pavilion.',
      category: 'Electronics',
      brand: 'Apple',
      secretDetails: 'Engraved initials D.T. inside charging lid; silver carabiner clip on blue case',
      venueType: 'event' as VenueType,
      locationName: 'Food Court Pavilion',
      reporterName: 'Booth Staff Priya',
      reporterContact: 'priya@techconf.org',
    },
  },
  {
    label: 'Demo 3: Lost Student ID Card (Campus)',
    data: {
      type: 'lost' as const,
      title: 'Lost University Student ID Card on Navy Lanyard',
      description: 'Dropped my student ID badge on a navy lanyard outside Science & Engineering Hall this morning.',
      category: 'Identification Card',
      brand: '',
      secretDetails: 'Elena Vance; ID ending 4829; gold star pin on lanyard',
      venueType: 'campus' as VenueType,
      locationName: 'Science & Engineering Hall',
      reporterName: 'Elena Vance',
      reporterContact: 'elena.vance@campus.edu',
    },
  },
];

export const SubmitItemView: React.FC<Props> = ({ venues, categories, onSubmitted }) => {
  const [type, setType] = useState<'lost' | 'found'>('lost');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [secretDetails, setSecretDetails] = useState('');
  const [venueType, setVenueType] = useState<VenueType>('campus');
  const [locationName, setLocationName] = useState(venues.campus?.locations[0]?.name || '');
  const [occurredAt, setOccurredAt] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState<{ matchesCount: number; topScore?: number } | null>(null);

  const handleVenueChange = (vt: VenueType) => {
    setVenueType(vt);
    const firstLoc = venues[vt]?.locations[0]?.name || '';
    setLocationName(firstLoc);
  };

  const applyPreset = (preset: (typeof DEMO_PRESETS)[number]['data']) => {
    setType(preset.type);
    setTitle(preset.title);
    setDescription(preset.description);
    setCategory(preset.category);
    setBrand(preset.brand);
    setSecretDetails(preset.secretDetails);
    setVenueType(preset.venueType);
    setLocationName(preset.locationName);
    setReporterName(preset.reporterName);
    setReporterContact(preset.reporterContact);
    setError('');
    setLastResult(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setImageFile(f);
    if (f) {
      setPreviewUrl(URL.createObjectURL(f));
    } else {
      setPreviewUrl('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setLastResult(null);

    try {
      const fd = new FormData();
      fd.append('type', type);
      fd.append('title', title);
      fd.append('description', description);
      if (category) fd.append('category', category);
      if (brand) fd.append('brand', brand);
      if (secretDetails) fd.append('secretDetails', secretDetails);
      fd.append('venueType', venueType);
      fd.append('locationName', locationName);
      fd.append('occurredAt', new Date(occurredAt).toISOString());
      fd.append('reporterName', reporterName || 'Anonymous User');
      fd.append('reporterContact', reporterContact || 'user@reclaim.local');
      if (imageFile) fd.append('image', imageFile);

      const res = await api.submitItem(fd);
      setLastResult({
        matchesCount: res.matches.length,
        topScore: res.matches[0]?.overallScore,
      });
      onSubmitted(res);
    } catch (err: any) {
      setError(err.message || 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const venueLocations = venues[venueType]?.locations || [];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Submit Lost or Found Report</h2>
              <p className="text-xs text-slate-400">
                Triggers IntakeVision, Spatial-Semantic Matching, Verification & Notification agents autonomously.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setType('lost')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  type === 'lost' ? 'bg-rose-500 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                I Lost Something
              </button>
              <button
                type="button"
                onClick={() => setType('found')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                  type === 'found' ? 'bg-emerald-500 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                I Found Something
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Item Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === 'lost'
                    ? 'e.g. Lost Sony WH-1000XM5 Headphones'
                    : 'e.g. Found Blue AirPods Pro Case near Food Court'
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Detailed Visual & Contextual Description *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Color, brand, stickers, scratches, case, exact spot where it was lost or found..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Category (optional — AI auto-detects)
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Auto-detect via IntakeVisionAgent</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Brand (optional)</label>
              <input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Apple, Sony, Hydro Flask, Fossil..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Venue Context</label>
              <select
                value={venueType}
                onChange={(e) => handleVenueChange(e.target.value as VenueType)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                {Object.values(venues).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-indigo-400" /> Location / Zone
              </label>
              <select
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                {venueLocations.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name} ({loc.zone})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Date & Time Occurred</label>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Your Name & Contact</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  value={reporterContact}
                  onChange={(e) => setReporterContact(e.target.value)}
                  placeholder="Email or Phone"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <Lock className="h-3.5 w-3.5" />
                {type === 'found'
                  ? 'Private Verification Clues (Hidden from Public — Used by VerificationAgent)'
                  : 'Private Ownership Details (Helps Confirm Your Identity Later)'}
              </label>
              <input
                value={secretDetails}
                onChange={(e) => setSecretDetails(e.target.value)}
                placeholder="e.g. Lockscreen wallpaper; sticker inside lid; ID last 4 digits; cards inside wallet (separate with ;)"
                className="w-full rounded-xl border border-amber-500/30 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Upload Item Photo (PNG, JPG, SVG — analyzed for color & visual signature)
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 transition hover:border-indigo-500/60">
                <div className="flex items-center gap-3">
                  <UploadCloud className="h-6 w-6 text-indigo-400" />
                  <div className="text-xs">
                    <p className="font-medium text-slate-200">
                      {imageFile ? imageFile.name : 'Click to attach photo for IntakeVisionAgent'}
                    </p>
                    <p className="text-slate-500">Extracts dominant RGB palette, histogram & aspect ratio</p>
                  </div>
                </div>
                {previewUrl && (
                  <img src={previewUrl} alt="Preview" className="h-14 w-14 rounded-lg object-cover ring-1 ring-slate-700" />
                )}
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {lastResult && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Agentic workflow completed!{' '}
                {lastResult.matchesCount > 0
                  ? `Found ${lastResult.matchesCount} autonomous match(es) (top score ${lastResult.topScore}%). Check "Matches & Verification" tab!`
                  : 'Item indexed and actively monitored for future incoming matches.'}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {submitting ? 'Running Coordinated Agentic Workflow...' : `Submit ${type === 'lost' ? 'Lost' : 'Found'} Report`}
          </button>
        </form>
      </div>

      {/* Quick Demo Presets */}
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            1-Click Demo Scenarios
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Prefill realistic lost/found submissions designed to match existing items in the database so you can watch the agents work live.
          </p>
          <div className="mt-4 space-y-2.5">
            {DEMO_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.data)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 p-3 text-left transition hover:border-indigo-500/60 hover:bg-slate-900"
              >
                <div className="text-xs font-semibold text-indigo-300">{p.label}</div>
                <div className="mt-1 text-[11px] text-slate-400 line-clamp-2">{p.data.description}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
