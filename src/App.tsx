import { useCallback, useEffect, useRef, useState } from 'react';
import { ExplorerHud } from './components/ExplorerHud';
import { TopographicMapModal } from './components/TopographicMapModal';
import { IronRidgeSceneController, mountIronRidgeScene } from './world/regions/ironRidge/IronRidgeScene';
import { IronRidgeAreaId, LightingPresetId } from './world/regions/ironRidge/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<IronRidgeSceneController | null>(null);

  const [activeArea, setActiveArea] = useState<IronRidgeAreaId>('overview');
  const [lighting, setLighting] = useState<LightingPresetId>('morning');
  const [collapsed, setCollapsed] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const controller = mountIronRidgeScene(
      el,
      () => setContextLost(true),
      () => setLoading(false)
    );
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyH') setCollapsed((prev) => !prev);
      if (e.code === 'KeyM') setMapOpen((prev) => !prev);
      if (e.code === 'Escape') setMapOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelectArea = useCallback((id: IronRidgeAreaId) => {
    setActiveArea(id);
    controllerRef.current?.setAreaPreset(id);
  }, []);

  const handleSelectLighting = useCallback((id: LightingPresetId) => {
    setLighting(id);
    controllerRef.current?.setLightingPreset(id);
  }, []);

  const handleReset = useCallback(() => {
    setActiveArea('overview');
    controllerRef.current?.resetCamera();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#121619]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Initial loading curtain (clears immediately once world geometry & shaders mount) */}
      {loading && !contextLost && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 text-center"
          style={{ backgroundColor: '#14191c' }}
        >
          <p className="text-xs tracking-[0.26em] text-[#b9ae9a]" style={{ fontFamily: 'var(--font-mono)' }}>
            THE LAST FRONTIER · 1926
          </p>
          <h1
            className="text-3xl font-semibold tracking-[0.16em] text-[#f2eadb]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Iron Ridge
          </h1>
          <p className="text-xs text-[#9c9282]">Generating alpine terrain, pine forests, riverways & settlements…</p>
        </div>
      )}

      {contextLost && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 p-6 text-center"
          style={{ backgroundColor: '#14191c' }}
        >
          <h2 className="text-xl font-semibold text-[#f2eadb]" style={{ fontFamily: 'var(--font-display)' }}>
            Graphics Context Interrupted
          </h2>
          <p className="max-w-sm text-sm text-[#b9ae9a]">
            The 3D WebGL view lost hardware access. Reload the page to rebuild Iron Ridge.
          </p>
        </div>
      )}

      <ExplorerHud
        activeArea={activeArea}
        lighting={lighting}
        collapsed={collapsed}
        onSelectArea={handleSelectArea}
        onSelectLighting={handleSelectLighting}
        onOpenMap={() => setMapOpen(true)}
        onResetCamera={handleReset}
        onToggleCollapsed={() => setCollapsed((prev) => !prev)}
      />

      <TopographicMapModal
        open={mapOpen}
        activeArea={activeArea}
        onSelectArea={handleSelectArea}
        onClose={() => setMapOpen(false)}
      />
    </main>
  );
}
