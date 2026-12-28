import { buildCatmullRom2D, PolylineSample } from './math';
import {
  BridgeDefinition,
  BuildingFootprint,
  CameraViewPreset,
  IronRidgeAreaId,
  LightingPresetConfig,
  LightingPresetId,
  RiverDefinition,
  RoadDefinition,
} from './types';

export const CORE_HALF_SIZE = 800; // 1600m x 1600m core playable world
export const OUTER_HALF_SIZE = 1240; // 2480m x 2480m continuous horizon skirt
export const CHUNKS_PER_SIDE = 4; // 4x4 chunks of 400m x 400m
export const CHUNK_SIZE = (CORE_HALF_SIZE * 2) / CHUNKS_PER_SIDE;

export const IRON_RIDGE_AREAS: ReadonlyArray<CameraViewPreset> = [
  {
    id: 'overview',
    label: 'Iron Ridge Overview',
    shortLabel: 'Overview',
    code: 'Region',
    elevationFt: '4,280 – 7,960 ft',
    description: 'Panoramic vista across the Iron Ridge massif, Silverwater River valley, pine forests, mining benches, and 1926 frontier settlements.',
    position: [360, 290, 590],
    target: [10, 48, -40],
  },
  {
    id: 'iron-ridge-town',
    label: 'Iron Ridge Town',
    shortLabel: 'Town',
    code: 'Area A',
    elevationFt: '4,620 ft',
    description: 'The primary 1926 mountain settlement tucked inside an evergreen amphitheater, with Grand Ridge Hotel, saloon, mercantile, sheriff office, blacksmith, freight depot, and town square.',
    position: [42, 82, 232],
    target: [-62, 46, 118],
    mapPoint: [-62, 118],
  },
  {
    id: 'iron-mining-district',
    label: 'Iron Mining District',
    shortLabel: 'Mining',
    code: 'Area B',
    elevationFt: '5,480 ft',
    description: 'Stepped northeastern mountain bench cuts with three timber-cribbed mine portals, A-frame headframe, ore tipple bins, narrow-gauge carts, and worker bunkhouses.',
    position: [452, 148, -142],
    target: [322, 98, -268],
    mapPoint: [328, -266],
  },
  {
    id: 'pinewood-forest',
    label: 'Pinewood Forest',
    shortLabel: 'Pinewood',
    code: 'Area C',
    elevationFt: '4,890 ft',
    description: 'Dense evergreen wilderness of spruce, fir, and lodgepole pine broken by natural glades, granite outcrops, forest trails, fallen timber, and secluded ranger cabins.',
    position: [-198, 128, -68],
    target: [-355, 68, -230],
    mapPoint: [-345, -210],
  },
  {
    id: 'frostfall-valley',
    label: 'Frostfall Valley',
    shortLabel: 'Frostfall',
    code: 'Area D',
    elevationFt: '4,340 ft',
    description: 'Broad glacial meadow valley where Silverwater River bends past homestead cabins, wooden crossings, and the misty cascade of Frostfall Brook.',
    position: [315, 92, 445],
    target: [152, 26, 302],
    mapPoint: [155, 315],
  },
  {
    id: 'blackpine-logging-camp',
    label: 'Blackpine Logging Camp',
    shortLabel: 'Blackpine',
    code: 'Area E',
    elevationFt: '4,490 ft',
    description: 'Remote timber camp and steam sawmill perched above the lower river bend, complete with stacked log decks, gantry hoist, lumber sheds, and cookhouse bunkhouses.',
    position: [-238, 102, 456],
    target: [-372, 42, 326],
    mapPoint: [-372, 332],
  },
  {
    id: 'high-pass-mountains',
    label: 'High Pass Mountains',
    shortLabel: 'High Pass',
    code: 'Area F',
    elevationFt: '7,840 ft',
    description: 'Soaring granite ridges, exposed cliff shelves, alpine snowfields, winding switchbacks, a stone-arch gorge bridge, and the summit overlook terrace.',
    position: [-155, 224, -290],
    target: [55, 168, -455],
    mapPoint: [52, -452],
  },
  {
    id: 'silverwater-river',
    label: 'Silverwater River',
    shortLabel: 'River',
    code: 'Area G',
    elevationFt: '4,310 ft',
    description: 'Glacial mountain river carving south from the high northern basin beneath timber trusses, rocky rapids, waterfalls, and willow-rimmed pools.',
    position: [148, 66, 215],
    target: [56, 21, 78],
    mapPoint: [66, 118],
  },
];

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPresetConfig> = {
  morning: {
    id: 'morning',
    label: 'Crisp Morning',
    skyTop: '#36587b',
    skyHorizon: '#b9cbd9',
    skyBottom: '#6a7c87',
    fogColor: '#b3c4d1',
    fogDensity: 0.00078,
    sunColor: '#fff0d4',
    sunIntensity: 2.8,
    sunPosition: [420, 320, 340],
    fillColor: '#9eb8d6',
    fillIntensity: 0.72,
    hemiSky: '#a8c6e4',
    hemiGround: '#4a473e',
    hemiIntensity: 1.05,
    exposure: 1.04,
    mistOpacity: 0.24,
    lanternEmissive: 0.45,
    windowEmissive: 0.3,
  },
  overcast: {
    id: 'overcast',
    label: 'High Fog',
    skyTop: '#4e5d69',
    skyHorizon: '#9eaab2',
    skyBottom: '#5e676c',
    fogColor: '#98a4ac',
    fogDensity: 0.00125,
    sunColor: '#d9e3ea',
    sunIntensity: 1.55,
    sunPosition: [180, 420, 260],
    fillColor: '#8d9fac',
    fillIntensity: 0.9,
    hemiSky: '#b7c4cd',
    hemiGround: '#3e423d',
    hemiIntensity: 1.2,
    exposure: 1.0,
    mistOpacity: 0.42,
    lanternEmissive: 0.9,
    windowEmissive: 0.65,
  },
  sunset: {
    id: 'sunset',
    label: 'Golden Hour',
    skyTop: '#2c3d59',
    skyHorizon: '#d99e73',
    skyBottom: '#5d4a3f',
    fogColor: '#be8f70',
    fogDensity: 0.00088,
    sunColor: '#ffb774',
    sunIntensity: 3.1,
    sunPosition: [-520, 145, 220],
    fillColor: '#768fb5',
    fillIntensity: 0.58,
    hemiSky: '#d4a68b',
    hemiGround: '#3b332c',
    hemiIntensity: 0.85,
    exposure: 1.08,
    mistOpacity: 0.28,
    lanternEmissive: 1.85,
    windowEmissive: 1.5,
  },
  dusk: {
    id: 'dusk',
    label: 'Blue Dusk',
    skyTop: '#162033',
    skyHorizon: '#42536b',
    skyBottom: '#1c242e',
    fogColor: '#344357',
    fogDensity: 0.00108,
    sunColor: '#91b0df',
    sunIntensity: 1.15,
    sunPosition: [-360, 220, -280],
    fillColor: '#5c7291',
    fillIntensity: 0.52,
    hemiSky: '#587194',
    hemiGround: '#1b1d20',
    hemiIntensity: 0.72,
    exposure: 1.02,
    mistOpacity: 0.34,
    lanternEmissive: 3.6,
    windowEmissive: 2.8,
  },
};

