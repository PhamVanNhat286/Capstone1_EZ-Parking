import { createApp } from './app';
import { cfg } from './config/env';
import { pool } from './db/pool';

const port = Number(process.env.PORT || cfg.ADMIN_PORT || cfg.BACKEND_PORT || 8000);
const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const app = createApp();

export const server = app.listen(port, host, () => {
  console.log(`[EZ-Space Admin Backend] Node.js + Express đang chạy tại http://${host}:${port}/`);
});

process.on('SIGINT', () => {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
});

process.on('SIGTERM', () => {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
});

