import argon2 from 'argon2';
import connectPgSimple from 'connect-pg-simple';
import express, { type NextFunction, type Request, type Response } from 'express';
import session from 'express-session';
import { prisma } from './db.js';
import { calculateDistanceMeters, type TrackPoint } from '../shared/tracking.js';

const PgSession = connectPgSimple(session);
const app = express();
const DAY = 24 * 60 * 60 * 1000;
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}

app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production' && process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}
app.use((_, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Permissions-Policy', 'geolocation=(self)');
  next();
});
app.use(express.json({ limit: '3mb' }));
app.use((request, _response, next) => {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
    request.body = {};
  }
  next();
});
app.use(
  session({
    name: 'rw.sid',
    store: new PgSession({
      conString: process.env.DATABASE_URL,
      createTableIfMissing: true,
    }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * DAY,
    },
  }),
);

function requireSameOrigin(request: Request, response: Response, next: NextFunction) {
  const origin = request.get('origin');
  if (!origin) {
    next();
    return;
  }
  try {
    const expectedOrigin = `${request.protocol}://${request.get('host')}`;
    if (new URL(origin).origin !== expectedOrigin) {
      response.status(403).json({ error: 'Request origin is not allowed.' });
      return;
    }
  } catch {
    response.status(403).json({ error: 'Request origin is not allowed.' });
    return;
  }
  next();
}

function requireUser(request: Request, response: Response, next: NextFunction) {
  if (!request.session.userId) {
    response.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  next();
}

function cleanText(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim();
  return cleaned.length > 0 && cleaned.length <= maximum ? cleaned : null;
}

function routeParam(value: string | string[]): string {
  return Array.isArray(value) ? value[0] ?? '' : value;
}

function isTrackPoint(value: unknown): value is TrackPoint {
  if (typeof value !== 'object' || value === null) return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.latitude === 'number' &&
    Number.isFinite(point.latitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    typeof point.longitude === 'number' &&
    Number.isFinite(point.longitude) &&
    point.longitude >= -180 &&
    point.longitude <= 180 &&
    typeof point.recordedAt === 'string' &&
    Number.isFinite(Date.parse(point.recordedAt)) &&
    (point.accuracyMeters === undefined ||
      (typeof point.accuracyMeters === 'number' &&
        Number.isFinite(point.accuracyMeters) &&
        point.accuracyMeters >= 0))
  );
}

function serializeWalk<T extends {
  gpsPoints: Array<{
    latitude: number;
    longitude: number;
    accuracyMeters: number | null;
    recordedAt: Date;
  }>;
  trail?: { name: string } | null;
}>(walk: T) {
  const { gpsPoints, trail, ...sessionData } = walk;
  return {
    ...sessionData,
    trailName: trail?.name ?? null,
    points: gpsPoints.map((point) => ({
      latitude: point.latitude,
      longitude: point.longitude,
      accuracyMeters: point.accuracyMeters,
      recordedAt: point.recordedAt.toISOString(),
    })),
  };
}

app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));

app.get('/api/trails', async (request, response) => {
  const name = cleanText(request.query.name, 100);
  const nationalPark = cleanText(request.query.nationalPark, 100);
  const difficulty = cleanText(request.query.difficulty, 20)?.toUpperCase();
  const minimumDistance = Number(request.query.minimumDistance);
  const maximumDistance = Number(request.query.maximumDistance);
  const hasDistanceFilter =
    (Number.isFinite(minimumDistance) && minimumDistance > 0) ||
    (Number.isFinite(maximumDistance) && maximumDistance > 0);
  const trails = await prisma.trail.findMany({
    where: {
      ...(hasDistanceFilter ? { verifiedGeometryAt: { not: null } } : {}),
      ...(name ? { name: { contains: name, mode: 'insensitive' as const } } : {}),
      ...(nationalPark
        ? { nationalPark: { contains: nationalPark, mode: 'insensitive' as const } }
        : {}),
      ...(difficulty && ['EASY', 'MODERATE', 'HARD'].includes(difficulty)
        ? { difficulty: difficulty as 'EASY' | 'MODERATE' | 'HARD' }
        : {}),
      ...(Number.isFinite(minimumDistance) && minimumDistance > 0
        ? { distanceMeters: { gte: minimumDistance } }
        : {}),
      ...(Number.isFinite(maximumDistance) && maximumDistance > 0
        ? { distanceMeters: { lte: maximumDistance } }
        : {}),
    },
    orderBy: { name: 'asc' },
    take: 100,
  });
  response.json(trails);
});