export const WATERFALLS = [
  {
    id: 'frostfall-cascade',
    name: 'Frostfall Cascade',
    topX: 348,
    topZ: 288,
    bottomX: 304,
    bottomZ: 292,
    width: 15,
    poolX: 292,
    poolZ: 292,
    poolRadius: 24,
  },
  {
    id: 'iron-creek-falls',
    name: 'Iron Creek Falls',
    topX: 196,
    topZ: -332,
    bottomX: 170,
    bottomZ: -304,
    width: 10,
    poolX: 162,
    poolZ: -294,
    poolRadius: 15,
  },
] as const;

export const RIVER_DEFINITIONS: ReadonlyArray<RiverDefinition> = [
  {
    id: 'silverwater-river',
    name: 'Silverwater River',
    isMain: true,
    widthAt: (t: number) => 16 + Math.sin(t * Math.PI) * 14 + t * 14,
    depthAt: (t: number) => 3.8 + t * 2.2,
    waterSurfaceOffset: 1.15,
    points: [
      [-150, -980],
      [-115, -720],
      [-70, -520],
      [-28, -360],
      [25, -210],
      [68, -65],
      [88, 65],
      [74, 175],
      [118, 285],
      [135, 385],
      [58, 465],
      [-85, 495],
      [-235, 470],
      [-355, 535],
      [-460, 680],
      [-585, 960],
    ],
  },
  {
    id: 'frostfall-brook',
    name: 'Frostfall Brook',
    isMain: false,
    widthAt: (t: number) => 6 + t * 5.5,
    depthAt: () => 2.1,
    waterSurfaceOffset: 0.72,
    points: [
      [530, 260],
      [440, 275],
      [352, 288],
      [300, 292],
      [230, 304],
      [155, 326],
      [116, 338],
    ],
  },
  {
    id: 'upper-iron-creek',
    name: 'Upper Iron Creek',
    isMain: false,
    widthAt: (t: number) => 5.5 + t * 4,
    depthAt: () => 2.0,
    waterSurfaceOffset: 0.7,
    points: [
      [255, -520],
      [226, -420],
      [196, -332],
      [168, -300],
      [118, -262],
      [65, -218],
      [25, -196],
    ],
  },
];

