import { useMemo } from 'react';
import { X } from 'lucide-react';
import {
  AREA_LABELS_FOR_MAP,
  BRIDGE_DEFINITIONS,
  COMPILED_RIVERS,
  COMPILED_ROADS,
  CORE_HALF_SIZE,
} from '../world/regions/ironRidge/geography';
import { groundHeightAt } from '../world/regions/ironRidge/heightfield';
import { IronRidgeAreaId } from '../world/regions/ironRidge/types';

interface TopographicMapModalProps {
  readonly open: boolean;
  readonly activeArea: IronRidgeAreaId;
  readonly onSelectArea: (id: IronRidgeAreaId) => void;
  readonly onClose: () => void;
}

const SIZE = 560;

function worldToMap(x: number, z: number): [number, number] {
  const u = ((x + CORE_HALF_SIZE) / (CORE_HALF_SIZE * 2)) * SIZE;
  const v = ((z + CORE_HALF_SIZE) / (CORE_HALF_SIZE * 2)) * SIZE;
  return [u, v];
}

function buildSvgPath(points: ReadonlyArray<{ x: number; z: number }>): string {
  if (points.length === 0) return '';
  return points
    .map((p, i) => {
      const [u, v] = worldToMap(p.x, p.z);
      return `${i === 0 ? 'M' : 'L'}${u.toFixed(1)},${v.toFixed(1)}`;
    })
    .join(' ');
}

