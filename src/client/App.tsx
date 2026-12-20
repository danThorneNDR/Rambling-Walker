import { useEffect, useMemo, useRef, useState } from 'react';
import appLogo from '../../archive/2013/applogo.png';
import WalkerMarker, { AvatarEditor, HikerPreview } from './WalkerMarker';
import { avatarKey, avatarStyle, readAvatar } from './avatar';
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import {
  calculateDistanceMeters,
  elapsedSecondsAt,
  formatDistance,
  formatDuration,
  hikerMotion,
  type TrackPoint,
} from '../shared/tracking';
import { filterTrails, trailDistance, trails, type Trail } from '../shared/trails';
import type { Facility, LocalGuide } from '../shared/localGuide';
import { mergeVisibleWalks, visibleWalksForOwner } from '../shared/walks';

type Screen = 'discover' | 'map' | 'track' | 'history';
type TrackingPhase = 'idle' | 'tracking' | 'paused' | 'finished';
const stationary = { walking: false, heading: null };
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
  ownerId?: string;
};

function trailSummary(trail: Trail) {
  const distance = trailDistance(trail);
  if (distance === null) return 'Details pending';
  const grade = trail.difficulty;
  return [formatDistance(distance), grade && grade[0] + grade.slice(1).toLowerCase(), trail.guide?.duration]
    .filter(Boolean).join(' · ');
}

const historyKey = 'rambling-walker.walks.v1';
const draftKey = 'rambling-walker.active-walk.v1.guest';
const themeKey = 'rambling-walker.dark-mode';
const favouritesKey = 'rambling-walker.favourites.v1';
const notesKey = 'rambling-walker.notes.v1';
type Note = { trailId: string; rating: number; comment: string };

function readList<T>(key: string): T[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(items)) return items;
    throw new Error(`Invalid saved list: ${key}`);
  } catch (error) {
    console.error(error);
    return [];
  }
}

function readWalkDraft(): { points: TrackPoint[]; elapsedSeconds: number; trailId: string | null } | null {
  try {
    const value = JSON.parse(localStorage.getItem(draftKey) ?? 'null');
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
) {
  try {
    localStorage.setItem(draftKey, JSON.stringify({ points, elapsedSeconds, trailId }));
    return true;
  } catch {
    return false;
  }
}

function clearWalkDraft() {
  try {
    localStorage.removeItem(draftKey);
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

function Recenter({ position, follow, preview }: {
  position: [number, number] | null;
  follow: boolean;
  preview?: SavedWalk | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (preview) {
      map.fitBounds(preview.points.map(({ latitude, longitude }) => [latitude, longitude]), { padding: [32, 32], maxZoom: 17 });
    } else if (position && follow) {
      map.setView(position, Math.max(map.getZoom(), 15), { animate: true });
    }
  }, [follow, map, position, preview]);
  return null;
}

function trailView(trail: Trail | null): { center: [number, number]; zoom: number } {
  if (trail?.verifiedGeometryAt && trail.startLatitude != null && trail.startLongitude != null) {
    return { center: [trail.startLatitude, trail.startLongitude], zoom: 13 };
  }
  if (trail?.guide) return { center: trail.guide.areaCenter, zoom: 12 };
  return { center: [52.3, -3.7], zoom: 7 };
}

function ResetMap({ trail }: { trail: Trail | null }) {
  const map = useMap();
  const reset = () => {
    const { center, zoom } = trailView(trail);
    map.setView(center, zoom, { animate: true });
  };
  return <button className="reset-map" onClick={reset}>Reset map</button>;
}

function RouteMap({
  trail,
  currentPosition,
  track,
  follow,
  walking,
  heading,
  preview,
}: {
  trail: Trail | null;
  currentPosition: [number, number] | null;
  track: TrackPoint[];
  follow: boolean;
  walking: boolean;
  heading: number | null;
  preview?: SavedWalk | null;
}) {
  return (
    <MapContainer key={trail?.id} {...trailView(trail)} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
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
        <Polyline
          positions={track.map((point) => [point.latitude, point.longitude])}
          pathOptions={{ color: '#1d7453', weight: 5, opacity: 0.9 }}
        />
      )}
      {currentPosition && (
        <WalkerMarker position={currentPosition} walking={walking} heading={heading} />
      )}
      <Recenter position={preview ? null : currentPosition} follow={follow} preview={preview} />
      <ResetMap trail={trail} />
    </MapContainer>
  );
}