export interface CompiledRiver {
  readonly def: RiverDefinition;
  readonly samples: PolylineSample[];
}

export const COMPILED_RIVERS: ReadonlyArray<CompiledRiver> = RIVER_DEFINITIONS.map((def) => ({
  def,
  samples: buildCatmullRom2D(def.points, def.isMain ? 30 : 20),
}));

export const ROAD_DEFINITIONS: ReadonlyArray<RoadDefinition> = [
  {
    id: 'main-frontier-road',
    name: 'Iron Ridge Valley Road',
    roadClass: 'main',
    width: 7.0,
    points: [
      [-600, 740],
      [-430, 610],
      [-310, 480],
      [-175, 360],
      [-115, 250],
      [-92, 165],
      [-60, 120],
      [8, 122],
      [54, 128],
      [108, 134],
      [172, 165],
      [220, 232],
      [205, 315],
      [155, 378],
      [115, 442],
      [130, 560],
      [190, 740],
    ],
  },
  {
    id: 'town-main-street',
    name: 'Main Street',
    roadClass: 'street',
    width: 8.4,
    points: [
      [-150, 118],
      [-105, 119],
      [-60, 120],
      [-8, 121],
      [42, 126],
    ],
  },
  {
    id: 'town-north-lane',
    name: 'Spruce Street',
    roadClass: 'street',
    width: 5.2,
    points: [
      [-118, 66],
      [-86, 68],
      [-55, 74],
      [-20, 82],
      [-8, 121],
    ],
  },
  {
    id: 'town-south-lane',
    name: 'Cedar Lane',
    roadClass: 'street',
    width: 5.2,
    points: [
      [-136, 174],
      [-92, 165],
      [-42, 166],
      [4, 158],
      [8, 122],
    ],
  },
  {
    id: 'mining-access-road',
    name: 'Iron Gulch Mine Road',
    roadClass: 'mining',
    width: 5.4,
    points: [
      [108, 134],
      [165, 92],
      [210, 26],
      [218, -58],
      [246, -135],
      [292, -198],
      [330, -242],
      [365, -280],
    ],
  },
  {
    id: 'high-pass-road',
    name: 'High Pass Switchback Road',
    roadClass: 'mining',
    width: 4.8,
    points: [
      [292, -198],
      [230, -220],
      [165, -252],
      [126, -278],
      [90, -305],
      [18, -335],
      [-32, -372],
      [-8, -422],
      [52, -452],
      [118, -482],
      [85, -545],
      [18, -610],
    ],
  },
  {
    id: 'logging-camp-road',
    name: 'Blackpine Timber Road',
    roadClass: 'logging',
    width: 5.0,
    points: [
      [-115, 250],
      [-188, 252],
      [-262, 272],
      [-326, 304],
      [-372, 336],
      [-430, 376],
      [-475, 445],
    ],
  },
  {
    id: 'blackpine-river-spur',
    name: 'Sawmill Crossing Track',
    roadClass: 'logging',
    width: 4.4,
    points: [
      [-372, 336],
      [-340, 412],
      [-270, 448],
      [-220, 488],
      [-170, 520],
      [-115, 492],
      [-45, 460],
      [55, 448],
      [115, 442],
    ],
  },
  {
    id: 'pinewood-trail-north',
    name: 'Pinewood Forest Trail',
    roadClass: 'trail',
    width: 2.8,
    points: [
      [-118, 66],
      [-178, 30],
      [-242, -26],
      [-305, -96],
      [-345, -180],
      [-326, -258],
      [-262, -328],
      [-180, -365],
      [-92, -378],
      [-32, -372],
    ],
  },
  {
    id: 'pinewood-logging-track',
    name: 'West Ridge Skid Track',
    roadClass: 'logging',
    width: 3.8,
    points: [
      [-372, 336],
      [-422, 232],
      [-438, 118],
      [-420, 12],
      [-386, -98],
      [-345, -180],
    ],
  },
  {
    id: 'frostfall-homestead-trail',
    name: 'Frostfall Meadow Trail',
    roadClass: 'trail',
    width: 2.6,
    points: [
      [205, 315],
      [252, 326],
      [285, 302],
      [280, 266],
      [246, 240],
      [220, 232],
    ],
  },
  {
    id: 'mining-west-loop',
    name: 'Upper Tipple Spur',
    roadClass: 'mining',
    width: 4.2,
    points: [
      [246, -135],
      [318, -162],
      [386, -214],
      [398, -266],
      [365, -280],
    ],
  },
  // Additive street expansions for moderate Iron Ridge Town & Mining growth
  {
    id: 'town-west-pine-lane',
    name: 'Pine Lane',
    roadClass: 'street',
    width: 4.8,
    points: [
      [-150, 118],
      [-152, 86],
      [-148, 56],
      [-118, 66],
    ],
  },
  {
    id: 'town-west-south-connector',
    name: 'Aspen Terrace',
    roadClass: 'street',
    width: 4.8,
    points: [
      [-150, 118],
      [-156, 152],
      [-152, 184],
      [-136, 174],
    ],
  },
  {
    id: 'town-east-river-lane',
    name: 'Millrace Lane',
    roadClass: 'street',
    width: 4.6,
    points: [
      [42, 126],
      [38, 92],
      [28, 62],
      [-12, 60],
      [-20, 82],
    ],
  },
  {
    id: 'mining-bunk-spur',
    name: 'Bunkhouse Row',
    roadClass: 'mining',
    width: 3.8,
    points: [
      [246, -135],
      [268, -168],
      [308, -158],
      [348, -164],
      [368, -196],
    ],
  },
];