export function TopographicMapModal({
  open,
  activeArea,
  onSelectArea,
  onClose,
}: TopographicMapModalProps) {
  // Sample live Iron Ridge heightfield once into a clean parchment relief grid
  const elevationTiles = useMemo(() => {
    const res = 56;
    const cell = SIZE / res;
    const out: Array<{ x: number; y: number; fill: string }> = [];
    for (let rz = 0; rz < res; rz++) {
      const wz = -CORE_HALF_SIZE + ((rz + 0.5) / res) * (CORE_HALF_SIZE * 2);
      for (let cx = 0; cx < res; cx++) {
        const wx = -CORE_HALF_SIZE + ((cx + 0.5) / res) * (CORE_HALF_SIZE * 2);
        const h = groundHeightAt(wx, wz);
        let fill = '#263029';
        if (h > 170) fill = '#8a8d8e';
        else if (h > 135) fill = '#5f6058';
        else if (h > 100) fill = '#4c4b3f';
        else if (h > 70) fill = '#394132';
        else if (h > 44) fill = '#2d372b';
        else if (h > 24) fill = '#263125';
        else fill = '#1e2824';
        out.push({ x: cx * cell, y: rz * cell, fill });
      }
    }
    return { cell, tiles: out };
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(11, 14, 17, 0.82)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Iron Ridge Topographic Atlas"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[660px] rounded-xl border p-5 shadow-2xl"
        style={{
          backgroundColor: '#191e21',
          borderColor: 'rgba(214, 196, 165, 0.25)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-4 border-b pb-3" style={{ borderColor: 'rgba(214, 196, 165, 0.14)' }}>
          <div>
            <h2
              className="text-lg font-semibold tracking-wider text-[#efe7d8]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Iron Ridge Geological Survey
            </h2>
            <p className="text-xs text-[#b7ad9a]" style={{ fontFamily: 'var(--font-mono)' }}>
              1,600m × 1,600m Core Region · Scale 1:10,000 · 1926 Survey
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border text-[#d8ccb7] transition-colors hover:bg-[#2a3136] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8a06a]"
            style={{ borderColor: 'rgba(214, 196, 165, 0.2)' }}
            aria-label="Close topographic map"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mx-auto overflow-hidden rounded-lg border" style={{ maxWidth: SIZE, borderColor: 'rgba(214, 196, 165, 0.22)' }}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block h-auto w-full">
            {/* Live elevation relief */}
            {elevationTiles.tiles.map((t, idx) => (
              <rect
                key={idx}
                x={t.x}
                y={t.y}
                width={elevationTiles.cell + 0.5}
                height={elevationTiles.cell + 0.5}
                fill={t.fill}
              />
            ))}

            {/* Subtle survey grid */}
            {[1, 2, 3].map((k) => {
              const p = (k / 4) * SIZE;
              return (
                <g key={k} opacity="0.14">
                  <line x1={p} y1={0} x2={p} y2={SIZE} stroke="#efe4ce" strokeWidth="0.8" strokeDasharray="4 4" />
                  <line x1={0} y1={p} x2={SIZE} y2={p} stroke="#efe4ce" strokeWidth="0.8" strokeDasharray="4 4" />
                </g>
              );
            })}

            {/* Rivers */}
            {COMPILED_RIVERS.map((rv) => (
              <path
                key={rv.def.id}
                d={buildSvgPath(rv.samples)}
                fill="none"
                stroke={rv.def.isMain ? '#4f8ea8' : '#65a3bb'}
                strokeWidth={rv.def.isMain ? 7.5 : 3.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Roads & Trails */}
            {COMPILED_ROADS.map((rd) => {
              const isTrail = rd.def.roadClass === 'trail';
              const isMain = rd.def.roadClass === 'main' || rd.def.roadClass === 'street';
              return (
                <path
                  key={rd.def.id}
                  d={buildSvgPath(rd.samples)}
                  fill="none"
                  stroke={isTrail ? '#c8b490' : isMain ? '#e3c898' : '#bd9767'}
                  strokeWidth={isTrail ? 1.4 : isMain ? 2.6 : 2.0}
                  strokeDasharray={isTrail ? '4 3' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.92}
                />
              );
            })}

            {/* Bridges */}
            {BRIDGE_DEFINITIONS.map((br) => {
              const [x1, y1] = worldToMap(br.start[0], br.start[1]);
              const [x2, y2] = worldToMap(br.end[0], br.end[1]);
              return (
                <line
                  key={br.id}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#fff0cf"
                  strokeWidth="4"
                  strokeLinecap="butt"
                />
              );
            })}

            {/* Interactive Area Markers */}
            {AREA_LABELS_FOR_MAP.map((area) => {
              const [mx, my] = worldToMap(area.x, area.z);
              const selected = activeArea === area.id;
              return (
                <g
                  key={area.id}
                  className="cursor-pointer"
                  onClick={() => {
                    onSelectArea(area.id);
                    onClose();
                  }}
                >
                  <circle
                    cx={mx}
                    cy={my}
                    r={selected ? 8 : 5.5}
                    fill={selected ? '#d8a662' : '#1b2024'}
                    stroke="#f0e4cd"
                    strokeWidth={selected ? 2.4 : 1.8}
                  />
                  <text
                    x={mx}
                    y={my - 11}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="600"
                    fill="#f6efe1"
                    stroke="#111518"
                    strokeWidth="3.2"
                    paintOrder="stroke"
                    style={{ fontFamily: 'var(--font-body)' }}
                  >
                    {area.name}
                  </text>
                </g>
              );
            })}

            {/* Compass Rose */}
            <g transform="translate(522, 42)" opacity="0.88">
              <line x1="0" y1="16" x2="0" y2="-16" stroke="#ede2cc" strokeWidth="1.4" />
              <line x1="-10" y1="0" x2="10" y2="0" stroke="#ede2cc" strokeWidth="1" />
              <polygon points="0,-18 -4,-6 4,-6" fill="#ede2cc" />
              <text x="0" y="-22" textAnchor="middle" fontSize="10" fill="#ede2cc" style={{ fontFamily: 'var(--font-mono)' }}>
                N
              </text>
            </g>
          </svg>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#c7baa4]" style={{ fontFamily: 'var(--font-mono)' }}>
          <div className="flex flex-wrap items-center gap-4">
            <span>Click any marker to travel</span>
            <span>— Roads</span>
            <span>- - Trails</span>
            <span>■ Rivers</span>
          </div>
          <span>Elev. 4,280 – 7,960 ft</span>
        </div>
      </div>
    </div>
  );
}
