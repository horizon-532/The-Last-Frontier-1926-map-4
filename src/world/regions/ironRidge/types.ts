export type IronRidgeAreaId =
  | 'overview'
  | 'iron-ridge-town'
  | 'iron-mining-district'
  | 'pinewood-forest'
  | 'frostfall-valley'
  | 'blackpine-logging-camp'
  | 'high-pass-mountains'
  | 'silverwater-river';

export type LightingPresetId = 'morning' | 'overcast' | 'sunset' | 'dusk';

export interface CameraViewPreset {
  readonly id: IronRidgeAreaId;
  readonly label: string;
  readonly shortLabel: string;
  readonly code: string;
  readonly elevationFt: string;
  readonly description: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly mapPoint?: readonly [number, number];
}

export interface RiverDefinition {
  readonly id: string;
  readonly name: string;
  readonly points: ReadonlyArray<readonly [number, number]>;
  readonly widthAt: (t: number) => number;
  readonly depthAt: (t: number) => number;
  readonly isMain: boolean;
  readonly waterSurfaceOffset: number;
}

export type RoadClass = 'main' | 'street' | 'mining' | 'logging' | 'trail';

export interface RoadDefinition {
  readonly id: string;
  readonly name: string;
  readonly roadClass: RoadClass;
  readonly width: number;
  readonly points: ReadonlyArray<readonly [number, number]>;
}

export type BridgeStyle = 'timber-truss' | 'timber-wagon' | 'timber-foot' | 'stone-arch';

export interface BridgeDefinition {
  readonly id: string;
  readonly name: string;
  readonly style: BridgeStyle;
  readonly start: readonly [number, number];
  readonly end: readonly [number, number];
  readonly width: number;
  readonly deckYOverride?: number;
  readonly clearance: number;
}

export interface BuildingFootprint {
  readonly id: string;
  readonly area: Exclude<IronRidgeAreaId, 'overview'>;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly rotation: number;
  readonly padMargin: number;
  readonly targetElevation?: number;
}

export interface ScenePerformanceStats {
  readonly coreChunks: number;
  readonly treeInstances: number;
  readonly rockInstances: number;
  readonly buildingsCount: number;
  readonly bridgesCount: number;
  readonly roadSegments: number;
  readonly trianglesEstimate: number;
}

export interface LightingPresetConfig {
  readonly id: LightingPresetId;
  readonly label: string;
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly skyBottom: string;
  readonly fogColor: string;
  readonly fogDensity: number;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly sunPosition: readonly [number, number, number];
  readonly fillColor: string;
  readonly fillIntensity: number;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly exposure: number;
  readonly mistOpacity: number;
  readonly lanternEmissive: number;
  readonly windowEmissive: number;
}
