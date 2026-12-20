import type { GeoJsonObject } from 'geojson';
import { localGuides, type Facility, type LocalGuide } from './localGuide';

type Guide = {
  url: string;
  start: string;
  areaCenter: [number, number];
  distanceMeters: number;
  duration?: string;
};

export type TrailFilterRecord = {
  name: string;
  nationalPark: string;
  difficulty: string | null;
  distanceMeters: number | null;
  verifiedGeometryAt?: string | null;
  guide?: Guide;
  localGuide?: LocalGuide;
  country?: string;
};

export type Trail = TrailFilterRecord & {
  id: string;
  description: string;
  difficulty: 'EASY' | 'MODERATE' | 'HARD' | null;
  startLatitude?: number;
  startLongitude?: number;
  routeGeometry?: GeoJsonObject;
  pointsOfInterest?: Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    latitude: number | null;
    longitude: number | null;
    websiteUrl: string | null;
    verifiedAt: string | null;
  }>;
};

const eryri = 'Eryri (Snowdonia)';
const pembrokeshire = 'Pembrokeshire Coast';
const welshWalks: Array<Pick<Trail, 'id' | 'name' | 'nationalPark' | 'description' | 'difficulty'> & { guide: Guide }> = [
  {
    id: 'pen-y-fan',
    name: 'Pen y Fan and Corn Du',
    nationalPark: 'Bannau Brycheiniog (Brecon Beacons)',
    description: 'A strenuous mountain circuit over two summits with a steep descent from Corn Du.',
    difficulty: 'MODERATE',
    guide: {
      start: 'Pont ar Daf car park (SN988199)', areaCenter: [51.87, -3.45],
      distanceMeters: 6400, duration: '3 hr 30 min',
      url: 'https://www.nationaltrust.org.uk/visit/wales/bannau-brycheiniog-brecon-beacons/pen-y-fan-and-corn-du-circular-walk',
    },
  },
  {
    id: 'cwm-penamnen-short',
    name: 'Cwm Penamnen short loop',
    nationalPark: eryri,
    description: 'Climb through woodland above Dolwyddelan and return along Sarn Helen, an old Roman road.',
    difficulty: 'EASY',
    guide: {
      start: 'Dolwyddelan station car park', areaCenter: [53.04, -3.88],
      distanceMeters: 3500, duration: '1 hr',
      url: 'https://eryri.gov.wales/walk/cwm-penamnen-short/',
    },
  },
  {
    id: 'constitution-hill',
    name: 'Constitution Hill circular',
    nationalPark: 'Ceredigion',
    description: 'Explore Craig Glais above Aberystwyth on a mix of grass, track and road, with steps on the hill.',
    difficulty: null,
    guide: {
      start: 'Aberystwyth town', areaCenter: [52.42, -4.08],
      distanceMeters: 6000,
      url: 'https://www.ceredigion.gov.uk/media/2naom0dr/constitution-hill-circular.pdf',
    },
  },
  {
    id: 'bosherston-lily-ponds',
    name: 'Bosherston Lily Ponds',
    nationalPark: pembrokeshire,
    description: 'Look for wildlife along the lake at Stackpole. Expect uneven steps and two narrow causeways.',
    difficulty: 'MODERATE',
    guide: {
      start: 'Bosherston Lily Ponds car park (SR966948)', areaCenter: [51.61, -4.92],
      distanceMeters: 1600, duration: '30 min',
      url: 'https://www.nationaltrust.org.uk/visit/wales/stackpole-estate/bosherston-lily-ponds-trail-at-stackpole',
    },
  },
  {
    id: 'cwm-idwal',
    name: 'Cwm Idwal',
    nationalPark: eryri,
    description: 'Follow a rocky path into a glacial valley for a circuit of Llyn Idwal beneath the cliffs.',
    difficulty: 'MODERATE',
    guide: {
      start: 'Canolfan Ogwen Centre (SH649603)', areaCenter: [53.12, -4.02],
      distanceMeters: 5000, duration: '2 hr',
      url: 'https://eryri.gov.wales/walk/cwm-idwal/',
    },
  },
  {
    id: 'stackpole-wildlife',
    name: 'Stackpole wildlife walk',
    nationalPark: pembrokeshire,
    description: 'Combine the clifftops and sands of Barafundle Bay with lakeside birdwatching. Allow for long flights of steps.',
    difficulty: 'MODERATE',
    guide: {
      start: 'Stackpole Quay car park (SR990958)', areaCenter: [51.61, -4.9],
      distanceMeters: 9600, duration: '4 hr',
      url: 'https://www.nationaltrust.org.uk/visit/wales/stackpole-estate/stackpole-wildlife-walk',
    },
  },
  {
    id: 'llanberis-path',
    name: 'Yr Wyddfa (Snowdon) via the Llanberis Path',
    nationalPark: eryri,
    description: 'A long climb to the summit and back by the same path. Mountain navigation skills and full hill gear are essential.',
    difficulty: 'HARD',
    guide: {
      start: 'Llanberis', areaCenter: [53.09, -4.1],
      distanceMeters: 14500, duration: '7 hr',
      url: 'https://eryri.gov.wales/walk/llanberis-path/',
    },
  },
];

export const trails: Trail[] = [
  ...welshWalks.map((walk) => ({ ...walk, country: 'Wales', distanceMeters: null, localGuide: localGuides[walk.id] })),
  {
    id: 'ullswater',
    name: 'Ullswater',
    nationalPark: 'Lake District',
    description: 'Route geometry and trailhead details are awaiting verified data.',
    distanceMeters: null,
    difficulty: null,
  },
];

export function trailDistance(trail: TrailFilterRecord) {
  return trail.guide?.distanceMeters ?? (trail.verifiedGeometryAt ? trail.distanceMeters : null);
}

export type TrailFilters = {
  search?: string;
  nationalPark?: string;
  difficulty?: string;
  maximumDistanceKm?: number | null;
  facilities?: readonly Facility[];
};

export function filterTrails<T extends TrailFilterRecord>(trails: readonly T[], filters: TrailFilters): T[] {
  const normalize = (value: string) => value.toLowerCase().replace(/[-\s]+/g, ' ').trim();
  const search = normalize(filters.search ?? '');
  return trails.filter((trail) => {
    const { sights = [], facilities = [] } = trail.localGuide ?? {};
    const matchesSearch = !search || [
      [trail.name, trail.nationalPark, trail.guide?.start, trail.country].join(' '),
      ...sights.map((sight) => sight.name),
      ...facilities.flatMap(({ type, location }) => [type, location]),
    ].some((value) => normalize(value).includes(search));
    const matchesFacilities = !filters.facilities || filters.facilities.every(
      (type) => facilities.some((facility) => facility.type === type),
    );
    const matchesPark = !filters.nationalPark || trail.nationalPark === filters.nationalPark;
    const matchesDifficulty = !filters.difficulty || trail.difficulty === filters.difficulty;
    const maximumMeters = filters.maximumDistanceKm ? filters.maximumDistanceKm * 1000 : null;
    const distance = trailDistance(trail);
    const matchesDistance = maximumMeters === null || (distance !== null && distance <= maximumMeters);
    return matchesSearch && matchesFacilities && matchesPark && matchesDifficulty && matchesDistance;
  });
}
