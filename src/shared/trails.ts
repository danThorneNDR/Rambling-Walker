export type TrailFilterRecord = {
  name: string;
  nationalPark: string;
  difficulty: string | null;
  distanceMeters: number | null;
  verifiedGeometryAt?: string | null;
};

export type TrailFilters = {
  search?: string;
  nationalPark?: string;
  difficulty?: string;
  maximumDistanceKm?: number | null;
};

export function filterTrails<T extends TrailFilterRecord>(trails: readonly T[], filters: TrailFilters): T[] {
  const search = filters.search?.trim().toLowerCase() ?? '';
  return trails.filter((trail) => {
    const matchesSearch =
      !search || `${trail.name} ${trail.nationalPark}`.toLowerCase().includes(search);
    const matchesPark = !filters.nationalPark || trail.nationalPark === filters.nationalPark;
    const matchesDifficulty = !filters.difficulty || trail.difficulty === filters.difficulty;
    const maximumMeters = filters.maximumDistanceKm ? filters.maximumDistanceKm * 1000 : null;
    const matchesDistance =
      maximumMeters === null ||
      (Boolean(trail.verifiedGeometryAt) &&
        trail.distanceMeters !== null &&
        trail.distanceMeters <= maximumMeters);
    return matchesSearch && matchesPark && matchesDifficulty && matchesDistance;
  });
}