export interface CompiledRoad {
  readonly def: RoadDefinition;
  readonly samples: PolylineSample[];
}

export const COMPILED_ROADS: ReadonlyArray<CompiledRoad> = ROAD_DEFINITIONS.map((def) => ({
  def,
  samples: buildCatmullRom2D(def.points, def.roadClass === 'street' ? 14 : 26),
}));

export const BRIDGE_DEFINITIONS: ReadonlyArray<BridgeDefinition> = [
  {
    id: 'silverwater-town-bridge',
    name: 'Silverwater Truss Bridge',
    style: 'timber-truss',
    start: [50, 128],
    end: [112, 134],
    width: 7.4,
    clearance: 6.2,
  },
  {
    id: 'frostfall-valley-bridge',
    name: 'Frostfall Wagon Bridge',
    style: 'timber-wagon',
    start: [108, 392],
    end: [168, 372],
    width: 6.2,
    clearance: 5.0,
  },
  {
    id: 'frostfall-footbridge',
    name: 'Cascade Footbridge',
    style: 'timber-foot',
    start: [262, 312],
    end: [272, 278],
    width: 2.6,
    clearance: 3.4,
  },
  {
    id: 'blackpine-river-bridge',
    name: 'Blackpine Timber Bridge',
    style: 'timber-wagon',
    start: [-262, 448],
    end: [-202, 502],
    width: 5.4,
    clearance: 5.4,
  },
  {
    id: 'high-pass-stone-bridge',
    name: 'Iron Creek Stone Arch Bridge',
    style: 'stone-arch',
    start: [108, -296],
    end: [158, -258],
    width: 5.4,
    clearance: 8.5,
  },
];

