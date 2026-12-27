import { ShieldCheck } from 'lucide-react';
import { CAMPUS_ZONES } from '../lib/campusZones.js';

export function CampusZoneMap({ items = [], selectedZoneId = '', onSelectZone }) {
  const countsByZone = new Map();
  for (const zone of CAMPUS_ZONES) {
    countsByZone.set(zone.id, { lost: 0, found: 0 });
  }
  for (const item of items) {
    if (!item?.zoneId || item.status !== 'open') continue;
    const entry = countsByZone.get(item.zoneId);
    if (!entry) continue;
    if (item.type === 'lost') entry.lost += 1;
    if (item.type === 'found') entry.found += 1;
  }

  function handleZoneClick(zoneId) {
    onSelectZone?.(selectedZoneId === zoneId ? '' : zoneId);
  }

  return (
    <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[1.125rem] font-semibold tracking-[-0.02em] text-neutral-900">
            Campus zone map
          </h2>
          <p className="text-[0.8125rem] text-neutral-600 mt-0.5">
            Select a zone pin to filter reports. Click again to clear.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[0.75rem] text-neutral-700 font-mono-tabular">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600" aria-hidden="true" />
            Lost
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
            Found
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            Safe desk
          </span>
        </div>
      </div>

      <div className="relative rounded-xl border border-neutral-200 bg-neutral-50 overflow-hidden">
        <svg
          viewBox="0 0 100 100"
          role="img"
          aria-label="Interactive campus zone map"
          className="w-full h-[360px] sm:h-[420px] block"
        >
          {/* Swiss architectural 10x10 grid */}
          {Array.from({ length: 9 }).map((_, idx) => {
            const pos = (idx + 1) * 10;
            const isMajor = pos === 50;
            return (
              <g key={pos}>
                <line
                  x1={pos}
                  y1={0}
                  x2={pos}
                  y2={100}
                  stroke="var(--border-subtle)"
                  strokeWidth={isMajor ? '0.4' : '0.25'}
                />
                <line
                  x1={0}
                  y1={pos}
                  x2={100}
                  y2={pos}
                  stroke="var(--border-subtle)"
                  strokeWidth={isMajor ? '0.4' : '0.25'}
                />
              </g>
            );
          })}

          {/* Architectural grid axis labels */}
          {Array.from({ length: 9 }).map((_, idx) => {
            const pos = (idx + 1) * 10;
            return (
              <g key={`label-${pos}`} fill="var(--ink-muted)" opacity="0.55">
                <text
                  x={pos}
                  y="2.4"
                  textAnchor="middle"
                  fontSize="1.65"
                  style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                >
                  {pos}
                </text>
                <text
                  x="1.4"
                  y={pos + 0.55}
                  textAnchor="start"
                  fontSize="1.65"
                  style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                >
                  {String.fromCharCode(65 + idx)}
                </text>
              </g>
            );
          })}

          {/* Dashed walkways radiating from Central Library (50, 50) */}
          <g
            stroke="var(--ink-muted)"
            strokeOpacity="0.4"
            strokeWidth="0.45"
            strokeDasharray="1.5 1.2"
          >
            <line x1="50" y1="50" x2="42" y2="44" />
            <line x1="50" y1="50" x2="58" y2="54" />
            <line x1="50" y1="50" x2="28" y2="35" />
            <line x1="50" y1="50" x2="34" y2="62" />
            <line x1="50" y1="50" x2="76" y2="26" />
            <line x1="28" y1="35" x2="18" y2="18" />
            <line x1="58" y1="54" x2="82" y2="80" />
          </g>

          {CAMPUS_ZONES.map((zone) => {
            const counts = countsByZone.get(zone.id) || { lost: 0, found: 0 };
            const isSelected = selectedZoneId === zone.id;
            const hasTotal = counts.lost + counts.found > 0;

            return (
              <g
                key={zone.id}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`${zone.name}: ${counts.lost} lost, ${counts.found} found`}
                onClick={() => handleZoneClick(zone.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleZoneClick(zone.id);
                  }
                }}
                className="group cursor-pointer focus:outline-none"
                transform={`translate(${zone.x}, ${zone.y})`}
              >
                {/* Keyboard focus-visible ring */}
                <circle
                  r={zone.isSafeHandoffSpot ? 6.6 : 5.2}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="0.65"
                  className="opacity-0 group-focus-visible:opacity-100"
                />

                {zone.isSafeHandoffSpot && (
                  <circle
                    r={isSelected ? 5.6 : 4.8}
                    fill="var(--accent)"
                    fillOpacity={isSelected ? '0.12' : '0.06'}
                    stroke="var(--accent)"
                    strokeWidth={isSelected ? 0.8 : 0.5}
                    strokeDasharray={isSelected ? 'none' : '1.3 0.9'}
                  />
                )}
                <circle
                  r={isSelected ? 3.9 : 3.2}
                  fill={isSelected ? 'var(--accent)' : hasTotal ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                  stroke="var(--bg-surface)"
                  strokeWidth="0.65"
                />

                {counts.lost > 0 && (
                  <g transform="translate(-3.4, -3.4)">
                    <circle r="2" fill="#d97706" stroke="var(--bg-surface)" strokeWidth="0.35" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="2.1"
                      fontWeight="700"
                      fill="#ffffff"
                      style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                    >
                      {counts.lost}
                    </text>
                  </g>
                )}

                {counts.found > 0 && (
                  <g transform="translate(3.4, -3.4)">
                    <circle r="2" fill="#059669" stroke="var(--bg-surface)" strokeWidth="0.35" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="2.1"
                      fontWeight="700"
                      fill="#ffffff"
                      style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}
                    >
                      {counts.found}
                    </text>
                  </g>
                )}

                <text
                  y="7"
                  textAnchor="middle"
                  fontSize="2.45"
                  fontWeight={isSelected ? '700' : '600'}
                  fill={isSelected ? 'var(--accent)' : 'var(--ink-primary)'}
                  style={{ paintOrder: 'stroke', stroke: 'var(--bg-canvas)', strokeWidth: '0.9px' }}
                >
                  {zone.name.split(' / ')[0]}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap gap-2">
        {CAMPUS_ZONES.map((zone) => {
          const counts = countsByZone.get(zone.id) || { lost: 0, found: 0 };
          const isSelected = selectedZoneId === zone.id;
          return (
            <button
              key={zone.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleZoneClick(zone.id)}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[0.75rem] font-medium border transition-colors ${
                isSelected
                  ? 'border-accent bg-accent-subtle text-accent'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100 hover:border-neutral-300'
              }`}
            >
              {zone.isSafeHandoffSpot && (
                <ShieldCheck className="w-3 h-3 text-accent shrink-0" aria-hidden="true" />
              )}
              <span>{zone.name.split(' / ')[0]}</span>
              <span className="font-mono-tabular text-[0.7rem] text-neutral-500">
                {counts.lost}L/{counts.found}F
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
