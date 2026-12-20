import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import type { GeoJsonObject } from 'geojson';
import {
  calculateDistanceMeters,
  elapsedSecondsAt,
  formatDistance,
  formatDuration,
  type TrackPoint,
} from '../shared/tracking';
import { filterTrails } from '../shared/trails';
import { mergeVisibleWalks, visibleWalksForOwner } from '../shared/walks';

type Screen = 'discover' | 'map' | 'track' | 'history' | 'account';
type TrackingPhase = 'idle' | 'tracking' | 'paused' | 'finished';
type Trail = {
  id: string;
  name: string;
  nationalPark: string;
  description: string;
  startLatitude: number | null;
  startLongitude: number | null;
  routeGeometry: GeoJsonObject | null;
  distanceMeters: number | null;
  estimatedMinutes: number | null;
  difficulty: 'EASY' | 'MODERATE' | 'HARD' | null;
  verifiedGeometryAt: string | null;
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
  reviews?: Array<{
    id: string;
    rating: number;
    comment: string;
    createdAt: string;
    user: { username: string };
  }>;
};
type User = { id: string; username: string; firstName: string; surname: string; email: string };
type SavedWalk = {
  id: string;
  name: string;
  completedAt: string;
  trailId: string | null;
  trailName: string | null;
  distanceMeters: number;
  durationSeconds: number;
  averageSpeedMps: number;
  points: TrackPoint[];
  pending?: boolean;
  ownerId?: string;
  remoteId?: string;
};

const trailExamples: Trail[] = [
  {
    id: 'pen-y-fan',
    name: 'Pen-y-Fan',
    nationalPark: 'Bannau Brycheiniog (Brecon Beacons)',
    description: 'Route geometry and trailhead details are awaiting verified data.',
    startLatitude: null,
    startLongitude: null,
    routeGeometry: null,
    distanceMeters: null,
    estimatedMinutes: null,
    difficulty: null,
    verifiedGeometryAt: null,
  },
  {
    id: 'constitution-hill',
    name: 'Constitution Hill',
    nationalPark: 'Ceredigion',
    description: 'Route geometry and trailhead details are awaiting verified data.',
    startLatitude: null,
    startLongitude: null,
    routeGeometry: null,
    distanceMeters: null,
    estimatedMinutes: null,
    difficulty: null,
    verifiedGeometryAt: null,
  },
  {
    id: 'ullswater',
    name: 'Ullswater',
    nationalPark: 'Lake District',
    description: 'Route geometry and trailhead details are awaiting verified data.',
    startLatitude: null,
    startLongitude: null,
    routeGeometry: null,
    distanceMeters: null,
    estimatedMinutes: null,
    difficulty: null,
    verifiedGeometryAt: null,
  },
];

const historyKey = 'rambling-walker.walks.v1';
const draftKey = 'rambling-walker.active-walk.v1';
const themeKey = 'rambling-walker.dark-mode';
const trailCacheKey = 'rambling-walker.trails.v1';

function readCachedTrails(): Trail[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(trailCacheKey) ?? 'null');
    return Array.isArray(value) ? value : trailExamples;
  } catch {
    return trailExamples;
  }
}

function readCachedTrail(id: string): Trail | null {
  try {
    const cache: unknown = JSON.parse(localStorage.getItem(`${trailCacheKey}.${id}`) ?? 'null');
    return cache && typeof cache === 'object' && 'id' in cache && cache.id === id
      ? cache as Trail
      : null;
  } catch {
    return null;
  }
}

function draftStorageKey(ownerId: string | null) {
  return `${draftKey}.${ownerId ?? 'guest'}`;
}

function readWalkDraft(ownerId: string | null): { points: TrackPoint[]; elapsedSeconds: number; trailId: string | null } | null {
  try {
    const value = JSON.parse(localStorage.getItem(draftStorageKey(ownerId)) ?? 'null');
    if (
      !value ||
      !Array.isArray(value.points) ||
      !Number.isFinite(value.elapsedSeconds) ||
      value.elapsedSeconds < 0
    ) return null;
    const validPoints = value.points.filter((point: TrackPoint) =>
      Number.isFinite(point.latitude) &&
      point.latitude >= -90 &&
      point.latitude <= 90 &&
      Number.isFinite(point.longitude) &&
      point.longitude >= -180 &&
      point.longitude <= 180 &&
      Number.isFinite(Date.parse(point.recordedAt)),
    );
    if (validPoints.length < 1) return null;
    return {
      points: validPoints,
      elapsedSeconds: value.elapsedSeconds,
      trailId: typeof value.trailId === 'string' ? value.trailId : null,
    };
  } catch {
    return null;
  }
}

function storeWalkDraft(
  points: TrackPoint[],
  elapsedSeconds: number,
  trailId: string | null,
  ownerId: string | null,
) {
  try {
    localStorage.setItem(draftStorageKey(ownerId), JSON.stringify({ points, elapsedSeconds, trailId }));
  } catch {
    // The active walk can continue in memory when browser storage is unavailable or full.
  }
}

function clearWalkDraft(ownerId: string | null) {
  try {
    localStorage.removeItem(draftStorageKey(ownerId));
  } catch {
    // Nothing to clear when browser storage is unavailable.
  }
}

function readDarkMode() {
  try {
    return localStorage.getItem(themeKey) === 'true';
  } catch {
    return false;
  }
}

async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Something went wrong.');
  return result as T;
}

function readLocalWalks(): SavedWalk[] {
  try {
    const walks: unknown = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
    return Array.isArray(walks) ? walks : [];
  } catch {
    return [];
  }
}

function writeLocalWalks(walks: SavedWalk[]) {
  try {
    localStorage.setItem(historyKey, JSON.stringify(walks));
  } catch {
    // The app remains usable when browser storage is unavailable or full.
  }
}

function writeVisibleWalks(walks: SavedWalk[], ownerId: string | null) {
  writeLocalWalks(mergeVisibleWalks(walks, readLocalWalks(), ownerId));
}

function Recenter({ position, follow }: { position: [number, number] | null; follow: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (position && follow) map.setView(position, Math.max(map.getZoom(), 15), { animate: true });
  }, [follow, map, position]);
  return null;
}

