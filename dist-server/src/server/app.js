import argon2 from 'argon2';
import connectPgSimple from 'connect-pg-simple';
import express from 'express';
import session from 'express-session';
import { prisma } from './db.js';
import { calculateDistanceMeters } from '../shared/tracking.js';
const PgSession = connectPgSimple(session);
const app = express();
const DAY = 24 * 60 * 60 * 1000;
app.disable('x-powered-by');
app.use((_, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Permissions-Policy', 'geolocation=(self)');
    next();
});
app.use(express.json({ limit: '3mb' }));
app.use(session({
    name: 'rw.sid',
    store: new PgSession({
        conString: process.env.DATABASE_URL,
        createTableIfMissing: true,
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 7 * DAY,
    },
}));
function requireSameOrigin(request, response, next) {
    const origin = request.get('origin');
    if (origin && new URL(origin).host !== request.get('host')) {
        response.status(403).json({ error: 'Request origin is not allowed.' });
        return;
    }
    next();
}
function requireUser(request, response, next) {
    if (!request.session.userId) {
        response.status(401).json({ error: 'Please sign in to continue.' });
        return;
    }
    next();
}
function cleanText(value, maximum) {
    if (typeof value !== 'string')
        return null;
    const cleaned = value.trim();
    return cleaned.length > 0 && cleaned.length <= maximum ? cleaned : null;
}
function isTrackPoint(value) {
    if (typeof value !== 'object' || value === null)
        return false;
    const point = value;
    return (typeof point.latitude === 'number' &&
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
                point.accuracyMeters >= 0)));
}
app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
app.get('/api/trails', async (request, response) => {
    const name = cleanText(request.query.name, 100);
    const nationalPark = cleanText(request.query.nationalPark, 100);
    const difficulty = cleanText(request.query.difficulty, 20)?.toUpperCase();
    const minimumDistance = Number(request.query.minimumDistance);
    const maximumDistance = Number(request.query.maximumDistance);
    const trails = await prisma.trail.findMany({
        where: {
            ...(name ? { name: { contains: name, mode: 'insensitive' } } : {}),
            ...(nationalPark
                ? { nationalPark: { contains: nationalPark, mode: 'insensitive' } }
                : {}),
            ...(difficulty && ['EASY', 'MODERATE', 'HARD'].includes(difficulty)
                ? { difficulty: difficulty }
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
        where: { id: request.params.id },
        include: { pointsOfInterest: { where: { verifiedAt: { not: null } } } },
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
    if (!username ||
        !/^[a-zA-Z0-9_-]{3,30}$/.test(username) ||
        !firstName ||
        !surname ||
        !email ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof password !== 'string' ||
        password.length < 12 ||
        password.length > 256) {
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
        await new Promise((resolve, reject) => request.session.regenerate((error) => (error ? reject(error) : resolve())));
        request.session.userId = user.id;
        await new Promise((resolve, reject) => request.session.save((error) => (error ? reject(error) : resolve())));
        response.status(201).json({ user });
    }
    catch (error) {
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
    await new Promise((resolve, reject) => request.session.regenerate((error) => (error ? reject(error) : resolve())));
    request.session.userId = user.id;
    await new Promise((resolve, reject) => request.session.save((error) => (error ? reject(error) : resolve())));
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
        if (error)
            return next(error);
        response.clearCookie('rw.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
        response.status(204).end();
    });
});
app.delete('/api/auth/me', requireSameOrigin, requireUser, async (request, response) => {
    await prisma.user.delete({ where: { id: request.session.userId } });
    request.session.destroy(() => undefined);
    response.status(204).end();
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
    response.json(walks);
});
app.post('/api/walks', requireSameOrigin, requireUser, async (request, response) => {
    const name = cleanText(request.body.name, 100);
    const durationSeconds = request.body.durationSeconds;
    const trailId = request.body.trailId === null ? null : cleanText(request.body.trailId, 100);
    const points = request.body.points;
    if (!name ||
        !Number.isInteger(durationSeconds) ||
        durationSeconds < 0 ||
        durationSeconds > 60 * 60 * 24 * 30 ||
        !Array.isArray(points) ||
        points.length < 2 ||
        points.length > 10000 ||
        !points.every(isTrackPoint)) {
        response.status(400).json({ error: 'The walk details or GPS track are invalid.' });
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
    const walk = await prisma.walkSession.create({
        data: {
            userId: request.session.userId,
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
        include: { gpsPoints: { orderBy: { recordedAt: 'asc' } } },
    });
    response.status(201).json(walk);
});
app.delete('/api/walks/:id', requireSameOrigin, requireUser, async (request, response) => {
    const walkId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
    const result = await prisma.walkSession.deleteMany({
        where: { id: walkId, userId: request.session.userId },
    });
    if (result.count === 0) {
        response.status(404).json({ error: 'Walk not found.' });
        return;
    }
    response.status(204).end();
});
app.use((error, _request, response, _next) => {
    console.error(error);
    if (response.headersSent)
        return;
    response.status(500).json({ error: 'Something went wrong. Please try again.' });
});
export default app;
