import 'dotenv/config';
import app from './app.js';
import { prisma } from './db.js';

const port = Number(process.env.PORT ?? 3000);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured.');
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}

const server = app.listen(port, () => {
  console.log(`Rambling Walker API listening on port ${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}
