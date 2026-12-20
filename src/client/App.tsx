import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  TileLayer,
  useMap,
} from 'react-leaflet';
import type { GeoJsonObject } from 'geojson';
import {
  calculateDistanceMeters,
  formatDistance,
  formatDuration,
  type TrackPoint,
} from '../shared/tracking';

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
const themeKey = 'rambling-walker.dark-mode';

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

function Recenter({ position, follow }: { position: [number, number] | null; follow: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (position && follow) map.setView(position, Math.max(map.getZoom(), 15), { animate: true });
  }, [follow, map, position]);
  return null;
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
  const [center, setCenter] = useState<[number, number]>([52.3, -3.7]);
  useEffect(() => {
    if (currentPosition && follow) setCenter(currentPosition);
  }, [currentPosition, follow]);

  return (
    <MapContainer center={center} zoom={7} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {trail?.routeGeometry && <GeoJSON data={trail.routeGeometry} />}
      {trail?.startLatitude != null && trail.startLongitude != null && (
        <CircleMarker center={[trail.startLatitude, trail.startLongitude]} radius={8} pathOptions={{ color: '#b66d36' }} />
      )}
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
    </MapContainer>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>('discover');
  const [trails, setTrails] = useState<Trail[]>(trailExamples);
  const [selectedTrail, setSelectedTrail] = useState<Trail | null>(null);
  const [search, setSearch] = useState('');
  const [parkFilter, setParkFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [distanceFilter, setDistanceFilter] = useState('');
  const [walks, setWalks] = useState<SavedWalk[]>(readLocalWalks);
  const [user, setUser] = useState<User | null>(null);
  const [phase, setPhase] = useState<TrackingPhase>('idle');
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentPosition, setCurrentPosition] = useState<[number, number] | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [followUser, setFollowUser] = useState(true);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem(themeKey) === 'true');
  const [walkName, setWalkName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const startedAtRef = useRef(0);
  const elapsedBaseRef = useRef(0);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
    localStorage.setItem(themeKey, String(darkMode));
  }, [darkMode]);

  useEffect(() => {
    void api<Trail[]>('/api/trails')
      .then((result) => {
        if (result.length) setTrails(result);
      })
      .catch(() => undefined);
    void api<{ user: User | null }>('/api/auth/me')
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user) return;
    void api<SavedWalk[]>('/api/walks')
      .then((remoteWalks) => {
        const remoteIds = new Set(remoteWalks.map((walk) => walk.id));
        const localOnly = readLocalWalks().filter((walk) => walk.pending || !remoteIds.has(walk.id));
        const combined = [...remoteWalks, ...localOnly];
        setWalks(combined);
        writeLocalWalks(combined);
      })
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
        setPoints((previous) => {
          if (previous.at(-1)?.recordedAt === point.recordedAt) return previous;
          return [...previous, point];
        });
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
  }, [phase]);

  useEffect(() => {
    if (phase !== 'tracking') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds(elapsedBaseRef.current + Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const filteredTrails = useMemo(() => {
    const query = search.trim().toLowerCase();
    return trails.filter((trail) => {
      const matchesName = !query || `${trail.name} ${trail.nationalPark}`.toLowerCase().includes(query);
      const matchesPark = !parkFilter || trail.nationalPark === parkFilter;
      const matchesDifficulty = !difficultyFilter || trail.difficulty === difficultyFilter;
      const matchesDistance =
        !distanceFilter ||
        (trail.distanceMeters !== null &&
          trail.distanceMeters <= Number(distanceFilter) * 1000);
      return matchesName && matchesPark && matchesDifficulty && matchesDistance;
    });
  }, [trails, search, parkFilter, difficultyFilter, distanceFilter]);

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
    if (!navigator.geolocation) {
      setStatusMessage('This browser does not support GPS location.');
      return;
    }
    if (phase === 'idle') {
      setPoints([]);
      setCurrentPosition(null);
      elapsedBaseRef.current = 0;
      setElapsedSeconds(0);
    }
    startedAtRef.current = Date.now();
    setStatusMessage('Waiting for a GPS fix. Location is only collected while this walk is active.');
    setPhase('tracking');
  };

  const pauseTracking = () => {
    elapsedBaseRef.current += Math.floor((Date.now() - startedAtRef.current) / 1000);
    setElapsedSeconds(elapsedBaseRef.current);
    setPhase('paused');
    setStatusMessage('Walk paused. GPS recording has stopped.');
  };

  const finishTracking = () => {
    if (phase === 'tracking') {
      elapsedBaseRef.current += Math.floor((Date.now() - startedAtRef.current) / 1000);
    }
    setElapsedSeconds(elapsedBaseRef.current);
    setPhase('finished');
    setWalkName(`${selectedTrail?.name ?? 'My walk'} · ${new Date().toLocaleDateString()}`);
    setStatusMessage('Walk finished. Save it to keep this GPS track in your history.');
  };

  const saveWalk = async () => {
    if (!walkName.trim() || points.length < 2) {
      setStatusMessage('A saved walk needs a name and at least two GPS points.');
      return;
    }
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
    };
    let updated = [walk, ...walks];
    if (user) {
      try {
        const saved = await api<SavedWalk>('/api/walks', {
          method: 'POST',
          body: JSON.stringify({
            name: walk.name,
            trailId: walk.trailId,
            durationSeconds: walk.durationSeconds,
            points: walk.points,
          }),
        });
        updated = [{ ...saved, trailName: walk.trailName, pending: false }, ...walks];
      } catch {
        setStatusMessage('Saved on this device. It will sync to your account when you are online.');
      }
    }
    setWalks(updated);
    writeLocalWalks(updated);
    setPhase('idle');
    setPoints([]);
    elapsedBaseRef.current = 0;
    setElapsedSeconds(0);
    setScreen('history');
  };

  const syncPendingWalks = useCallback(async () => {
    if (!user || !navigator.onLine) return;
    const pending = readLocalWalks().filter((walk) => walk.pending);
    for (const walk of pending) {
      try {
        const saved = await api<SavedWalk>('/api/walks', {
          method: 'POST',
          body: JSON.stringify({
            name: walk.name,
            trailId: walk.trailId,
            durationSeconds: walk.durationSeconds,
            points: walk.points,
          }),
        });
        const updated = readLocalWalks().map((entry) =>
          entry.id === walk.id ? { ...saved, trailName: walk.trailName, pending: false } : entry,
        );
        writeLocalWalks(updated);
        setWalks(updated);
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
    if (user && !walk.pending && !walk.id.startsWith('local-')) {
      try {
        await api(`/api/walks/${encodeURIComponent(walk.id)}`, { method: 'DELETE' });
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'Could not delete the saved walk.');
        return;
      }
    }
    const updated = walks.filter((entry) => entry.id !== walk.id);
    setWalks(updated);
    writeLocalWalks(updated);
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

  const importGpx = async (file?: File) => {
    if (!file) return;
    try {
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
        id: `local-${crypto.randomUUID()}`,
        name,
        completedAt: new Date().toISOString(),
        trailId: null,
        trailName: null,
        distanceMeters,
        durationSeconds,
        averageSpeedMps: durationSeconds ? distanceMeters / durationSeconds : 0,
        points: parsedPoints,
        pending: false,
      };
      const updated = [imported, ...walks];
      setWalks(updated);
      writeLocalWalks(updated);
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
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const signOut = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  };

  const resetTracking = () => {
    if (phase === 'tracking' || phase === 'paused') return;
    setPoints([]);
    setElapsedSeconds(0);
    elapsedBaseRef.current = 0;
    setPhase('idle');
    setStatusMessage('');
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
                        <span className="trail-art-label">{trail.distanceMeters ? formatDistance(trail.distanceMeters) : 'DETAILS PENDING'}</span>
                        <span className="trail-art-symbol">{['⌁', '⌖', '⌂'][index % 3]}</span>
                      </div>
                      <div className="trail-card-content">
                        <span className="trail-region">{trail.nationalPark}</span>
                        <h3>{trail.name}</h3>
                        <p>{trail.description}</p>
                        <div className="trail-card-footer">
                          <span className="pending-tag">Awaiting verified route data</span>
                          <button className="text-button" onClick={() => { setSelectedTrail(trail); setScreen('map'); }}>View map <span aria-hidden="true">→</span></button>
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
              <button className="button button-outline" onClick={() => { setFollowUser(true); if (currentPosition) setStatusMessage('Map centred on your current location.'); }}>My location</button>
            </div>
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
                <button className="follow-toggle" onClick={() => { setFollowUser(true); if (currentPosition) setStatusMessage('Map centred on your current location.'); }}>⌖ &nbsp;My location</button>
              </div>
              <div className="tracker-panel">
                <div className="tracker-stats">
                  <div className="stat-large"><span>Distance</span><strong>{formatDistance(trackDistance)}</strong></div>
                  <div className="stat-large"><span>Duration</span><strong>{formatDuration(elapsedSeconds)}</strong></div>
                  <div><span>Current speed</span><strong>{currentSpeed === null ? '—' : `${currentSpeed.toFixed(1)} km/h`}</strong></div>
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
                      <button className="button button-primary" onClick={() => void saveWalk()}>Save walk</button>
                      <button className="text-button" onClick={() => { setPhase('idle'); setPoints([]); setElapsedSeconds(0); }}>Discard walk</button>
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
                <p className="privacy-note">Your saved GPS tracks are private to your account. Walks saved while offline are stored in this browser and sync when you’re back online.</p>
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

function download(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default App;