const facilityOptions = [...new Set(trails.flatMap((trail) =>
  trail.localGuide?.facilities.map(({ type }) => type) ?? [],
))].sort();

function AreaGuide({ guide }: { guide: LocalGuide }) {
  return (
    <section className="area-guide">
      <h3 className="eyebrow">Local sights</h3>
      <dl>
        {guide.sights.map(({ name, description }) => (
          <div key={name}><dt>{name}</dt><dd>{description}</dd></div>
        ))}
      </dl>
      <h3 className="eyebrow">Facilities nearby</h3>
      <dl>
        {guide.facilities.map(({ type, location }) => (
          <div key={type}><dt>{type}</dt><dd>{location}</dd></div>
        ))}
      </dl>
      <p>Check opening times and availability before you go.</p>
      {guide.source && <a className="text-button" href={guide.source} target="_blank" rel="noopener noreferrer">Local visitor information ↗</a>}
    </section>
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>('discover');
  const [favourites, setFavourites] = useState(() => readList<string>(favouritesKey));
  const [notes, setNotes] = useState(() => readList<Note>(notesKey));
  const [selectedTrail, setSelectedTrail] = useState<Trail | null>(null);
  const [preview, setPreview] = useState<SavedWalk | null>(null);
  useEffect(() => {
    if (screen !== 'map') setPreview(null);
  }, [screen]);
  const [search, setSearch] = useState('');
  const [parkFilter, setParkFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [distanceFilter, setDistanceFilter] = useState('');
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [walks, setWalks] = useState<SavedWalk[]>(() =>
    visibleWalksForOwner(readList<SavedWalk>(historyKey), null),
  );
  const [reviewComment, setReviewComment] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [storageError, setStorageError] = useState('');
  const [motion, setMotion] = useState<ReturnType<typeof hikerMotion>>(stationary);
  const [phase, setPhase] = useState<TrackingPhase>('idle');
  const { walking, heading } = phase === 'tracking' ? motion : stationary;
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentPosition, setCurrentPosition] = useState<[number, number] | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [followUser, setFollowUser] = useState(true);
  const [darkMode, setDarkMode] = useState(readDarkMode);
  const [avatar, setAvatar] = useState(readAvatar);
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [walkName, setWalkName] = useState('');
  const startedAtRef = useRef(0);
  const elapsedBaseRef = useRef(0);
  const pointsRef = useRef<TrackPoint[]>([]);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    const draft = readWalkDraft();
    if (!draft) return;
    pointsRef.current = draft.points;
    setPoints(draft.points);
    setElapsedSeconds(draft.elapsedSeconds);
    elapsedBaseRef.current = draft.elapsedSeconds;
    const lastPoint = draft.points.at(-1);
    setCurrentPosition(lastPoint ? [lastPoint.latitude, lastPoint.longitude] : null);
    setSelectedTrail(trails.find((trail) => trail.id === draft.trailId) ?? null);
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
    if (phase !== 'tracking') return;
    if (!navigator.geolocation) {
      setStatusMessage('This browser does not support GPS location.');
      setPhase('paused');
      return;
    }
    let stopMoving: number | undefined;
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
          window.clearTimeout(stopMoving);
          setMotion(hikerMotion(previousPoint, point, position.coords));
          stopMoving = window.setTimeout(() => setMotion(stationary), 5000);
          const stored = storeWalkDraft(
            updated,
            elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now()),
            selectedTrail?.id ?? null,
          );
          if (!stored) setStorageError('Draft not saved. Free browser storage before leaving this page.');
        }
        setStatusMessage(
          position.coords.accuracy > 100
            ? 'GPS accuracy is low. Your recorded track may be less precise.'
            : '',
        );
      },
      (error) => {
        setMotion(stationary);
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
      window.clearTimeout(stopMoving);
      setMotion(stationary);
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
      facilities,
      maximumDistanceKm: distanceFilter ? Number(distanceFilter) : null,
    }),
    [search, parkFilter, difficultyFilter, distanceFilter, facilities],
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
    if (!navigator.geolocation) {
      setStatusMessage('This browser does not support GPS location.');
      return;
    }
    if (phase === 'idle') {
      setFollowUser(true);
      pointsRef.current = [];
      setPoints([]);
      setCurrentPosition(null);
      elapsedBaseRef.current = 0;
      setElapsedSeconds(0);
      clearWalkDraft();
    }
    startedAtRef.current = Date.now();
    setStatusMessage('Waiting for a GPS fix. Location is only collected while this walk is active.');
    setPhase('tracking');
  };

  const pauseTracking = () => {
    elapsedBaseRef.current = elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now());
    setElapsedSeconds(elapsedBaseRef.current);
    if (!storeWalkDraft(pointsRef.current, elapsedBaseRef.current, selectedTrail?.id ?? null)) {
      setStorageError('Paused walk not saved. Free browser storage before leaving this page.');
    }
    setPhase('paused');
    setStatusMessage('Walk paused. GPS recording has stopped.');
  };

  const finishTracking = () => {
    if (phase === 'tracking') {
      elapsedBaseRef.current = elapsedSecondsAt(elapsedBaseRef.current, startedAtRef.current, Date.now());
    }
    setElapsedSeconds(elapsedBaseRef.current);
    if (!storeWalkDraft(pointsRef.current, elapsedBaseRef.current, selectedTrail?.id ?? null)) {
      setStorageError('Draft not saved. Free browser storage before leaving this page.');
    }
    setPhase('finished');
    setWalkName(`${selectedTrail?.name ?? 'My walk'} · ${new Date().toLocaleDateString()}`);
    setStatusMessage('Walk finished. Save it to keep this GPS track in your history.');
  };

  const persist = (key: string, value: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setStorageError('');
      return true;
    } catch {
      setStorageError('Changes not saved. Enable browser storage or free space and try again.');
      return false;
    }
  };

  const updateWalks = (updated: SavedWalk[]) => {
    const all = mergeVisibleWalks(updated, readList<SavedWalk>(historyKey), null);
    if (!persist(historyKey, all)) return false;
    setWalks(updated);
    return true;
  };

  const saveWalk = () => {
    if (!walkName.trim() || points.length < 2) {
      setStatusMessage('A saved walk needs a name and at least two GPS points.');
      return;
    }
    const walk: SavedWalk = {
      id: crypto.randomUUID(),
      name: walkName.trim(),
      completedAt: new Date().toISOString(),
      trailId: selectedTrail?.id ?? null,
      trailName: selectedTrail?.name ?? null,
      distanceMeters: trackDistance,
      durationSeconds: elapsedSeconds,
      averageSpeedMps: elapsedSeconds > 0 ? trackDistance / elapsedSeconds : 0,
      points,
    };
    if (!updateWalks([walk, ...walks])) return;
    resetTracking();
    setStatusMessage('Walk saved in this browser.');
    setScreen('history');
  };

  const deleteWalk = (walk: SavedWalk) => {
    if (!window.confirm(`Delete “${walk.name}”? This cannot be undone.`)) return;
    if (updateWalks(walks.filter((entry) => entry.id !== walk.id))) setStatusMessage('Walk deleted.');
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
      };
      if (!updateWalks([imported, ...walks])) return;
      setStatusMessage('GPX track imported on this device.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not import that GPX file.');
    }
  };

  const selectTrail = (trail: Trail) => {
    setSelectedTrail(trail);
    setFollowUser(false);
    setReviewComment('');
    setReviewRating(5);
    setScreen('map');
    window.scrollTo(0, 0);
  };

  const toggleFavourite = (trail: Trail) => {
    const updated = favourites.includes(trail.id)
      ? favourites.filter((id) => id !== trail.id)
      : [...favourites, trail.id];
    if (persist(favouritesKey, updated)) setFavourites(updated);
  };

  const submitReview = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTrail || !reviewComment.trim()) return;
    const updated = [{ trailId: selectedTrail.id, rating: reviewRating, comment: reviewComment.trim() }, ...notes];
    if (!persist(notesKey, updated)) return;
    setNotes(updated);
    setReviewComment('');
    setReviewRating(5);
  };

  const resetTracking = () => {
    if (phase === 'tracking' || phase === 'paused') return;
    pointsRef.current = [];
    setPoints([]);
    setElapsedSeconds(0);
    elapsedBaseRef.current = 0;
    setPhase('idle');
    clearWalkDraft();
    setCurrentPosition(null);
    setAccuracy(null);
    setStatusMessage('');
  };

  const locateUser = () => {
    setPreview(null);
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
    <div className="app-shell" data-hiker={avatar.gender} style={avatarStyle(avatar)}>
      <header className="topbar">
        <button className="brand" onClick={() => setScreen('discover')} aria-label="Rambling Walker home">
          <img src={appLogo} width="100" height="50" alt="" />
        </button>
        <div className="top-actions">
          <button className="icon-button" onClick={() => setDarkMode(!darkMode)} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
            {darkMode ? '☼' : '◐'}
          </button>
        </div>
      </header>

      <main className="main-content">
        {storageError && <p className="error-message" role="alert">{storageError}</p>}
        {screen === 'discover' && (
          <>
            <section className="welcome-panel">
              <div className="welcome-copy">
                <p className="eyebrow">A little further, at your own pace</p>
                <h1>Find your next <em>good walk.</em></h1>
                <p>Explore local trails or head out your own way. Choose My location on the map to place your hiker, or start a walk to record your route.</p>
                <div className="welcome-actions">
                  <button className="button button-primary" onClick={() => document.getElementById('trail-search')?.focus()}>Find a walk <span aria-hidden="true">→</span></button>
                  <button className="button button-outline" onClick={() => setScreen('map')}>Explore map</button>
                </div>
              </div>
              <div className="welcome-landscape">
                <div className="sun" />
                <div className="hill hill-back" />
                <div className="hill hill-front" />
                <HikerPreview walking={walking} editing={editingAvatar} onToggle={() => setEditingAvatar(!editingAvatar)} />
              </div>
            </section>

            {editingAvatar && (
              <AvatarEditor avatar={avatar} onChange={next => {
                setAvatar(next);
                persist(avatarKey, next);
              }} />
            )}

            {walks.length > 0 && (
              <section className="summary-row" aria-label="Walking totals">
                <div className="summary-card"><span>Walks completed</span><strong>{walks.length}</strong></div>
                <div className="summary-card"><span>Total distance</span><strong>{formatDistance(totalDistance)}</strong></div>
                <div className="summary-card"><span>Time on foot</span><strong>{formatDuration(totalTime)}</strong></div>
              </section>
            )}

            {walks.length > 0 && (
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
                <div><p className="eyebrow">Walking in Wales</p><h2>Find a trail</h2></div>
                <span className="muted" role="status">{filteredTrails.length} {filteredTrails.length === 1 ? 'route' : 'routes'}</span>
              </div>
              <div className="search-panel">
                <label className="search-field">
                  <span aria-hidden="true">⌕</span>
                  <input id="trail-search" aria-label="Search trails, sights or facilities" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search trails or sights" />
                </label>
                <select aria-label="Filter by area" value={parkFilter} onChange={(event) => setParkFilter(event.target.value)}>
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
                <div className="facility-filters" role="group" aria-label="Required facilities">
                  <strong>Facilities</strong>
                  {facilityOptions.map((type) => (
                    <button key={type} aria-pressed={facilities.includes(type)} onClick={() => setFacilities((current) =>
                      current.includes(type) ? current.filter((item) => item !== type) : [...current, type],
                    )}>{type}</button>
                  ))}
                  {facilities.length > 0 && <button className="text-button" onClick={() => setFacilities([])}>Clear facilities</button>}
                </div>
              </div>
              {filteredTrails.length ? (
                <div className="trail-grid">
                  {filteredTrails.map((trail, index) => (
                    <article className="trail-card" key={trail.id}>
                      <div className={`trail-art trail-art-${index % 3}`} aria-hidden="true">
                        <svg className="trail-sky" viewBox="0 0 110 65" fill="none">
                          <circle cx="76" cy="32" r="21" fill="#ffedbd" />
                          <path d="M12 31q8-3 14 5 4-9 13-9M40 16q6-1 10 5 3-6 9-6M51 43q5-2 10 3 3-6 8-6" stroke="#365849" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                        <span className="trail-art-label">
                          {trail.guide ? 'WALES' : 'DETAILS PENDING'}
                        </span>
                        <span className="trail-art-symbol">{['⌁', '⌖', '⌂'][index % 3]}</span>
                      </div>
                      <div className="trail-card-content">
                        <span className="trail-region">{trail.nationalPark}</span>
                        <h3>{trail.name}</h3>
                        {trail.guide && <strong className="trail-region">{trailSummary(trail)}</strong>}
                        <p>{trail.description}</p>
                        {trail.localGuide && (
                          <ul className="facility-tags" aria-label="Facilities nearby">
                            {trail.localGuide.facilities.map(({ type }) => <li key={type}>{type}</li>)}
                          </ul>
                        )}
                        <div className="trail-card-footer">
                          <span className="pending-tag">Awaiting verified route data</span>
                          <button
                            className="text-button"
                            aria-label={favourites.includes(trail.id) ? `Remove ${trail.name} from favourites` : `Add ${trail.name} to favourites`}
                            onClick={() => toggleFavourite(trail)}
                          >
                            {favourites.includes(trail.id) ? '♥ Saved' : '♡ Save'}
                          </button>
                          <button className="text-button" onClick={() => selectTrail(trail)}>View details <span aria-hidden="true">→</span></button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : <p className="empty-state">No trails match all your filters. Try removing a facility or widening your search.</p>}
            </section>
          </>
        )}

        {screen === 'map' && (
          <section className="map-page">
            <div className="map-toolbar">
              <div><p className="eyebrow">OpenStreetMap</p><h1>{preview?.name ?? selectedTrail?.name ?? 'Explore the map'}</h1></div>
              <button className="button button-outline" onClick={locateUser}>My location</button>
            </div>
            {statusMessage && <p className="status-message" role="status">{statusMessage}</p>}
            <div className="map-layout">
              <div className="map-frame">
                <RouteMap trail={preview ? null : selectedTrail} currentPosition={currentPosition} track={preview?.points ?? points} follow={followUser} walking={walking} heading={heading} preview={preview} />
                <div className="map-hud">
                  <span className={`live-dot ${phase === 'tracking' ? 'live' : ''}`} />
                  {preview ? 'Saved route' : phase === 'tracking' ? 'GPS tracking active' : currentPosition ? 'Last known location' : 'Location is off'}
                </div>
                <button className="follow-toggle" onClick={() => { setPreview(null); setFollowUser(preview ? true : !followUser); }}>{preview ? 'Close route' : followUser ? 'Following location' : 'Follow location'}</button>
              </div>
              <aside className="map-sidebar">
                {selectedTrail && !preview ? (
                  <>
                    <p className="eyebrow">Selected route</p>
                    <h2>{selectedTrail.name}</h2>
                    <p className="muted">{selectedTrail.nationalPark}</p>
                    <p>{selectedTrail.description}</p>
                    {selectedTrail.guide ? (
                      <div className="notice-box">
                        <strong>{trailSummary(selectedTrail)}</strong>
                        <span>Start: {selectedTrail.guide.start}</span>
                        <span>The map shows the area, not the route. Check directions and current conditions before setting out.</span>
                        <a className="text-button" href={selectedTrail.guide.url} target="_blank" rel="noopener noreferrer">
                          Open official walk guide{selectedTrail.guide.url.endsWith('.pdf') ? ' (PDF)' : ''} ↗
                        </a>
                      </div>
                    ) : (
                      <div className="notice-box"><strong>Route details being verified</strong><span>We won’t draw or describe a route until its geometry and trailhead have been checked.</span></div>
                    )}
                    {selectedTrail.localGuide && <AreaGuide guide={selectedTrail.localGuide} />}
                    {selectedTrail.pointsOfInterest?.length ? (
                      <div className="poi-list">
                        <p className="eyebrow">Verified nearby places</p>
                        {selectedTrail.pointsOfInterest.map((place) => (
                          <div key={place.id}><strong>{place.name}</strong><span>{place.category.replaceAll('_', ' ').toLowerCase()}</span></div>
                        ))}
                      </div>
                    ) : null}
                    <div className="review-section">
                      <p className="eyebrow">My notes on this device</p>
                      {notes.filter((note) => note.trailId === selectedTrail.id).map((note, index) => (
                        <article className="review-item" key={index}>
                          <strong>{'★'.repeat(note.rating)}</strong>
                          <p>{note.comment}</p>
                        </article>
                      ))}
                        <form className="review-form" onSubmit={submitReview}>
                          <label>Rating
                            <select value={reviewRating} onChange={(event) => setReviewRating(Number(event.target.value))}>
                              {[5, 4, 3, 2, 1].map((rating) => <option value={rating} key={rating}>{rating} stars</option>)}
                            </select>
                          </label>
                          <label>Your note<textarea value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={1000} required /></label>
                          <button className="button button-outline" type="submit" disabled={!reviewComment.trim()}>Save note</button>
                        </form>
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
                <RouteMap trail={selectedTrail} currentPosition={currentPosition} track={points} follow={followUser} walking={walking} heading={heading} />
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
                      <button className="button button-primary" onClick={saveWalk}>Save walk</button>
                      <button className="text-button" onClick={resetTracking}>Discard walk</button>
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
                    <button className="history-main" onClick={() => { setPreview(walk); setScreen('map'); }}>
                      <span className="history-route-mark">⌁</span>
                      <span><strong>{walk.name}</strong><small>{walk.trailName ?? 'Personal or imported track'} · {new Date(walk.completedAt).toLocaleDateString()}</small></span>
                    </button>
                    <div className="history-metrics"><span>{formatDistance(walk.distanceMeters)}</span><span>{formatDuration(walk.durationSeconds)}</span></div>
                    <div className="history-actions">
                      <button className="text-button" onClick={() => exportWalk(walk, 'gpx')}>GPX</button>
                      <button className="text-button" onClick={() => exportWalk(walk, 'geojson')}>GeoJSON</button>
                      <button className="text-button" onClick={() => void shareWalk(walk)}>Share</button>
                      <button className="text-button danger-text" onClick={() => deleteWalk(walk)}>Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state empty-history"><span aria-hidden="true">⌁</span><h2>Your next walk starts here.</h2><p>Start tracking a walk or import a GPX file. Walks stay in this browser. Export them before clearing site data.</p><button className="button button-primary" onClick={() => setScreen('track')}>Start a walk</button></div>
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
