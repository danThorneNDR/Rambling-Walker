import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
const routes = [
    {
        name: 'Pen-y-Fan',
        nationalPark: 'Bannau Brycheiniog (Brecon Beacons)',
        description: 'Route geometry and trailhead details are awaiting verified data.',
    },
    {
        name: 'Constitution Hill',
        nationalPark: 'Ceredigion',
        description: 'Route geometry and trailhead details are awaiting verified data.',
    },
    {
        name: 'Ullswater',
        nationalPark: 'Lake District',
        description: 'Route geometry and trailhead details are awaiting verified data.',
    },
];
try {
    for (const route of routes) {
        await prisma.trail.upsert({
            where: { id: route.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-') },
            update: {},
            create: {
                id: route.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-'),
                ...route,
            },
        });
    }
}
finally {
    await prisma.$disconnect();
}
