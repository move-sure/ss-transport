'use client';

import { HUB_STATUS, HUB_ORDER } from './shared';

/** Segmented bar from hub_counts: green crossing · blue godown · amber short · red nahi aaya · grey delivered · pending. */
export default function HubProgressBar({ counts, showLegend = false, height = 'h-2.5' }) {
  const total = Number(counts?.total) || 0;
  if (!total) return <div className={`${height} rounded-full bg-gray-100`} />;
  return (
    <div>
      <div className={`flex ${height} rounded-full overflow-hidden bg-gray-100 border border-gray-200`}>
        {HUB_ORDER.map((k) => {
          const v = Number(counts?.[k]) || 0;
          if (!v) return null;
          return <div key={k} className={`${HUB_STATUS[k].bar} h-full`} style={{ width: `${(v / total) * 100}%` }} title={`${HUB_STATUS[k].label}: ${v}`} />;
        })}
      </div>
      {showLegend && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs font-semibold">
          {HUB_ORDER.map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className={`w-2.5 h-2.5 rounded-sm ${HUB_STATUS[k].bar} ${k === 'pending' ? 'border border-gray-400' : ''}`} />
              {Number(counts?.[k]) || 0} {HUB_STATUS[k].short.toLowerCase()}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