// All building footprints — terrain gently flattens beneath each pad so every
// building sits cleanly grounded with stone/timber foundations and zero floating.
export const BUILDING_FOOTPRINTS: ReadonlyArray<BuildingFootprint> = [
  // AREA A: Iron Ridge Town (terrace around [-60, 120], elevation ~44m)
  { id: 'hotel', area: 'iron-ridge-town', x: -78, z: 98, width: 18, depth: 12, rotation: 0.02, padMargin: 8, targetElevation: 44.2 },
  { id: 'saloon', area: 'iron-ridge-town', x: -42, z: 100, width: 14, depth: 12, rotation: -0.01, padMargin: 7, targetElevation: 44.2 },
  { id: 'general-store', area: 'iron-ridge-town', x: -102, z: 100, width: 13, depth: 11, rotation: 0.03, padMargin: 7, targetElevation: 44.2 },
  { id: 'sheriff', area: 'iron-ridge-town', x: -24, z: 104, width: 10, depth: 9, rotation: -0.02, padMargin: 6, targetElevation: 44.2 },
  { id: 'assay-office', area: 'iron-ridge-town', x: -120, z: 102, width: 9, depth: 10, rotation: 0.02, padMargin: 6, targetElevation: 44.2 },

  // South side of Main Street (town square opening between x=-76 and x=-44)
  { id: 'blacksmith', area: 'iron-ridge-town', x: -28, z: 144, width: 14, depth: 11, rotation: Math.PI + 0.03, padMargin: 7, targetElevation: 44.0 },
  { id: 'freight-depot', area: 'iron-ridge-town', x: 10, z: 146, width: 18, depth: 11, rotation: Math.PI - 0.06, padMargin: 8, targetElevation: 43.4 },
  { id: 'livery-barn', area: 'iron-ridge-town', x: -106, z: 146, width: 16, depth: 13, rotation: Math.PI + 0.02, padMargin: 8, targetElevation: 44.0 },
  { id: 'post-telegraph', area: 'iron-ridge-town', x: -84, z: 144, width: 9.5, depth: 9.5, rotation: Math.PI, padMargin: 6, targetElevation: 44.0 },

  // Residential cabins along Spruce St (North) & Cedar Ln (South)
  { id: 'town-home-1', area: 'iron-ridge-town', x: -112, z: 52, width: 10, depth: 8, rotation: 0.04, padMargin: 6 },
  { id: 'town-home-2', area: 'iron-ridge-town', x: -82, z: 52, width: 9.5, depth: 8, rotation: -0.05, padMargin: 6 },
  { id: 'town-home-3', area: 'iron-ridge-town', x: -50, z: 58, width: 10.5, depth: 8.5, rotation: 0.14, padMargin: 6 },
  { id: 'town-home-4', area: 'iron-ridge-town', x: -126, z: 188, width: 9.5, depth: 8, rotation: Math.PI + 0.1, padMargin: 6 },
  { id: 'town-home-5', area: 'iron-ridge-town', x: -66, z: 184, width: 10, depth: 8.5, rotation: Math.PI - 0.08, padMargin: 6 },
  { id: 'town-home-6', area: 'iron-ridge-town', x: -34, z: 182, width: 9.5, depth: 8, rotation: Math.PI + 0.05, padMargin: 6 },

  // Town square landmark
  { id: 'town-gazebo', area: 'iron-ridge-town', x: -58, z: 145, width: 8, depth: 8, rotation: 0, padMargin: 6, targetElevation: 44.0 },
  { id: 'town-water-tower', area: 'iron-ridge-town', x: 18, z: 104, width: 7, depth: 7, rotation: 0, padMargin: 5, targetElevation: 43.2 },

  // AREA B: Iron Mining District (northeastern bench around [328, -262])
  { id: 'mine-headframe', area: 'iron-mining-district', x: 338, z: -272, width: 14, depth: 12, rotation: -0.58, padMargin: 10, targetElevation: 98 },
  { id: 'mine-hoist-house', area: 'iron-mining-district', x: 318, z: -252, width: 14, depth: 9.5, rotation: -0.58, padMargin: 8, targetElevation: 97 },
  { id: 'mine-ore-tipple', area: 'iron-mining-district', x: 366, z: -242, width: 16, depth: 12, rotation: -0.45, padMargin: 10, targetElevation: 95 },
  { id: 'mine-machine-shop', area: 'iron-mining-district', x: 298, z: -232, width: 13, depth: 9, rotation: -0.48, padMargin: 8, targetElevation: 94 },
  { id: 'mine-storage-1', area: 'iron-mining-district', x: 388, z: -220, width: 12, depth: 8, rotation: -0.65, padMargin: 7, targetElevation: 92 },
  { id: 'mine-bunk-1', area: 'iron-mining-district', x: 274, z: -182, width: 11, depth: 7, rotation: 0.42, padMargin: 6 },
  { id: 'mine-bunk-2', area: 'iron-mining-district', x: 294, z: -172, width: 11, depth: 7, rotation: 0.36, padMargin: 6 },
  { id: 'mine-bunk-3', area: 'iron-mining-district', x: 328, z: -196, width: 10, depth: 7, rotation: -0.52, padMargin: 6 },
  { id: 'mine-foreman', area: 'iron-mining-district', x: 356, z: -192, width: 10, depth: 8, rotation: -0.35, padMargin: 6 },

  // AREA C: Pinewood Forest secluded cabins
  { id: 'forest-cabin-1', area: 'pinewood-forest', x: -292, z: -118, width: 9.5, depth: 7.5, rotation: 0.65, padMargin: 8 },
  { id: 'forest-cabin-2', area: 'pinewood-forest', x: -368, z: -242, width: 9, depth: 7.5, rotation: -0.42, padMargin: 8 },
  { id: 'forest-ranger', area: 'pinewood-forest', x: -232, z: -316, width: 10, depth: 8, rotation: 0.25, padMargin: 8 },

  // AREA D: Frostfall Valley homestead cabins & barn
  { id: 'valley-cabin-1', area: 'frostfall-valley', x: 186, z: 256, width: 10, depth: 8, rotation: 0.4, padMargin: 8 },
  { id: 'valley-barn-1', area: 'frostfall-valley', x: 204, z: 276, width: 14, depth: 10, rotation: 0.4, padMargin: 8 },
  { id: 'valley-cabin-2', area: 'frostfall-valley', x: 238, z: 360, width: 10.5, depth: 8, rotation: -0.35, padMargin: 8 },
  { id: 'valley-cabin-3', area: 'frostfall-valley', x: 42, z: 342, width: 9.5, depth: 7.5, rotation: 0.22, padMargin: 8 },

  // AREA E: Blackpine Logging Camp (southwestern basin around [-372, 332])
  { id: 'sawmill-hall', area: 'blackpine-logging-camp', x: -358, z: 382, width: 22, depth: 12, rotation: -0.48, padMargin: 10, targetElevation: 38.0 },
  { id: 'sawmill-boiler', area: 'blackpine-logging-camp', x: -332, z: 398, width: 10, depth: 8, rotation: -0.48, padMargin: 7, targetElevation: 38.0 },
  { id: 'camp-warehouse', area: 'blackpine-logging-camp', x: -396, z: 320, width: 15, depth: 9.5, rotation: 0.28, padMargin: 8, targetElevation: 39.2 },
  { id: 'camp-cookhouse', area: 'blackpine-logging-camp', x: -352, z: 296, width: 14, depth: 9, rotation: 0.22, padMargin: 7, targetElevation: 39.4 },
  { id: 'camp-bunk-1', area: 'blackpine-logging-camp', x: -422, z: 346, width: 12, depth: 7, rotation: -0.18, padMargin: 7 },
  { id: 'camp-bunk-2', area: 'blackpine-logging-camp', x: -434, z: 366, width: 12, depth: 7, rotation: -0.18, padMargin: 7 },
  { id: 'camp-bunk-3', area: 'blackpine-logging-camp', x: -414, z: 398, width: 11, depth: 7, rotation: 0.55, padMargin: 7 },

  // AREA F: High Pass Mountains overlook deck
  { id: 'high-pass-overlook', area: 'high-pass-mountains', x: 52, z: -452, width: 11, depth: 9, rotation: 0.12, padMargin: 7 },

  // --- ADDITIVE MODERATE EXPANSION (preserving every existing building above) ---
  // Iron Ridge Town expanded commercial & civic landmarks
  { id: 'town-bank', area: 'iron-ridge-town', x: -138, z: 98, width: 14, depth: 12, rotation: 0.01, padMargin: 7, targetElevation: 44.2 },
  { id: 'town-chapel', area: 'iron-ridge-town', x: -58, z: 204, width: 11, depth: 16, rotation: Math.PI, padMargin: 8, targetElevation: 44.4 },
  { id: 'town-apothecary', area: 'iron-ridge-town', x: -1, z: 102, width: 11, depth: 10, rotation: -0.02, padMargin: 6, targetElevation: 44.0 },
  { id: 'town-barber', area: 'iron-ridge-town', x: -62, z: 99, width: 8.5, depth: 9.5, rotation: 0.01, padMargin: 6, targetElevation: 44.2 },
  { id: 'town-feed-warehouse', area: 'iron-ridge-town', x: 34, z: 148, width: 14, depth: 10, rotation: Math.PI - 0.1, padMargin: 7, targetElevation: 43.0 },
  { id: 'town-wheelwright', area: 'iron-ridge-town', x: -136, z: 144, width: 12, depth: 10, rotation: Math.PI + 0.05, padMargin: 7, targetElevation: 44.1 },

  // New wooden residential cottages along Pine Lane, Aspen Terrace & Millrace Lane
  { id: 'town-home-7', area: 'iron-ridge-town', x: -168, z: 78, width: 10, depth: 8, rotation: Math.PI * 0.5, padMargin: 6 },
  { id: 'town-home-8', area: 'iron-ridge-town', x: -168, z: 110, width: 9.5, depth: 8, rotation: Math.PI * 0.52, padMargin: 6 },
  { id: 'town-home-9', area: 'iron-ridge-town', x: -170, z: 158, width: 10.5, depth: 8.5, rotation: Math.PI * 0.48, padMargin: 6 },
  { id: 'town-home-10', area: 'iron-ridge-town', x: -148, z: 204, width: 10, depth: 8, rotation: Math.PI + 0.18, padMargin: 6 },
  { id: 'town-home-11', area: 'iron-ridge-town', x: 18, z: 48, width: 10, depth: 8.5, rotation: -0.14, padMargin: 6 },
  { id: 'town-home-12', area: 'iron-ridge-town', x: -12, z: 44, width: 10.5, depth: 8, rotation: 0.08, padMargin: 6 },

  // Mining District settlement expansion
  { id: 'mine-assay-shed', area: 'iron-mining-district', x: 376, z: -188, width: 11, depth: 8, rotation: -0.45, padMargin: 7 },
  { id: 'mine-bunk-4', area: 'iron-mining-district', x: 312, z: -148, width: 11, depth: 7, rotation: 0.25, padMargin: 6 },
  { id: 'mine-bunk-5', area: 'iron-mining-district', x: 342, z: -152, width: 11, depth: 7, rotation: -0.12, padMargin: 6 },

  // Blackpine Logging Camp expansion
  { id: 'camp-repair-shed', area: 'blackpine-logging-camp', x: -378, z: 294, width: 12, depth: 8, rotation: 0.32, padMargin: 7, targetElevation: 39.4 },
  { id: 'camp-bunk-4', area: 'blackpine-logging-camp', x: -454, z: 382, width: 12, depth: 7, rotation: -0.25, padMargin: 7 },

  // Additional secluded forest-edge cabins
  { id: 'forest-cabin-3', area: 'pinewood-forest', x: -206, z: 22, width: 9.5, depth: 7.5, rotation: 0.72, padMargin: 7 },
  { id: 'forest-cabin-4', area: 'pinewood-forest', x: -346, z: -38, width: 9.5, depth: 7.5, rotation: -0.3, padMargin: 7 },
];