function TrailCenter({
  trail,
  currentPosition,
}: {
  trail: Trail | null;
  currentPosition: [number, number] | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (
      !currentPosition &&
      trail?.verifiedGeometryAt &&
      trail.startLatitude !== null &&
      trail.startLongitude !== null
    ) {
      map.setView([trail.startLatitude, trail.startLongitude], 13, { animate: true });
    }
  }, [currentPosition, map, trail?.id, trail?.verifiedGeometryAt, trail?.startLatitude, trail?.startLongitude]);
  return null;
}

function ResetMap({ trail }: { trail: Trail | null }) {
  const map = useMap();
  const reset = () => {
    if (trail?.verifiedGeometryAt && trail.startLatitude !== null && trail.startLongitude !== null) {
      map.setView([trail.startLatitude, trail.startLongitude], 13, { animate: true });
    } else {
      map.setView([52.3, -3.7], 7, { animate: true });
    }
  };
  return <button className="reset-map" onClick={reset}>Reset map</button>;
}

function RouteMap({
  trail,
  currentPosition,
  track,
  follow,
}: {
  trail: Trail | null;
  currentPosition: [number, number] | null;
  track: TrackPoint[];
  follow: boolean;
}) {
  const center: [number, number] =
    trail?.verifiedGeometryAt && trail.startLatitude !== null && trail.startLongitude !== null
      ? [trail.startLatitude, trail.startLongitude]
      : [52.3, -3.7];

  return (
    <MapContainer center={center} zoom={trail?.verifiedGeometryAt ? 13 : 7} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {trail?.routeGeometry && trail.verifiedGeometryAt && <GeoJSON data={trail.routeGeometry} />}
      {trail?.verifiedGeometryAt && trail.startLatitude != null && trail.startLongitude != null && (
        <CircleMarker center={[trail.startLatitude, trail.startLongitude]} radius={8} pathOptions={{ color: '#b66d36' }} />
      )}
      {trail?.pointsOfInterest?.filter(
        (place) => place.verifiedAt && place.latitude !== null && place.longitude !== null,
      ).map((place) => {
        const websiteUrl = safeWebsiteUrl(place.websiteUrl);
        return (
          <CircleMarker key={place.id} center={[place.latitude!, place.longitude!]} radius={6} pathOptions={{ color: '#b66d36', fillColor: '#f1d8ae', fillOpacity: 1 }}>
            <Popup>
              <strong>{place.name}</strong><br />
              {place.category.replaceAll('_', ' ').toLowerCase()}
              {place.description && <><br />{place.description}</>}
              {websiteUrl && <><br /><a href={websiteUrl} target="_blank" rel="noreferrer">Website</a></>}
            </Popup>
          </CircleMarker>
        );
      })}
      {track.length > 1 && (
        <GeoJSON
          data={{
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: track.map((point) => [point.longitude, point.latitude]),
            },
          } as GeoJsonObject}
          style={{ color: '#1d7453', weight: 5, opacity: 0.9 }}
        />
      )}
      {currentPosition && (
        <CircleMarker center={currentPosition} radius={8} pathOptions={{ color: '#2877db', fillColor: '#2877db', fillOpacity: 0.9 }} />
      )}
      <Recenter position={currentPosition} follow={follow} />
      <TrailCenter trail={trail} currentPosition={currentPosition} />
      <ResetMap trail={trail} />
    </MapContainer>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>('discover');
  const [trails, setTrails] = useState<Trail[]>(readCachedTrails);
  const [selectedTrail, setSelectedTrail] = useState<Trail | null>(null);
  const [search, setSearch] = useState('');
  const [parkFilter, setParkFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [distanceFilter, setDistanceFilter] = useState('');
  const [walks, setWalks] = useState<SavedWalk[]>(() =>
    readLocalWalks().filter((walk) => !walk.ownerId),
  );
  const [user, setUser] = useState<User | null>(null);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewError, setReviewError] = useState('');
  const [phase, setPhase] = useState<TrackingPhase>('idle');
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentPosition, setCurrentPosition] = useState<[number, number] | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [followUser, setFollowUser] = useState(true);
  const [darkMode, setDarkMode] = useState(readDarkMode);
  const [walkName, setWalkName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [savingWalk, setSavingWalk] = useState(false);
  const startedAtRef = useRef(0);
  const elapsedBaseRef = useRef(0);
  const pointsRef = useRef<TrackPoint[]>([]);
  const ownerIdRef = useRef<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const savingWalkRef = useRef(false);

  const restoreWalkDraft = useCallback((ownerId: string | null) => {
    ownerIdRef.current = ownerId;
    const draft = readWalkDraft(ownerId);
    if (!draft) return;
    pointsRef.current = draft.points;
    setPoints(draft.points);
    setElapsedSeconds(draft.elapsedSeconds);
    elapsedBaseRef.current = draft.elapsedSeconds;
    const lastPoint = draft.points.at(-1);
    setCurrentPosition(lastPoint ? [lastPoint.latitude, lastPoint.longitude] : null);
    setSelectedTrail(trailExamples.find((trail) => trail.id === draft.trailId) ?? null);
    setPhase('paused');
    setStatusMessage('An interrupted walk was saved on this device. Resume it or finish and save it.');
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
    try {
      localStorage.setItem(themeKey, String(darkMode));
    } catch {
      // Theme selection remains active in memory for this page.
    }
  }, [darkMode]);

  useEffect(() => {
    void api<Trail[]>('/api/trails')
      .then((result) => {
        if (result.length) {
          setTrails(result);
          try {
            localStorage.setItem(trailCacheKey, JSON.stringify(result));
          } catch {
            // Route discovery remains available for this session without local storage.
          }
        }
      })
      .catch(() => undefined);
    void api<{ user: User | null }>('/api/auth/me')
      .then(({ user: currentUser }) => {
        setUser(currentUser);
        restoreWalkDraft(currentUser?.id ?? null);
        setAuthLoaded(true);
      })
      .catch(() => {
        restoreWalkDraft(null);
        setAuthLoaded(true);
      });
  }, [restoreWalkDraft]);

  useEffect(() => {
    if (!user) return;
    void api<SavedWalk[]>('/api/walks')
      .then((remoteWalks) => {
        const remoteIds = new Set(remoteWalks.map((walk) => walk.id));
        const allLocal = readLocalWalks();
        const localOnly = allLocal.filter(
          (walk) =>
            (!walk.ownerId || walk.ownerId === user.id) &&
            (walk.pending || !remoteIds.has(walk.id)),
        );
        const otherAccounts = allLocal.filter((walk) => walk.ownerId && walk.ownerId !== user.id);
        const ownedRemoteWalks = remoteWalks.map((walk) => ({
          ...walk,
          ownerId: user.id,
          remoteId: walk.id,
        }));
        const visibleWalks = [...ownedRemoteWalks, ...localOnly];
        setWalks(visibleWalks);
        writeLocalWalks([...visibleWalks, ...otherAccounts]);
      })
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (!user) {
      setFavourites([]);
      return;
    }
    void api<Array<{ trailId: string }>>('/api/favourites')
      .then((result) => setFavourites(result.map((entry) => entry.trailId)))
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (phase !== 'tracking') return;
    if (!navigator.geolocation) {
      setStatusMessage('This browser does not support GPS location.');
      setPhase('paused');
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const point: TrackPoint = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
          recordedAt: new Date(position.timestamp).toISOString(),
        };
        setCurrentPosition([point.latitude, point.longitude]);
        setAccuracy(point.accuracyMeters ?? null);
        const previousPoint = pointsRef.current.at(-1);
        if (previousPoint?.recordedAt !== point.recordedAt) {
          const updated = [...pointsRef.current, point];
          pointsRef.current = updated;
          setPoints(updated);
          storeWalkDraft(
            updated,
            elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now()),
            selectedTrail?.id ?? null,
            ownerIdRef.current,
          );
        }
        setStatusMessage(
          position.coords.accuracy > 100
            ? 'GPS accuracy is low. Your recorded track may be less precise.'
            : '',
        );
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setStatusMessage('Location permission was denied. Allow location access in your browser settings to track a walk.');
          setPhase('paused');
          return;
        }
        setStatusMessage(
          error.code === error.TIMEOUT
            ? 'GPS signal is taking longer than expected. Stay somewhere with a clear view of the sky.'
            : 'GPS is temporarily unavailable. Your walk is still open; try moving to an area with a clearer signal.',
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    };
  }, [phase, selectedTrail?.id]);

  useEffect(() => {
    if (phase !== 'tracking') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds(elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const filteredTrails = useMemo(
    () => filterTrails(trails, {
      search,
      nationalPark: parkFilter,
      difficulty: difficultyFilter,
      maximumDistanceKm: distanceFilter ? Number(distanceFilter) : null,
    }),
    [trails, search, parkFilter, difficultyFilter, distanceFilter],
  );

  const totalDistance = walks.reduce((sum, walk) => sum + walk.distanceMeters, 0);
  const totalTime = walks.reduce((sum, walk) => sum + walk.durationSeconds, 0);
  const trackDistance = calculateDistanceMeters(points);
  const averageSpeed = elapsedSeconds > 0 ? (trackDistance / elapsedSeconds) * 3.6 : 0;
  const recentPoints = points.slice(-2);
  const recentDuration = recentPoints.length === 2
    ? Math.max(1, (Date.parse(recentPoints[1].recordedAt) - Date.parse(recentPoints[0].recordedAt)) / 1000)
    : 0;
  const currentSpeed = recentDuration
    ? (calculateDistanceMeters(recentPoints) / recentDuration) * 3.6
    : null;
  const parkOptions = [...new Set(trails.map((trail) => trail.nationalPark))].sort();

  const startTracking = () => {
    if (!authLoaded) {
      setStatusMessage('Checking your saved session before starting the tracker.');
      return;
    }
    if (!navigator.geolocation) {
      setStatusMessage('This browser does not support GPS location.');
      return;
    }
    if (phase === 'idle') {
      pointsRef.current = [];
      setPoints([]);
      setCurrentPosition(null);
      elapsedBaseRef.current = 0;
      setElapsedSeconds(0);
      clearWalkDraft(ownerIdRef.current);
    }
    startedAtRef.current = Date.now();
    setStatusMessage('Waiting for a GPS fix. Location is only collected while this walk is active.');
    setPhase('tracking');
  };

  const pauseTracking = () => {
    elapsedBaseRef.current = elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now());
    setElapsedSeconds(elapsedBaseRef.current);
    storeWalkDraft(pointsRef.current, elapsedBaseRef.current, selectedTrail?.id ?? null, ownerIdRef.current);
    setPhase('paused');
    setStatusMessage('Walk paused. GPS recording has stopped.');
  };

  const finishTracking = () => {
    if (phase === 'tracking') {
      elapsedBaseRef.current = elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now());
    }
    setElapsedSeconds(elapsedBaseRef.current);
    storeWalkDraft(pointsRef.current, elapsedBaseRef.current, selectedTrail?.id ?? null, ownerIdRef.current);
    setPhase('finished');
    setWalkName(`${selectedTrail?.name ?? 'My walk'} · ${new Date().toLocaleDateString()}`);
    setStatusMessage('Walk finished. Save it to keep this GPS track in your history.');
  };

  const saveWalk = async () => {
    if (savingWalkRef.current) return;
    if (!walkName.trim() || points.length < 2) {
      setStatusMessage('A saved walk needs a name and at least two GPS points.');
      return;
    }
    savingWalkRef.current = true;
    setSavingWalk(true);
    try {
      const distanceMeters = calculateDistanceMeters(points);
      const walk: SavedWalk = {
        id: `local-${crypto.randomUUID()}`,
        name: walkName.trim(),
        completedAt: new Date().toISOString(),
        trailId: selectedTrail?.id ?? null,
        trailName: selectedTrail?.name ?? null,
        distanceMeters,
        durationSeconds: elapsedSeconds,
        averageSpeedMps: elapsedSeconds > 0 ? distanceMeters / elapsedSeconds : 0,
        points,
        pending: Boolean(user),
        ownerId: user?.id,
      };
      let updated = [walk, ...walks];
      if (user) {
        try {
          const saved = await api<SavedWalk>('/api/walks', {
            method: 'POST',
            body: JSON.stringify({
              clientId: walk.id,
              name: walk.name,
              trailId: walk.trailId,
              durationSeconds: walk.durationSeconds,
              points: walk.points,
            }),
          });
          updated = [{
            ...saved,
            trailName: walk.trailName,
            pending: false,
            ownerId: user.id,
            remoteId: saved.id,
          }, ...walks];
        } catch {
          setStatusMessage('Saved on this device. It will sync to your account when you are online.');
        }
      }
      setWalks(updated);
      writeVisibleWalks(updated, user?.id ?? null);
      clearWalkDraft(ownerIdRef.current);
      setPhase('idle');
      pointsRef.current = [];
      setPoints([]);
      elapsedBaseRef.current = 0;
      setElapsedSeconds(0);
      setScreen('history');
    } finally {
      savingWalkRef.current = false;
      setSavingWalk(false);
    }
  };

  const syncPendingWalks = useCallback(async () => {
    if (!user || !navigator.onLine) return;
    const pending = readLocalWalks().filter(
      (walk) => walk.pending && walk.ownerId === user.id,
    );
    for (const walk of pending) {
      try {
        const saved = await api<SavedWalk>('/api/walks', {
          method: 'POST',
          body: JSON.stringify({
            clientId: walk.id,
            name: walk.name,
            trailId: walk.trailId,
            durationSeconds: walk.durationSeconds,
            points: walk.points,
          }),
        });
        const updated = readLocalWalks().map((entry) =>
          entry.id === walk.id
            ? {
                ...saved,
                trailName: walk.trailName,
                pending: false,
                ownerId: user.id,
                remoteId: saved.id,
              }
            : entry,
        );
        writeLocalWalks(updated);
        setWalks(visibleWalksForOwner(updated, user.id));
      } catch {
        return;
      }
    }
  }, [user]);

  useEffect(() => {
    void syncPendingWalks();
    window.addEventListener('online', syncPendingWalks);
    return () => window.removeEventListener('online', syncPendingWalks);
  }, [syncPendingWalks]);

  const deleteWalk = async (walk: SavedWalk) => {
    if (!window.confirm(`Delete “${walk.name}”? This cannot be undone.`)) return;
    if (user && walk.remoteId) {
      try {
        await api(`/api/walks/${encodeURIComponent(walk.remoteId)}`, { method: 'DELETE' });
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'Could not delete the saved walk.');
        return;
      }
    }
    const updated = walks.filter((entry) => entry.id !== walk.id);
    setWalks(updated);
    writeVisibleWalks(updated, user?.id ?? null);
    if (selectedTrail && walk.points.length) setSelectedTrail(null);
  };

  const exportWalk = (walk: SavedWalk, format: 'gpx' | 'geojson') => {
    let content: string;
    let type: string;
    let extension: string;
    if (format === 'gpx') {
      const coordinates = walk.points
        .map(
          (point) =>
            `<trkpt lat="${point.latitude}" lon="${point.longitude}"><time>${point.recordedAt}</time></trkpt>`,
        )
        .join('');
      content = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Rambling Walker" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${escapeXml(walk.name)}</name><trkseg>${coordinates}</trkseg></trk></gpx>`;
      type = 'application/gpx+xml';
      extension = 'gpx';
    } else {
      content = JSON.stringify(
        {
          type: 'Feature',
          properties: { name: walk.name, completedAt: walk.completedAt },
          geometry: {
            type: 'LineString',
            coordinates: walk.points.map((point) => [point.longitude, point.latitude]),
          },
        },
        null,
        2,
      );
      type = 'application/geo+json';
      extension = 'geojson';
    }
    download(content, type, `${safeFileName(walk.name)}.${extension}`);
  };

  const shareWalk = async (walk: SavedWalk) => {
    if (!navigator.share) {
      setStatusMessage('Sharing is not available in this browser. You can export the GPX or GeoJSON file instead.');
      return;
    }
    const file = new File(
      [
        JSON.stringify({
          type: 'Feature',
          properties: { name: walk.name, completedAt: walk.completedAt },
          geometry: {
            type: 'LineString',
            coordinates: walk.points.map((point) => [point.longitude, point.latitude]),
          },
        }),
      ],
      `${safeFileName(walk.name)}.geojson`,
      { type: 'application/geo+json' },
    );
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: walk.name, text: 'My recorded walk from Rambling Walker', files: [file] });
      } else {
        await navigator.share({
          title: walk.name,
          text: `${walk.name}: ${formatDistance(walk.distanceMeters)} in ${formatDuration(walk.durationSeconds)}.`,
        });
      }
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') {
        setStatusMessage('Could not share this walk. You can export its track instead.');
      }
    }
  };

  const importGpx = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('GPX files must be smaller than 20 MB.');
      const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
      if (xml.querySelector('parsererror')) throw new Error('This GPX file could not be read.');
      const parsedPoints: TrackPoint[] = Array.from(xml.getElementsByTagNameNS('*', 'trkpt'))
        .map((element) => {
          const latitude = Number(element.getAttribute('lat'));
          const longitude = Number(element.getAttribute('lon'));
          const time = element.getElementsByTagNameNS('*', 'time')[0]?.textContent;
          if (
            !Number.isFinite(latitude) ||
            latitude < -90 ||
            latitude > 90 ||
            !Number.isFinite(longitude) ||
            longitude < -180 ||
            longitude > 180
          ) {
            throw new Error('The GPX file contains invalid coordinates.');
          }
          return {
            latitude,
            longitude,
            recordedAt: time && Number.isFinite(Date.parse(time)) ? new Date(time).toISOString() : new Date().toISOString(),
          };
        });
      if (parsedPoints.length < 2) throw new Error('This GPX file has no track with at least two points.');
      const distanceMeters = calculateDistanceMeters(parsedPoints);
      const start = Date.parse(parsedPoints[0].recordedAt);
      const end = Date.parse(parsedPoints.at(-1)!.recordedAt);
      const durationSeconds = Math.max(0, Math.floor((end - start) / 1000));
      const name = xml.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() || file.name.replace(/\.gpx$/i, '');
      const imported: SavedWalk = {
        id: crypto.randomUUID(),
        name,
        completedAt: new Date().toISOString(),
        trailId: null,
        trailName: null,
        distanceMeters,
        durationSeconds,
        averageSpeedMps: durationSeconds ? distanceMeters / durationSeconds : 0,
        points: parsedPoints,
        pending: false,
        ownerId: user?.id,
      };
      const updated = [imported, ...walks];
      setWalks(updated);
      writeVisibleWalks(updated, user?.id ?? null);
      setStatusMessage('GPX track imported on this device.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not import that GPX file.');
    }
  };

  const authenticate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    try {
      const result = await api<{ user: User }>(`/api/auth/${authMode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setUser(result.user);
      const previousOwnerId = ownerIdRef.current;
      if (phase !== 'idle' && pointsRef.current.length) {
        storeWalkDraft(pointsRef.current, elapsedSeconds, selectedTrail?.id ?? null, result.user.id);
        clearWalkDraft(previousOwnerId);
        ownerIdRef.current = result.user.id;
      } else {
        restoreWalkDraft(result.user.id);
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const selectTrail = async (trail: Trail) => {
    setSelectedTrail(readCachedTrail(trail.id) ?? trail);
    setScreen('map');
    try {
      const detailed = await api<Trail>(`/api/trails/${encodeURIComponent(trail.id)}`);
      setSelectedTrail(detailed);
      try {
        localStorage.setItem(`${trailCacheKey}.${trail.id}`, JSON.stringify(detailed));
      } catch {
        // The current trail remains available in memory if local storage is full.
      }
    } catch {
      // Cached trail information remains usable while offline.
    }
  };

  const toggleFavourite = async (trail: Trail) => {
    if (!user) {
      setStatusMessage('Sign in to save favourite trails.');
      setScreen('account');
      return;
    }
    const alreadySaved = favourites.includes(trail.id);
    try {
      await api(`/api/favourites/${encodeURIComponent(trail.id)}`, {
        method: alreadySaved ? 'DELETE' : 'PUT',
      });
      setFavourites((previous) =>
        alreadySaved ? previous.filter((id) => id !== trail.id) : [...previous, trail.id],
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not update favourites.');
    }
  };

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTrail) return;
    setReviewError('');
    try {
      const review = await api<NonNullable<Trail['reviews']>[number]>(
        `/api/trails/${encodeURIComponent(selectedTrail.id)}/reviews`,
        {
          method: 'POST',
          body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
        },
      );
      setSelectedTrail({
        ...selectedTrail,
        reviews: [review, ...(selectedTrail.reviews ?? []).filter((entry) => entry.user.username !== review.user.username)],
      });
      setReviewComment('');
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : 'Could not save your review.');
    }
  };

  const signOut = async () => {
    if (phase === 'tracking') pauseTracking();
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setFavourites([]);
      setWalks(visibleWalksForOwner(readLocalWalks(), null));
      ownerIdRef.current = null;
      pointsRef.current = [];
      setPoints([]);
      setCurrentPosition(null);
      setElapsedSeconds(0);
      elapsedBaseRef.current = 0;
      setPhase('idle');
    }
  };

  const resetTracking = () => {
    if (phase === 'tracking' || phase === 'paused') return;
    pointsRef.current = [];
    setPoints([]);
    setElapsedSeconds(0);
    elapsedBaseRef.current = 0;
    setPhase('idle');
    clearWalkDraft(ownerIdRef.current);
    setStatusMessage('');
  };

  const locateUser = () => {
    if (!navigator.geolocation) {
      setStatusMessage('This browser does not support GPS location.');
      return;
    }
    setStatusMessage('Requesting your location. This one-time fix will not start a walk.');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrentPosition([position.coords.latitude, position.coords.longitude]);
        setAccuracy(position.coords.accuracy);
        setFollowUser(true);
        setStatusMessage('');
      },
      (error) => {
        setStatusMessage(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Allow location access in your browser settings to centre the map.'
            : 'Could not get a location fix. Try again somewhere with a clearer view of the sky.',
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setScreen('discover')} aria-label="Rambling Walker home">
          <span className="brand-mark" aria-hidden="true">rw</span>
          <span>Rambling <strong>Walker</strong></span>
        </button>
        <div className="top-actions">
          <button className="icon-button" onClick={() => setDarkMode(!darkMode)} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
            {darkMode ? '☼' : '◐'}
          </button>
          <button className="account-shortcut" onClick={() => setScreen('account')}>
            {user ? user.firstName : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="main-content">
        {screen === 'discover' && (
          <>
            <section className="welcome-panel">
              <div className="welcome-copy">
                <p className="eyebrow">A little further, at your own pace</p>
                <h1>Find your next <em>good walk.</em></h1>
                <p>Explore local trails or head out your own way. Your location is only used when you choose to start tracking.</p>
                <div className="welcome-actions">
                  <button className="button button-primary" onClick={() => document.getElementById('trail-search')?.focus()}>Find a walk <span aria-hidden="true">→</span></button>
                  <button className="button button-outline" onClick={() => setScreen('map')}>Explore map</button>
                </div>
              </div>
              <div className="welcome-landscape" aria-hidden="true">
                <div className="sun" />
                <div className="hill hill-back" />
                <div className="hill hill-front" />
                <div className="landscape-caption">Take the scenic route.</div>
              </div>
            </section>

            {user && (
              <section className="summary-row" aria-label="Walking totals">
                <div className="summary-card"><span>Walks completed</span><strong>{walks.length}</strong></div>
                <div className="summary-card"><span>Total distance</span><strong>{formatDistance(totalDistance)}</strong></div>
                <div className="summary-card"><span>Time on foot</span><strong>{formatDuration(totalTime)}</strong></div>
              </section>
            )}

            {user && walks.length > 0 && (
              <section className="recent-walks">
                <div className="section-heading">
                  <div><p className="eyebrow">Your walking history</p><h2>Recently completed</h2></div>
                  <button className="text-button" onClick={() => setScreen('history')}>View all →</button>
                </div>
                <div className="recent-walk-list">
                  {walks.slice(0, 3).map((walk) => (
                    <button className="recent-walk" key={walk.id} onClick={() => setScreen('history')}>
                      <span>{walk.name}</span>
                      <strong>{formatDistance(walk.distanceMeters)}</strong>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="section-block">
              <div className="section-heading">
                <div><p className="eyebrow">Made for wandering</p><h2>Find a trail</h2></div>
                <span className="muted">{filteredTrails.length} routes</span>
              </div>
              <div className="search-panel">
                <label className="search-field">
                  <span aria-hidden="true">⌕</span>
                  <input id="trail-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search trails or places" />
                </label>
                <select aria-label="Filter by national park" value={parkFilter} onChange={(event) => setParkFilter(event.target.value)}>
                  <option value="">All areas</option>
                  {parkOptions.map((park) => <option key={park} value={park}>{park}</option>)}
                </select>
                <select aria-label="Filter by difficulty" value={difficultyFilter} onChange={(event) => setDifficultyFilter(event.target.value)}>
                  <option value="">Any difficulty</option>
                  <option value="EASY">Easy</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="HARD">Hard</option>
                </select>
                <select aria-label="Filter by maximum distance" value={distanceFilter} onChange={(event) => setDistanceFilter(event.target.value)}>
                  <option value="">Any distance</option>
                  <option value="5">Up to 5 km</option>
                  <option value="10">Up to 10 km</option>
                  <option value="20">Up to 20 km</option>
                </select>
              </div>
              {filteredTrails.length ? (
                <div className="trail-grid">
                  {filteredTrails.map((trail, index) => (
                    <article className="trail-card" key={trail.id}>
                      <div className={`trail-art trail-art-${index % 3}`} aria-hidden="true">
                        <span className="trail-art-label">
                          {trail.verifiedGeometryAt && trail.distanceMeters
                            ? formatDistance(trail.distanceMeters)
                            : 'DETAILS PENDING'}
                        </span>
                        <span className="trail-art-symbol">{['⌁', '⌖', '⌂'][index % 3]}</span>
                      </div>
                      <div className="trail-card-content">
                        <span className="trail-region">{trail.nationalPark}</span>
                        <h3>{trail.name}</h3>
                        <p>{trail.description}</p>
                        <div className="trail-card-footer">
                          <span className="pending-tag">Awaiting verified route data</span>
                          <button
                            className="text-button"
                            aria-label={favourites.includes(trail.id) ? `Remove ${trail.name} from favourites` : `Add ${trail.name} to favourites`}
                            onClick={() => void toggleFavourite(trail)}
                          >
                            {favourites.includes(trail.id) ? '♥ Saved' : '♡ Save'}
                          </button>
                          <button className="text-button" onClick={() => void selectTrail(trail)}>View map <span aria-hidden="true">→</span></button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : <p className="empty-state">No trails match those filters yet. Try another area or distance.</p>}
            </section>
          </>
        )}

        {screen === 'map' && (
          <section className="map-page">
            <div className="map-toolbar">
              <div><p className="eyebrow">OpenStreetMap</p><h1>{selectedTrail?.name ?? 'Explore the map'}</h1></div>
              <button className="button button-outline" onClick={locateUser}>My location</button>
            </div>
            {statusMessage && <p className="status-message" role="status">{statusMessage}</p>}
            <div className="map-layout">
              <div className="map-frame">
                <RouteMap trail={selectedTrail} currentPosition={currentPosition} track={points} follow={followUser} />
                <div className="map-hud">
                  <span className={`live-dot ${phase === 'tracking' ? 'live' : ''}`} />
                  {phase === 'tracking' ? 'GPS tracking active' : 'Location is off'}
                </div>
                <button className="follow-toggle" onClick={() => setFollowUser(!followUser)}>{followUser ? 'Following location' : 'Follow location'}</button>
              </div>
              <aside className="map-sidebar">
                {selectedTrail ? (
                  <>
                    <p className="eyebrow">Selected route</p>
                    <h2>{selectedTrail.name}</h2>
                    <p className="muted">{selectedTrail.nationalPark}</p>
                    <p>{selectedTrail.description}</p>
                    <div className="notice-box"><strong>Route details being verified</strong><span>We won’t draw or describe a route until its geometry and trailhead have been checked.</span></div>
                    {selectedTrail.pointsOfInterest?.length ? (
                      <div className="poi-list">
                        <p className="eyebrow">Verified nearby places</p>
                        {selectedTrail.pointsOfInterest.map((place) => (
                          <div key={place.id}><strong>{place.name}</strong><span>{place.category.replaceAll('_', ' ').toLowerCase()}</span></div>
                        ))}
                      </div>
                    ) : null}
                    <div className="review-section">
                      <p className="eyebrow">Walkers’ notes</p>
                      {selectedTrail.reviews?.length ? selectedTrail.reviews.map((review) => (
                        <article className="review-item" key={review.id}>
                          <strong>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)} <span>{review.user.username}</span></strong>
                          <p>{review.comment}</p>
                        </article>
                      )) : <p className="muted">No reviews yet.</p>}
                      {user ? (
                        <form className="review-form" onSubmit={(event) => void submitReview(event)}>
                          <label>Rating
                            <select value={reviewRating} onChange={(event) => setReviewRating(Number(event.target.value))}>
                              {[5, 4, 3, 2, 1].map((rating) => <option value={rating} key={rating}>{rating} stars</option>)}
                            </select>
                          </label>
                          <label>Your note<textarea value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={1000} required /></label>
                          {reviewError && <p className="error-message" role="alert">{reviewError}</p>}
                          <button className="button button-outline" type="submit">Post review</button>
                        </form>
                      ) : <button className="text-button" onClick={() => setScreen('account')}>Sign in to leave a review</button>}
                    </div>
                    <button className="button button-primary full-button" onClick={() => setScreen('track')}>Track my own walk</button>
                  </>
                ) : (
                  <>
                    <p className="eyebrow">Your map</p><h2>Make it your own</h2>
                    <p>Choose a trail to see available details, or start a walk to draw your own GPS track.</p>
                    <button className="button button-primary full-button" onClick={() => setScreen('track')}>Start a walk</button>
                    <button className="button button-outline full-button" onClick={() => setScreen('discover')}>Browse trails</button>
                  </>
                )}
                <p className="map-disclaimer">Maps are a guide, not a substitute for suitable navigation equipment. Offline maps are not available.</p>
              </aside>
            </div>
          </section>
        )}

        {screen === 'track' && (
          <section className="tracker-page">
            <div className="section-heading">
              <div><p className="eyebrow">Out there, right now</p><h1>Walk tracker</h1></div>
              <span className={`status-pill status-${phase}`}>{phase === 'tracking' ? 'Recording' : phase === 'paused' ? 'Paused' : phase === 'finished' ? 'Finished' : 'Ready'}</span>
            </div>
            <div className="tracker-layout">
              <div className="tracker-map map-frame">
                <RouteMap trail={selectedTrail} currentPosition={currentPosition} track={points} follow={followUser} />
                <button className="follow-toggle" onClick={locateUser}>⌖ &nbsp;My location</button>
              </div>
              <div className="tracker-panel">
                <div className="tracker-stats">
                  <div className="stat-large"><span>Distance</span><strong>{formatDistance(trackDistance)}</strong></div>
                  <div className="stat-large"><span>Duration</span><strong>{formatDuration(elapsedSeconds)}</strong></div>
                  <div><span>Current speed</span><strong>{phase !== 'tracking' || currentSpeed === null ? '—' : `${currentSpeed.toFixed(1)} km/h`}</strong></div>
                  <div><span>Average speed</span><strong>{trackDistance ? `${averageSpeed.toFixed(1)} km/h` : '—'}</strong></div>
                  <div><span>GPS accuracy</span><strong>{accuracy === null ? 'Waiting for fix' : `±${Math.round(accuracy)} m`}</strong></div>
                  <div><span>Coordinates</span><strong className="coordinates">{currentPosition ? `${currentPosition[0].toFixed(5)}, ${currentPosition[1].toFixed(5)}` : 'Not available'}</strong></div>
                </div>
                {statusMessage && <p className="status-message" role="status">{statusMessage}</p>}
                <div className="tracker-controls">
                  {phase === 'idle' && <button className="button button-primary button-start" onClick={startTracking}>Start walk</button>}
                  {phase === 'tracking' && <>
                    <button className="button button-outline" onClick={pauseTracking}>Pause</button>
                    <button className="button button-danger" onClick={finishTracking}>Finish walk</button>
                  </>}
                  {phase === 'paused' && <>
                    <button className="button button-primary" onClick={startTracking}>Resume</button>
                    <button className="button button-danger" onClick={finishTracking}>Finish walk</button>
                  </>}
                  {phase === 'finished' && points.length >= 2 && (
                    <div className="save-walk">
                      <label>Walk name<input value={walkName} maxLength={100} onChange={(event) => setWalkName(event.target.value)} /></label>
                      <button className="button button-primary" disabled={savingWalk} onClick={() => void saveWalk()}>
                        {savingWalk ? 'Saving…' : 'Save walk'}
                      </button>
                      <button className="text-button" onClick={() => { setPhase('idle'); pointsRef.current = []; setPoints([]); setElapsedSeconds(0); clearWalkDraft(ownerIdRef.current); }}>Discard walk</button>
                    </div>
                  )}
                  {phase === 'finished' && points.length < 2 && <button className="button button-outline" onClick={resetTracking}>Reset tracker</button>}
                </div>
                <p className="privacy-note">Your GPS is collected only while tracking is active. Pausing stops location updates. A signal can be unreliable, especially near cliffs, buildings, or dense trees.</p>
              </div>
            </div>
          </section>
        )}

        {screen === 'history' && (
          <section className="section-block history-page">
            <div className="section-heading">
              <div><p className="eyebrow">Your miles, your memories</p><h1>Walk history</h1></div>
              <label className="button button-outline import-button">Import GPX<input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" onChange={(event) => { void importGpx(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label>
            </div>
            {statusMessage && <p className="status-message" role="status">{statusMessage}</p>}
            {walks.length ? (
              <div className="history-list">
                {walks.map((walk) => (
                  <article className="history-card" key={walk.id}>
                    <button className="history-main" onClick={() => { setPoints(walk.points); setSelectedTrail(trails.find((trail) => trail.id === walk.trailId) ?? null); setCurrentPosition(walk.points.length ? [walk.points.at(-1)!.latitude, walk.points.at(-1)!.longitude] : null); setScreen('map'); }}>
                      <span className="history-route-mark">⌁</span>
                      <span><strong>{walk.name}</strong><small>{walk.trailName ?? (walk.pending ? 'Saved on this device · waiting to sync' : 'Personal or imported track')} · {new Date(walk.completedAt).toLocaleDateString()}</small></span>
                    </button>
                    <div className="history-metrics"><span>{formatDistance(walk.distanceMeters)}</span><span>{formatDuration(walk.durationSeconds)}</span></div>
                    <div className="history-actions">
                      <button className="text-button" onClick={() => exportWalk(walk, 'gpx')}>GPX</button>
                      <button className="text-button" onClick={() => exportWalk(walk, 'geojson')}>GeoJSON</button>
                      <button className="text-button" onClick={() => void shareWalk(walk)}>Share</button>
                      <button className="text-button danger-text" onClick={() => void deleteWalk(walk)}>Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state empty-history"><span aria-hidden="true">⌁</span><h2>Your next walk starts here.</h2><p>Start tracking a walk or import a GPX file. Saved tracks stay on this device unless you sign in and sync them.</p><button className="button button-primary" onClick={() => setScreen('track')}>Start a walk</button></div>
            )}
          </section>
        )}

        {screen === 'account' && (
          <section className="account-page">
            {user ? (
              <div className="account-card">
                <p className="eyebrow">Your account</p><h1>Good to see you, {user.firstName}.</h1>
                <p className="muted">{user.email}</p>
                <div className="summary-row account-totals">
                  <div className="summary-card"><span>Walks</span><strong>{walks.length}</strong></div>
                  <div className="summary-card"><span>Distance</span><strong>{formatDistance(totalDistance)}</strong></div>
                  <div className="summary-card"><span>Time</span><strong>{formatDuration(totalTime)}</strong></div>
                </div>
                {favourites.length > 0 && (
                  <div className="favourite-list">
                    <p className="eyebrow">Favourite trails</p>
                    {trails.filter((trail) => favourites.includes(trail.id)).map((trail) => (
                      <button key={trail.id} className="text-button" onClick={() => void selectTrail(trail)}>{trail.name} →</button>
                    ))}
                  </div>
                )}
                <form className="account-form" onSubmit={async (event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  try {
                    const result = await api<{ user: User }>('/api/auth/me', {
                      method: 'PATCH',
                      body: JSON.stringify({ firstName: form.get('firstName'), surname: form.get('surname') }),
                    });
                    setUser(result.user);
                    setStatusMessage('Profile updated.');
                  } catch (error) {
                    setStatusMessage(error instanceof Error ? error.message : 'Could not update profile.');
                  }
                }}>
                  <p className="eyebrow">Profile details</p>
                  <div className="form-row">
                    <label>First name<input name="firstName" defaultValue={user.firstName} maxLength={60} required /></label>
                    <label>Surname<input name="surname" defaultValue={user.surname} maxLength={60} required /></label>
                  </div>
                  <button className="button button-outline" type="submit">Save profile</button>
                </form>
                <form className="account-form" onSubmit={async (event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const values = new FormData(form);
                  try {
                    await api('/api/auth/password', {
                      method: 'PUT',
                      body: JSON.stringify({ currentPassword: values.get('currentPassword'), newPassword: values.get('newPassword') }),
                    });
                    form.reset();
                    setStatusMessage('Password updated.');
                  } catch (error) {
                    setStatusMessage(error instanceof Error ? error.message : 'Could not update password.');
                  }
                }}>
                  <p className="eyebrow">Change password</p>
                  <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
                  <label>New password<input name="newPassword" type="password" minLength={12} maxLength={256} autoComplete="new-password" required /></label>
                  <button className="button button-outline" type="submit">Update password</button>
                </form>
                <p className="privacy-note">Your saved GPS tracks are private to your account. Walks saved while offline are stored in this browser and sync when you’re back online.</p>
                {statusMessage && <p className="status-message" role="status">{statusMessage}</p>}
                <button className="button button-danger" onClick={async () => {
                  if (!window.confirm('Delete your account and all account-saved walks? This cannot be undone.')) return;
                  if (phase === 'tracking') pauseTracking();
                  try {
                    await api('/api/auth/me', { method: 'DELETE' });
                    const signedInUserId = user.id;
                    const allLocalWalks = readLocalWalks();
                    setUser(null);
                    const deviceWalks = allLocalWalks.filter((walk) => !walk.ownerId);
                    const otherAccounts = allLocalWalks.filter(
                      (walk) => walk.ownerId && walk.ownerId !== signedInUserId,
                    );
                    setWalks(deviceWalks);
                    writeLocalWalks([...deviceWalks, ...otherAccounts]);
                    setFavourites([]);
                    clearWalkDraft(signedInUserId);
                    ownerIdRef.current = null;
                    pointsRef.current = [];
                    setPoints([]);
                    setCurrentPosition(null);
                    setElapsedSeconds(0);
                    elapsedBaseRef.current = 0;
                    setPhase('idle');
                  } catch (error) {
                    setStatusMessage(error instanceof Error ? error.message : 'Could not delete the account.');
                  }
                }}>Delete account</button>
                <button className="button button-outline" onClick={() => void signOut()}>Sign out</button>
              </div>
            ) : (
              <div className="account-card">
                <p className="eyebrow">Keep your walking history</p><h1>{authMode === 'login' ? 'Welcome back.' : 'Make an account.'}</h1>
                <p>Sign in to save walks privately to your account. You can also keep walks on this device without an account.</p>
                <form className="auth-form" onSubmit={(event) => void authenticate(event)}>
                  {authMode === 'register' && <>
                    <label>Username<input name="username" required minLength={3} maxLength={30} pattern="[a-zA-Z0-9_-]{3,30}" autoComplete="username" /></label>
                    <div className="form-row">
                      <label>First name<input name="firstName" required maxLength={60} autoComplete="given-name" /></label>
                      <label>Surname<input name="surname" required maxLength={60} autoComplete="family-name" /></label>
                    </div>
                  </>}
                  <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
                  <label>Password<input name="password" type="password" required minLength={authMode === 'register' ? 12 : 1} maxLength={256} autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} /></label>
                  {authMode === 'register' && <p className="form-hint">Use at least 12 characters. Your password is stored as a secure Argon2id hash.</p>}
                  {authError && <p className="error-message" role="alert">{authError}</p>}
                  <button className="button button-primary full-button" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'register' ? 'Create account' : 'Sign in'}</button>
                </form>
                <button className="text-button auth-switch" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError(''); }}>
                  {authMode === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}
                </button>
                <p className="privacy-note">Location is collected only with your browser’s permission and only while a walk is active. Read the source before deploying; configure secure HTTPS and a strong session secret.</p>
              </div>
            )}
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {([
          ['discover', '⌕', 'Discover'],
          ['map', '⌖', 'Map'],
          ['track', '●', 'Track'],
          ['history', '↶', 'History'],
          ['account', '○', 'Account'],
        ] as const).map(([id, icon, label]) => (
          <button key={id} className={screen === id ? 'nav-item active' : 'nav-item'} onClick={() => setScreen(id)} aria-current={screen === id ? 'page' : undefined}>
            <span aria-hidden="true">{icon}</span><small>{label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}

function escapeXml(value: string) {
  return value.replace(/[<>&'"]/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;',
  })[character]!);
}

function safeFileName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'walk';
}

function safeWebsiteUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function download(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default App;
