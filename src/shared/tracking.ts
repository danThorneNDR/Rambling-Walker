export type TrackPoint = {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  recordedAt: string;
};

const earthRadiusMeters = 6_371_000;

export function distanceBetweenMeters(
  first: Pick<TrackPoint, 'latitude' | 'longitude'>,
  second: Pick<TrackPoint, 'latitude' | 'longitude'>,
): number {
  const toRadians = (degrees: number) => degrees * (Math.PI / 180);
  const latitudeDifference = toRadians(second.latitude - first.latitude);
  const longitudeDifference = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine = Math.min(1, Math.max(0,
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDifference / 2) ** 2));

  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function isWalking(previous: TrackPoint | undefined, current: TrackPoint, speed: number | null): boolean {
  // Some devices omit speed; ignore sub-metre jitter between fixes in that case.
  if (speed !== null && speed >= 0) return speed > 0.3;
  return previous !== undefined && distanceBetweenMeters(previous, current) >= 1;
}

export function hikerMotion(previous: TrackPoint | undefined, current: TrackPoint,
  { speed, heading, accuracy }: Pick<GeolocationCoordinates, 'speed' | 'heading' | 'accuracy'>) {
  const walking = accuracy <= 100 && isWalking(previous, current, speed);
  return {
    walking,
    heading: walking && heading !== null && heading >= 0 && heading < 360 ? heading : null,
  };
}

export function calculateDistanceMeters(points: readonly TrackPoint[]): number {
  let distance = 0;
  for (let index = 1; index < points.length; index += 1) {
    distance += distanceBetweenMeters(points[index - 1], points[index]);
  }
  return distance;
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

export function formatDuration(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainder = safeSeconds % 60;
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
}

export function elapsedSecondsAt(baseSeconds: number, startedAt: number, now: number): number {
  return Math.max(0, baseSeconds + Math.floor((now - startedAt) / 1000));
}