app.get('/api/trails/:id', async (request, response) => {
  const trail = await prisma.trail.findUnique({
    where: { id: routeParam(request.params.id) },
    include: {
      pointsOfInterest: { where: { verifiedAt: { not: null } } },
      reviews: {
        include: { user: { select: { username: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      },
    },
  });
  if (!trail) {
    response.status(404).json({ error: 'Trail not found.' });
    return;
  }
  response.json(trail);
});

app.get('/api/auth/me', async (request, response) => {
  if (!request.session.userId) {
    response.json({ user: null });
    return;
  }
  const user = await prisma.user.findUnique({
    where: { id: request.session.userId },
    select: { id: true, username: true, firstName: true, surname: true, email: true },
  });
  if (!user) {
    request.session.destroy(() => undefined);
    response.json({ user: null });
    return;
  }
  response.json({ user });
});

app.post('/api/auth/register', requireSameOrigin, async (request, response) => {
  const username = cleanText(request.body.username, 30);
  const firstName = cleanText(request.body.firstName, 60);
  const surname = cleanText(request.body.surname, 60);
  const email = cleanText(request.body.email, 254)?.toLowerCase();
  const password = request.body.password;
  if (
    !username ||
    !/^[a-zA-Z0-9_-]{3,30}$/.test(username) ||
    !firstName ||
    !surname ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== 'string' ||
    password.length < 12 ||
    password.length > 256
  ) {
    response.status(400).json({ error: 'Check your details. Passwords must be at least 12 characters.' });
    return;
  }
  try {
    const user = await prisma.user.create({
      data: {
        username,
        firstName,
        surname,
        email,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      },
      select: { id: true, username: true, firstName: true, surname: true, email: true },
    });
    await new Promise<void>((resolve, reject) =>
      request.session.regenerate((error) => (error ? reject(error) : resolve())),
    );
    request.session.userId = user.id;
    await new Promise<void>((resolve, reject) =>
      request.session.save((error) => (error ? reject(error) : resolve())),
    );
    response.status(201).json({ user });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      response.status(409).json({ error: 'That email or username is already registered.' });
      return;
    }
    throw error;
  }
});

app.post('/api/auth/login', requireSameOrigin, async (request, response) => {
  const email = cleanText(request.body.email, 254)?.toLowerCase();
  const password = request.body.password;
  if (!email || typeof password !== 'string' || password.length > 256) {
    response.status(400).json({ error: 'Enter your email and password.' });
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await argon2.verify(user.passwordHash, password))) {
    response.status(401).json({ error: 'Email or password is incorrect.' });
    return;
  }
  await new Promise<void>((resolve, reject) =>
    request.session.regenerate((error) => (error ? reject(error) : resolve())),
  );
  request.session.userId = user.id;
  await new Promise<void>((resolve, reject) =>
    request.session.save((error) => (error ? reject(error) : resolve())),
  );
  response.json({
    user: {
      id: user.id,
      username: user.username,
      firstName: user.firstName,
      surname: user.surname,
      email: user.email,
    },
  });
});

app.post('/api/auth/logout', requireSameOrigin, requireUser, (request, response, next) => {
  request.session.destroy((error) => {
    if (error) return next(error);
    response.clearCookie('rw.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    response.status(204).end();
  });
});

app.patch('/api/auth/me', requireSameOrigin, requireUser, async (request, response) => {
  const firstName = cleanText(request.body.firstName, 60);
  const surname = cleanText(request.body.surname, 60);
  if (!firstName || !surname) {
    response.status(400).json({ error: 'First name and surname are required.' });
    return;
  }
  const user = await prisma.user.update({
    where: { id: request.session.userId },
    data: { firstName, surname },
    select: { id: true, username: true, firstName: true, surname: true, email: true },
  });
  response.json({ user });
});

app.put('/api/auth/password', requireSameOrigin, requireUser, async (request, response) => {
  const currentPassword = request.body.currentPassword;
  const newPassword = request.body.newPassword;
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    newPassword.length < 12 ||
    newPassword.length > 256
  ) {
    response.status(400).json({ error: 'Enter your current password and a new password of at least 12 characters.' });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: request.session.userId } });
  if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
    response.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await argon2.hash(newPassword, { type: argon2.argon2id }) },
  });
  response.status(204).end();
});

