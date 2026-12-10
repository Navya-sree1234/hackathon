import React from 'react';
import type { ItemRecord, MatchRecord, VenueMeta } from '../types';

interface Props {
  venue: VenueMeta;
  items: ItemRecord[];
  matches: MatchRecord[];
}

export const VenueMap: React.FC<Props> = ({ venue, items, matches }) => {
  const venueItems = items.filter((i) => i.venueType === venue.id && i.status !== 'RECOVERED');
  const venueMatches = matches.filter(
    (m) => m.lostItem?.venueType === venue.id && m.foundItem?.venueType === venue.id && m.status !== 'RECOVERED'
  );

  // Build unique edges between neighboring locations
  const edges: Array<{ from: { x: number; y: number }; to: { x: number; y: number }; key: string }> = [];
  const seen = new Set<string>();
  for (const loc of venue.locations) {
    for (const nbName of loc.neighbors) {
      const nb = venue.locations.find((l) => l.name === nbName);
      if (!nb) continue;
      const key = [loc.name, nb.name].sort().join('::');
      if (!seen.has(key)) {
        seen.add(key);
        edges.push({ from: loc, to: nb, key });
      }
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Spatial Proximity Graph — {venue.label}</h3>
          <p className="text-xs text-slate-400">
            Recovery Desk: <span className="text-indigo-300">{venue.recoveryDesk}</span>
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Lost ({venueItems.filter((i) => i.type === 'lost').length})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Found ({venueItems.filter((i) => i.type === 'found').length})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-indigo-400" /> AI Match
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-slate-950/90">
        <svg viewBox="0 0 480 460" className="h-72 w-full">
          <defs>
            <pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#1e293b" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="480" height="460" fill="url(#grid)" />

          {/* Venue walking edges */}
          {edges.map((e) => (
            <line
              key={e.key}
              x1={e.from.x}
              y1={e.from.y}
              x2={e.to.x}
              y2={e.to.y}
              stroke="#334155"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
          ))}

          {/* Active Match Arcs */}
          {venueMatches.map((m) => {
            const x1 = m.lostItem.coordinates?.x ?? 180;
            const y1 = m.lostItem.coordinates?.y ?? 200;
            const x2 = m.foundItem.coordinates?.x ?? 220;
            const y2 = m.foundItem.coordinates?.y ?? 260;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2 - 28;
            return (
              <g key={m.id}>
                <path
                  d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                  fill="none"
                  stroke="#818cf8"
                  strokeWidth="2.8"
                  strokeDasharray="6 4"
                />
                <rect x={mx - 19} y={my - 9} width="38" height="18" rx="9" fill="#312e81" stroke="#818cf8" strokeWidth="1" />
                <text x={mx} y={my + 4} textAnchor="middle" fill="#e0e7ff" fontSize="9" fontWeight="700">
                  {m.overallScore}%
                </text>
              </g>
            );
          })}

          {/* Venue location nodes */}
          {venue.locations.map((loc) => {
            const atLoc = venueItems.filter((i) => i.locationName === loc.name);
            const hasLost = atLoc.some((i) => i.type === 'lost');
            const hasFound = atLoc.some((i) => i.type === 'found');
            return (
              <g key={loc.name}>
                <circle
                  cx={loc.x}
                  cy={loc.y}
                  r={atLoc.length ? 11 : 7}
                  fill={atLoc.length ? '#1e293b' : '#0f172a'}
                  stroke={hasLost && hasFound ? '#a855f7' : hasLost ? '#fb7185' : hasFound ? '#34d399' : '#475569'}
                  strokeWidth={atLoc.length ? 2.5 : 1.5}
                />
                {hasLost && <circle cx={loc.x - 5} cy={loc.y - 6} r="4.5" fill="#fb7185" />}
                {hasFound && <circle cx={loc.x + 5} cy={loc.y - 6} r="4.5" fill="#34d399" />}
                <text
                  x={loc.x}
                  y={loc.y + 22}
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize="10"
                  fontWeight="500"
                >
                  {loc.name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
