CREATE SCHEMA IF NOT EXISTS "public";

CREATE TYPE "Difficulty" AS ENUM ('EASY', 'MODERATE', 'HARD');
CREATE TYPE "PoiCategory" AS ENUM ('CAR_PARK', 'CAFE', 'ACCOMMODATION', 'VIEWPOINT', 'VISITOR_CENTRE', 'TOILET', 'OTHER');

CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "surname" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Trail" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nationalPark" TEXT NOT NULL,
    "startLatitude" DOUBLE PRECISION,
    "startLongitude" DOUBLE PRECISION,
    "routeGeometry" JSONB,
    "distanceMeters" DOUBLE PRECISION,
    "estimatedMinutes" INTEGER,
    "description" TEXT NOT NULL,
    "difficulty" "Difficulty",
    "verifiedGeometryAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Trail_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WalkSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "trailId" TEXT,
    "name" TEXT NOT NULL,
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "averageSpeedMps" DOUBLE PRECISION NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalkSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GPSPoint" (
    "id" TEXT NOT NULL,
    "walkSessionId" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "accuracyMeters" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GPSPoint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PointOfInterest" (
    "id" TEXT NOT NULL,
    "trailId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "PoiCategory" NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "websiteUrl" TEXT,
    "verifiedAt" TIMESTAMP(3),
    CONSTRAINT "PointOfInterest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "trailId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Favourite" (
    "userId" TEXT NOT NULL,
    "trailId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Favourite_pkey" PRIMARY KEY ("userId", "trailId")
);

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "Trail_name_idx" ON "Trail"("name");
CREATE INDEX "Trail_nationalPark_idx" ON "Trail"("nationalPark");
CREATE INDEX "Trail_difficulty_idx" ON "Trail"("difficulty");
CREATE INDEX "WalkSession_userId_completedAt_idx" ON "WalkSession"("userId", "completedAt");
CREATE INDEX "GPSPoint_walkSessionId_recordedAt_idx" ON "GPSPoint"("walkSessionId", "recordedAt");
CREATE INDEX "PointOfInterest_trailId_verifiedAt_idx" ON "PointOfInterest"("trailId", "verifiedAt");
CREATE UNIQUE INDEX "Review_trailId_userId_key" ON "Review"("trailId", "userId");

ALTER TABLE "WalkSession" ADD CONSTRAINT "WalkSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalkSession" ADD CONSTRAINT "WalkSession_trailId_fkey" FOREIGN KEY ("trailId") REFERENCES "Trail"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GPSPoint" ADD CONSTRAINT "GPSPoint_walkSessionId_fkey" FOREIGN KEY ("walkSessionId") REFERENCES "WalkSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PointOfInterest" ADD CONSTRAINT "PointOfInterest_trailId_fkey" FOREIGN KEY ("trailId") REFERENCES "Trail"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_trailId_fkey" FOREIGN KEY ("trailId") REFERENCES "Trail"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Favourite" ADD CONSTRAINT "Favourite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Favourite" ADD CONSTRAINT "Favourite_trailId_fkey" FOREIGN KEY ("trailId") REFERENCES "Trail"("id") ON DELETE CASCADE ON UPDATE CASCADE;
