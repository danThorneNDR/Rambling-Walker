import { describe, expect, it } from 'vitest';
import { calculateDistanceMeters, formatDistance, formatDuration } from './tracking.js';
describe('walking statistics', () => {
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
});
