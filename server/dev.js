// Server lokal: menjalankan API Express di port API_PORT (default 3001).
// Saat `npm run dev`, Vite (port 5173) meneruskan /api ke sini.
// Saat `npm start` setelah `npm run build`, server ini juga menyajikan folder dist/.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import app from './app.js';

const port = Number(process.env.API_PORT || process.env.PORT || 3001);
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

if (process.env.npm_lifecycle_event === 'start' && existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(port, () => {
  console.log(`API Travel Yuk berjalan di http://localhost:${port}/api`);
});