export const TOWN_CENTER = { x: -60, z: 122 };
export const MINING_PORTALS = [
  { x: 356, z: -292, yaw: -0.58, label: 'IRON RIDGE NO. 4' },
  { x: 396, z: -278, yaw: -0.78, label: 'NORTH SHAFT ADIT' },
  { x: 306, z: -276, yaw: -0.32, label: 'SILVER VEIN DRIFT' },
] as const;

export const AREA_LABELS_FOR_MAP: ReadonlyArray<{
  id: Exclude<IronRidgeAreaId, 'overview'>;
  name: string;
  x: number;
  z: number;
}> = [
  { id: 'iron-ridge-town', name: 'Iron Ridge Town', x: -62, z: 118 },
  { id: 'iron-mining-district', name: 'Iron Mining District', x: 332, z: -262 },
  { id: 'pinewood-forest', name: 'Pinewood Forest', x: -348, z: -195 },
  { id: 'frostfall-valley', name: 'Frostfall Valley', x: 162, z: 318 },
  { id: 'blackpine-logging-camp', name: 'Blackpine Camp', x: -372, z: 342 },
  { id: 'high-pass-mountains', name: 'High Pass Mts.', x: 52, z: -452 },
  { id: 'silverwater-river', name: 'Silverwater River', x: 76, z: 18 },
];
