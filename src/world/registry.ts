/**
 * World Registry — The Last Frontier (1926)
 *
 * Keeps every geographical region independent and isolated with its own
 * coordinate bounds, metadata, and builder module so regions never overwrite
 * or collide with one another.
 *
 * Note on repository state: This workspace did not contain existing source
 * modules for Saint Creek, Blackwater Country, Redstone Valley, or Dustfall
 * Desert. Their region identifiers are reserved below strictly as untouched
 * boundary slots so future imports never duplicate or collide with Iron Ridge.
 */

export type RegionId =
  | 'iron-ridge'
  | 'saint-creek'
  | 'blackwater-country'
  | 'redstone-valley'
  | 'dustfall-desert';

export interface RegionBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly outerMargin: number;
  readonly baseElevationMeters: number;
  readonly peakElevationMeters: number;
}

export interface RegionDescriptor {
  readonly id: RegionId;
  readonly name: string;
  readonly eraYear: 1926;
  readonly biome: string;
  readonly implemented: boolean;
  readonly independent: true;
  readonly bounds: RegionBounds;
}

export const WORLD_REGIONS: ReadonlyArray<RegionDescriptor> = [
  {
    id: 'iron-ridge',
    name: 'Iron Ridge',
    eraYear: 1926,
    biome: 'Sub-alpine Granite Mountains & Evergreen Valleys',
    implemented: true,
    independent: true,
    bounds: {
      minX: -800,
      maxX: 800,
      minZ: -800,
      maxZ: 800,
      outerMargin: 450,
      baseElevationMeters: 4,
      peakElevationMeters: 248,
    },
  },
  // Reserved untouched slots for the four external Frontier regions
  {
    id: 'saint-creek',
    name: 'Saint Creek',
    eraYear: 1926,
    biome: 'Reserved External Region',
    implemented: false,
    independent: true,
    bounds: { minX: -3600, maxX: -2000, minZ: -800, maxZ: 800, outerMargin: 400, baseElevationMeters: 0, peakElevationMeters: 0 },
  },
  {
    id: 'blackwater-country',
    name: 'Blackwater Country',
    eraYear: 1926,
    biome: 'Reserved External Region',
    implemented: false,
    independent: true,
    bounds: { minX: 2000, maxX: 3600, minZ: -800, maxZ: 800, outerMargin: 400, baseElevationMeters: 0, peakElevationMeters: 0 },
  },
  {
    id: 'redstone-valley',
    name: 'Redstone Valley',
    eraYear: 1926,
    biome: 'Reserved External Region',
    implemented: false,
    independent: true,
    bounds: { minX: -800, maxX: 800, minZ: 2000, maxZ: 3600, outerMargin: 400, baseElevationMeters: 0, peakElevationMeters: 0 },
  },
  {
    id: 'dustfall-desert',
    name: 'Dustfall Desert',
    eraYear: 1926,
    biome: 'Reserved External Region',
    implemented: false,
    independent: true,
    bounds: { minX: -800, maxX: 800, minZ: -3600, maxZ: -2000, outerMargin: 400, baseElevationMeters: 0, peakElevationMeters: 0 },
  },
];

export function getRegionDescriptor(id: RegionId): RegionDescriptor | undefined {
  return WORLD_REGIONS.find((region) => region.id === id);
}
