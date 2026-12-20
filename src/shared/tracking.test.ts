import { describe, expect, it } from 'vitest';
import {
  calculateDistanceMeters,
  elapsedSecondsAt,
  formatDistance,
  formatDuration,
  hikerMotion,
  isWalking,
} from './tracking.js';
import { filterTrails, trails as catalogue } from './trails.js';

describe('walking statistics', () => {
  it('only turns the hiker for a valid course on a moving, usable GPS fix', () => {
    const point = { latitude: 51, longitude: -3, recordedAt: '2025-01-01T10:00:00Z' };
    const coords = { speed: 1, heading: 0, accuracy: 8 };
    expect(hikerMotion(undefined, point, coords)).toEqual({ walking: true, heading: 0 });
    for (const heading of [null, NaN, -1, 360]) {
      expect(hikerMotion(undefined, point, { ...coords, heading })).toEqual({ walking: true, heading: null });
    }
    for (const fix of [{ ...coords, speed: 0 }, { ...coords, accuracy: 101 }]) {
      expect(hikerMotion(undefined, point, fix)).toEqual({ walking: false, heading: null });
    }
  });

  it('uses reported movement and falls back to GPS displacement when speed is unavailable', () => {
    const start = { latitude: 51, longitude: -3, recordedAt: '2025-01-01T10:00:00Z' };
    const next = { ...start, latitude: 51.00002, recordedAt: '2025-01-01T10:00:02Z' };
    expect(isWalking(undefined, start, null)).toBe(false);
    expect(isWalking(undefined, start, 1.2)).toBe(true);
    expect(isWalking(start, next, 0)).toBe(false);
    expect(isWalking(start, next, null)).toBe(true);
    expect(isWalking(start, { ...next, latitude: 51.000001 }, null)).toBe(false);
  });

  it('calculates distance from consecutive GPS points', () => {
    const points = [
      { latitude: 51.5, longitude: -0.12, recordedAt: '2025-01-01T10:00:00.000Z' },
      { latitude: 51.5009, longitude: -0.12, recordedAt: '2025-01-01T10:01:00.000Z' },
    ];

    expect(calculateDistanceMeters(points)).toBeGreaterThan(99);
    expect(calculateDistanceMeters(points)).toBeLessThan(102);
  });

  it('returns zero for a track with fewer than two points', () => {
    expect(calculateDistanceMeters([])).toBe(0);
    expect(calculateDistanceMeters([{ latitude: 51, longitude: -3, recordedAt: '' }])).toBe(0);
  });

  it('formats distance and elapsed time for display', () => {
    expect(formatDistance(420)).toBe('420 m');
    expect(formatDistance(1250)).toBe('1.25 km');
    expect(formatDuration(3661)).toBe('01:01:01');
  });

  it('keeps elapsed time stable while paused and continues from its base after resume', () => {
    const elapsedWhenPaused = elapsedSecondsAt(45, 10_000, 70_000);
    expect(elapsedWhenPaused).toBe(105);
    expect(elapsedSecondsAt(elapsedWhenPaused, 200_000, 230_000)).toBe(135);
  });
});

describe('trail search', () => {
  const trails = [
    { name: 'Ridge walk', nationalPark: 'North Park', difficulty: 'MODERATE', distanceMeters: 8000, verifiedGeometryAt: '2025-01-01' },
    { name: 'Woodland loop', nationalPark: 'North Park', difficulty: 'EASY', distanceMeters: 4000, verifiedGeometryAt: '2025-01-01' },
    { name: 'Lakeside path', nationalPark: 'Lake Park', difficulty: null, distanceMeters: null, verifiedGeometryAt: null },
    { name: 'Unverified shortcut', nationalPark: 'Lake Park', difficulty: 'EASY', distanceMeters: 3000, verifiedGeometryAt: null },
  ];

  it('searches names and parks and applies selected filters', () => {
    expect(filterTrails(trails, { search: 'lake' })).toEqual([trails[2], trails[3]]);
    expect(filterTrails(trails, { nationalPark: 'North Park', difficulty: 'EASY' })).toEqual([trails[1]]);
    expect(filterTrails(trails, { maximumDistanceKm: 5 })).toEqual([trails[1]]);
  });

  it('filters published Welsh distances without treating them as verified map tracks', () => {
    const walks = filterTrails(catalogue, { search: 'Wales', difficulty: 'MODERATE', maximumDistanceKm: 5 });
    expect(walks.map((walk) => walk.id)).toContain('cwm-idwal');
    expect(walks.map((walk) => walk.id)).not.toContain('stackpole-wildlife');
    expect(walks.every((walk) => walk.guide && !walk.verifiedGeometryAt)).toBe(true);
  });

  it('combines local sight search with every required facility and distance', () => {
    const localGuide = {
      sights: [{ name: 'Old Mill', description: 'Riverside ruins' }],
      facilities: [
        { type: 'Parking' as const, location: 'West gate' },
        { type: 'Toilets' as const, location: 'Visitor centre' },
      ],
    };
    const short = { ...trails[1], localGuide };
    const walks = [
      short, { ...trails[0], localGuide }, trails[1],
      { ...short, localGuide: { ...localGuide, facilities: localGuide.facilities.slice(0, 1) } },
    ];
    expect(filterTrails(walks, {
      search: 'old-mill', facilities: ['Parking', 'Toilets'], maximumDistanceKm: 5,
    })).toEqual([short]);
    expect(filterTrails(walks, { search: 'visitor centre', difficulty: 'EASY' })).toEqual([short]);
    expect(filterTrails(walks, { facilities: [] })).toEqual(walks);
  });

  it('finds walks by starting town and the original hyphenated summit name', () => {
    expect(filterTrails(catalogue, { search: 'Aberystwyth' })[0]?.id).toBe('constitution-hill');
    expect(filterTrails(catalogue, { search: 'Pen-y-Fan' })[0]?.id).toBe('pen-y-fan');
  });
});
