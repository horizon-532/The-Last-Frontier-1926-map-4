import { ChevronDown, ChevronUp, Map, RotateCcw } from 'lucide-react';
import { IRON_RIDGE_AREAS, LIGHTING_PRESETS } from '../world/regions/ironRidge/geography';
import { IronRidgeAreaId, LightingPresetId } from '../world/regions/ironRidge/types';

interface ExplorerHudProps {
  readonly activeArea: IronRidgeAreaId;
  readonly lighting: LightingPresetId;
  readonly collapsed: boolean;
  readonly onSelectArea: (id: IronRidgeAreaId) => void;
  readonly onSelectLighting: (id: LightingPresetId) => void;
  readonly onOpenMap: () => void;
  readonly onResetCamera: () => void;
  readonly onToggleCollapsed: () => void;
}

const LIGHTING_ORDER: ReadonlyArray<LightingPresetId> = ['morning', 'overcast', 'sunset', 'dusk'];

export function ExplorerHud({
  activeArea,
  lighting,
  collapsed,
  onSelectArea,
  onSelectLighting,
  onOpenMap,
  onResetCamera,
  onToggleCollapsed,
}: ExplorerHudProps) {
  const current = IRON_RIDGE_AREAS.find((a) => a.id === activeArea) ?? IRON_RIDGE_AREAS[0];

  return (
    <>
      {/* Minimal Editorial Title — Top-Left (Zero Pills, Zero Pulsing Dots, Unobstructed Viewport) */}
      <div className="pointer-events-none fixed left-5 top-5 z-20 max-w-md select-none">
        <h1
          className="text-2xl font-semibold tracking-[0.12em] text-[#f5efe2] drop-shadow-[0_2px_10px_rgba(0,0,0,0.72)] sm:text-3xl"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Iron Ridge
        </h1>
        <p className="mt-0.5 text-xs tracking-wide text-[#e2d7c2]/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
          The Last Frontier (1926) · {current.code} · {current.elevationFt}
        </p>
        {!collapsed && (
          <p className="mt-2 hidden max-w-sm text-xs leading-relaxed text-[#dfd5c3]/88 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] sm:block">
            {current.description}
          </p>
        )}
      </div>

      {/* Collapsible Unified Bottom Control Dock — solid translucent rgba (zero backdrop-blur over WebGL) */}
      <div className="fixed bottom-4 left-1/2 z-30 flex w-[min(980px,95vw)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="mb-1.5 flex cursor-pointer items-center gap-1.5 rounded-t-md border border-b-0 px-3 py-1 text-[11px] font-medium tracking-wide text-[#e2d6c0] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8a06a]"
          style={{
            backgroundColor: 'rgba(20, 24, 27, 0.9)',
            borderColor: 'rgba(214, 196, 165, 0.24)',
          }}
        >
          {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        {!collapsed && (
          <div
            className="w-full rounded-xl border px-3 py-2.5 shadow-2xl"
            style={{
              backgroundColor: 'rgba(20, 24, 27, 0.92)',
              borderColor: 'rgba(214, 196, 165, 0.24)',
            }}
          >
            {/* Row 1: All 7 Geographical Areas + Overview */}
            <div className="hud-scroll flex items-center gap-1 overflow-x-auto pb-2" role="tablist" aria-label="Iron Ridge areas">
              {IRON_RIDGE_AREAS.map((area) => {
                const isActive = area.id === activeArea;
                return (
                  <button
                    key={area.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onSelectArea(area.id)}
                    className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8a06a] ${
                      isActive
                        ? 'bg-[#c99e63] text-[#17191c]'
                        : 'text-[#d9ceba] hover:bg-[#2a3136] hover:text-white'
                    }`}
                  >
                    {area.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Atmosphere Presets + Atlas Map + Reset Camera */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
              style={{ borderColor: 'rgba(214, 196, 165, 0.14)' }}
            >
              <div className="flex items-center gap-1 overflow-x-auto">
                {LIGHTING_ORDER.map((lid) => {
                  const preset = LIGHTING_PRESETS[lid];
                  const active = lid === lighting;
                  return (
                    <button
                      key={lid}
                      type="button"
                      onClick={() => onSelectLighting(lid)}
                      className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8a06a] ${
                        active
                          ? 'border-[#c99e63] bg-[#c99e63]/20 text-[#f5e7cb]'
                          : 'border-transparent text-[#beb29e] hover:bg-[#282f34] hover:text-[#f2e8d7]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden text-[11px] text-[#a79c89] lg:inline" style={{ fontFamily: 'var(--font-mono)' }}>
                  Drag to orbit · Scroll to zoom · WASD to roam
                </span>
                <button
                  type="button"
                  onClick={onOpenMap}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium text-[#ede3d0] transition-colors hover:bg-[#2a3136] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8a06a]"
                  style={{ borderColor: 'rgba(214, 196, 165, 0.25)' }}
                >
                  <Map className="h-3.5 w-3.5" />
                  <span>Survey Map</span>
                </button>
                <button
                  type="button"
                  onClick={onResetCamera}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium text-[#d8ccb7] transition-colors hover:bg-[#2a3136] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8a06a]"
                  style={{ borderColor: 'rgba(214, 196, 165, 0.2)' }}
                  title="Reset view"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