app.delete('/api/auth/me', requireSameOrigin, requireUser, async (request, response) => {
  await prisma.user.delete({ where: { id: request.session.userId } });
  request.session.destroy((error) => {
    if (error) {
      response.status(500).json({ error: 'Your account was deleted, but the session could not be cleared.' });
      return;
    }
    response.clearCookie('rw.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    response.status(204).end();
  });
});

app.get('/api/favourites', requireUser, async (request, response) => {
  const favourites = await prisma.favourite.findMany({
    where: { userId: request.session.userId },
    include: { trail: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  response.json(favourites);
});

app.put('/api/favourites/:trailId', requireSameOrigin, requireUser, async (request, response) => {
  const trailId = routeParam(request.params.trailId);
  if (!(await prisma.trail.findUnique({ where: { id: trailId }, select: { id: true } }))) {
    response.status(404).json({ error: 'Trail not found.' });
    return;
  }
  await prisma.favourite.upsert({
    where: { userId_trailId: { userId: request.session.userId!, trailId } },
    update: {},
    create: { userId: request.session.userId!, trailId },
  });
  response.status(204).end();
});

app.delete('/api/favourites/:trailId', requireSameOrigin, requireUser, async (request, response) => {
  const trailId = routeParam(request.params.trailId);
  await prisma.favourite.deleteMany({
    where: { userId: request.session.userId, trailId },
  });
  response.status(204).end();
});

app.get('/api/trails/:id/reviews', async (request, response) => {
  const trailId = routeParam(request.params.id);
  const reviews = await prisma.review.findMany({
    where: { trailId },
    include: { user: { select: { username: true } } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  response.json(reviews);
});

app.post('/api/trails/:id/reviews', requireSameOrigin, requireUser, async (request, response) => {
  const trailId = routeParam(request.params.id);
  const rating = request.body.rating;
  const comment = cleanText(request.body.comment, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment) {
    response.status(400).json({ error: 'A rating from 1 to 5 and a comment are required.' });
    return;
  }
  if (!(await prisma.trail.findUnique({ where: { id: trailId }, select: { id: true } }))) {
    response.status(404).json({ error: 'Trail not found.' });
    return;
  }
  const review = await prisma.review.upsert({
    where: { trailId_userId: { trailId, userId: request.session.userId! } },
    update: { rating, comment, createdAt: new Date() },
    create: { trailId, userId: request.session.userId!, rating, comment },
    include: { user: { select: { username: true } } },
  });
  response.status(201).json(review);
});

app.get('/api/walks', requireUser, async (request, response) => {
  const walks = await prisma.walkSession.findMany({
    where: { userId: request.session.userId },
    include: {
      gpsPoints: { orderBy: { recordedAt: 'asc' } },
      trail: { select: { id: true, name: true } },
    },
    orderBy: { completedAt: 'desc' },
    take: 100,
  });
  response.json(walks.map(serializeWalk));
});

app.post('/api/walks', requireSameOrigin, requireUser, async (request, response) => {
  const clientId = cleanText(request.body.clientId, 100);
  const name = cleanText(request.body.name, 100);
  const durationSeconds = request.body.durationSeconds;
  const trailId = request.body.trailId === null ? null : cleanText(request.body.trailId, 100);
  const points = request.body.points;
  if (
    !clientId ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(clientId) ||
    !name ||
    !Number.isInteger(durationSeconds) ||
    durationSeconds < 0 ||
    durationSeconds > 60 * 60 * 24 * 30 ||
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 10000 ||
    !points.every(isTrackPoint)
  ) {
    response.status(400).json({ error: 'The walk details or GPS track are invalid.' });
    return;
  }
  const userId = request.session.userId!;
  const existingWalk = await prisma.walkSession.findUnique({
    where: { id: clientId },
    include: {
      gpsPoints: { orderBy: { recordedAt: 'asc' } },
      trail: { select: { name: true } },
    },
  });
  if (existingWalk) {
    if (existingWalk.userId !== userId) {
      response.status(409).json({ error: 'That walk identifier is already in use.' });
      return;
    }
    response.json(serializeWalk(existingWalk));
    return;
  }
  if (trailId && !(await prisma.trail.findUnique({ where: { id: trailId }, select: { id: true } }))) {
    response.status(400).json({ error: 'The selected trail was not found.' });
    return;
  }
  const distanceMeters = calculateDistanceMeters(points);
  if (!Number.isFinite(distanceMeters) || distanceMeters > 10_000_000) {
    response.status(400).json({ error: 'The GPS track is outside the supported distance.' });
    return;
  }
  try {
    const walk = await prisma.walkSession.create({
      data: {
        id: clientId,
        userId,
        trailId,
        name,
        distanceMeters,
        durationSeconds,
        averageSpeedMps: durationSeconds > 0 ? distanceMeters / durationSeconds : 0,
        gpsPoints: {
          create: points.map((point) => ({
            latitude: point.latitude,
            longitude: point.longitude,
            accuracyMeters: point.accuracyMeters,
            recordedAt: new Date(point.recordedAt),
          })),
        },
      },
      include: {
        gpsPoints: { orderBy: { recordedAt: 'asc' } },
        trail: { select: { name: true } },
      },
    });
    response.status(201).json(serializeWalk(walk));
  } catch (error) {
    const retry = await prisma.walkSession.findUnique({
      where: { id: clientId },
      include: {
        gpsPoints: { orderBy: { recordedAt: 'asc' } },
        trail: { select: { name: true } },
      },
    });
    if (retry?.userId === userId) {
      response.json(serializeWalk(retry));
      return;
    }
    throw error;
  }
});

app.delete('/api/walks/:id', requireSameOrigin, requireUser, async (request, response) => {
  const walkId = routeParam(request.params.id);
  const result = await prisma.walkSession.deleteMany({
    where: { id: walkId, userId: request.session.userId },
  });
  if (result.count === 0) {
    response.status(404).json({ error: 'Walk not found.' });
    return;
  }
  response.status(204).end();
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  if (response.headersSent) return;
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = Number(error.status);
    if (status === 400) {
      response.status(400).json({ error: 'Request body must contain valid JSON.' });
      return;
    }
    if (status === 413) {
      response.status(413).json({ error: 'Request body is too large.' });
      return;
    }
  }
  console.error(error);
  response.status(500).json({ error: 'Something went wrong. Please try again.' });
});

export default app;
