# Rambling Walker

Rambling Walker is a modern reimplementation of the 2013 walking application originally created by **Daniel John Thorne**. It keeps the original purpose—finding walks and recording GPS tracks—while rebuilding the experience for modern mobile and desktop browsers.

## Features

- Mobile-first trail discovery with name, area, distance, and difficulty filters.
- Leaflet maps using OpenStreetMap tiles, current-location controls, verified POI markers, and recorded-track overlays.
- Consent-based GPS recording with pause, resume, finish, distance, elapsed time, speed, accuracy, and coordinate readouts.
- Walk history stored on the device; signed-in users can save tracks to PostgreSQL, sync pending walks, delete their own records, and export GPX or GeoJSON.
- GPX import, browser-installable PWA shell, dark mode, and local recovery of an interrupted recording.
- Argon2id password hashing, PostgreSQL-backed sessions, private walk endpoints, account profile/password changes, account deletion, trail reviews, and favourites.
- The example trails (Pen-y-Fan, Constitution Hill, and Ullswater) are listed as **awaiting verified route data**. No route geometry, trailhead coordinates, or POIs are fabricated.

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Leaflet / React Leaflet
- **API:** Node.js, TypeScript, Express
- **Database:** PostgreSQL, Prisma ORM
- **Authentication:** Express sessions stored in PostgreSQL; Argon2id password hashes
- **Tests:** Vitest

## Requirements

- Node.js 24 or another version supported by the installed Vite and Prisma packages.
- PostgreSQL 14 or newer.

## Install and configure

```sh
npm ci
cp .env.example .env
```

Edit `.env` and set `DATABASE_URL` to your PostgreSQL connection string and `SESSION_SECRET` to a random value of at least 32 characters. For example, generate a session secret with:

```sh
openssl rand -base64 48
```

The database URL in `.env.example` is a local-development example; adjust the host, user, password, and database name to match your PostgreSQL setup. Do not commit `.env`.

Create the database, apply migrations, and seed the example trail records:

```sh
npm run db:generate
npm run db:migrate
npm run db:seed
```

The seed contains only trail names and areas. Geometry and trailhead details stay empty until verified source data is added.

## Development

Run the API and frontend in separate terminals:

```sh
npm run dev:api
npm run dev
```

Vite serves the frontend at `http://localhost:5173` and proxies `/api` requests to the API at `http://localhost:3000`. GPS access requires a secure context; browsers generally allow `localhost` during development and require HTTPS when deployed.

## Tests and builds

```sh
npm test
npm run build
npm run build:api
npm audit
```

`npm run build` type-checks and builds the frontend into `dist/`. `npm run build:api` compiles the API into `dist-server/`. The API build and Prisma client generation do not require a live database connection, but Prisma commands require `DATABASE_URL` to be set.

## Deployment

1. Provision PostgreSQL and configure `DATABASE_URL`, a unique `SESSION_SECRET`, `NODE_ENV=production`, and `PORT`.
2. Run `npm ci`, `npm run db:generate`, `npm run db:deploy`, `npm run db:seed`, `npm run build`, and `npm run build:api`.
3. Serve `dist/` from a static host and run the API with `npm start`. Configure the static host to proxy `/api` to the API origin, or serve both from the same origin.
4. Terminate TLS at the public edge. If the API is behind a trusted TLS-terminating reverse proxy, set `TRUST_PROXY=true` so secure session cookies and origin checks use the public protocol. Do not enable this unless the service is actually behind a trusted proxy.
5. Configure a real email delivery and token-verification flow before offering password recovery; this repository does not yet send password-reset emails.

The OpenStreetMap standard tile service requires internet access and appropriate attribution. Respect its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/); use a suitable tile provider for production traffic. The PWA caches the application shell and local walk data, not map tiles. Browsers cannot guarantee background GPS tracking after the app is closed, suspended, or loses permission. A recorded track can be interrupted; the app offers a local recovery checkpoint, but users should keep the app open while tracking.

Maps and GPS can be inaccurate and are not a substitute for appropriate navigation equipment, weather preparation, or local safety advice. Location is requested only after the user starts tracking or explicitly asks for a one-time map location fix. Active walk checkpoints and anonymous saved walks are stored in that browser's local storage; signed-in walk records are stored in PostgreSQL and are accessible only to their owner.

## GitHub Actions

The CI workflow installs the lockfile dependencies and runs Prisma client generation, frontend and API builds, tests, and an npm security audit on pushes and pull requests.
