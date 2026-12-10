import React, { useState } from 'react';
import { Search, MapPin, Clock, Lock, Tag } from 'lucide-react';
import type { ItemRecord, VenueType } from '../types';

interface Props {
  items: ItemRecord[];
}

export const RegistryView: React.FC<Props> = ({ items }) => {
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [venueFilter, setVenueFilter] = useState<'all' | VenueType>('all');
  const [query, setQuery] = useState('');

  const filtered = items.filter((it) => {
    if (typeFilter !== 'all' && it.type !== typeFilter) return false;
    if (venueFilter !== 'all' && it.venueType !== venueFilter) return false;
    if (query) {
      const q = query.toLowerCase();
      return (
        it.title.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.locationName.toLowerCase().includes(q) ||
        it.brand.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="relative min-w-64 flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by item, brand, location, or category..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'lost', 'found'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                typeFilter === t ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
          <select
            value={venueFilter}
            onChange={(e) => setVenueFilter(e.target.value as any)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Venues</option>
            <option value="campus">University Campus</option>
            <option value="public_space">Public Transit / Airport</option>
            <option value="event">Large Conference / Event</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 transition hover:border-slate-700"
          >
            <div>
              {item.imagePath && (
                <div className="relative h-40 w-full bg-slate-950">
                  <img src={item.imagePath} alt={item.title} className="h-full w-full object-cover" />
                  <span
                    className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      item.type === 'lost' ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-white'
                    }`}
                  >
                    {item.type}
                  </span>
                  <span className="absolute right-3 top-3 rounded-full bg-slate-950/80 px-2.5 py-0.5 text-[10px] font-semibold text-slate-200">
                    {item.status}
                  </span>
                </div>
              )}

              <div className="p-4">
                <div className="flex items-center justify-between gap-2 text-[11px] text-indigo-300">
                  <span className="flex items-center gap-1 font-medium">
                    <Tag className="h-3 w-3" /> {item.category}
                  </span>
                  {item.brand && <span className="text-slate-400">{item.brand}</span>}
                </div>
                <h4 className="mt-1 text-sm font-semibold text-white">{item.title}</h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-400 line-clamp-2">{item.description}</p>

                {/* AI Extracted Tags */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {item.primaryColors.map((c) => (
                    <span
                      key={c}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] capitalize text-slate-300"
                    >
                      {c}
                    </span>
                  ))}
                  {item.distinctiveFeatures.slice(0, 2).map((f) => (
                    <span
                      key={f}
                      className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-200"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800/80 bg-slate-950/50 px-4 py-2.5 text-[11px] text-slate-400">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 truncate">
                  <MapPin className="h-3 w-3 text-indigo-400" /> {item.locationName}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Clock className="h-3 w-3" /> {new Date(item.occurredAt).toLocaleDateString()}
                </span>
              </div>
              {item.type === 'found' && (
                <div className="mt-1 flex items-center gap-1 text-[10px] text-amber-300/80">
                  <Lock className="h-3 w-3" /> Private verification attributes hidden from public view
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
