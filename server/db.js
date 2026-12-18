import mysql from 'mysql2/promise';

// Satu pool per instance. Di Vercel, instance fungsi dipakai ulang selama "hangat",
// jadi pool disimpan di globalThis agar tidak membuka koneksi baru di setiap request.
function createPool() {
  const ssl = process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined;
  const common = {
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_POOL_SIZE || 5),
    maxIdle: 2,
    idleTimeout: 30000,
    enableKeepAlive: true,
    dateStrings: true,
    decimalNumbers: true,
    multipleStatements: false,
    ssl,
  };
  if (process.env.DATABASE_URL) {
    return mysql.createPool({ uri: process.env.DATABASE_URL, ...common });
  }
  return mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'travel_yuk',
    ...common,
  });
}

export function getPool() {
  if (!globalThis.__travelYukPool) globalThis.__travelYukPool = createPool();
  return globalThis.__travelYukPool;
}

export async function query(sql, params = []) {
  const [rows] = await getPool().query(sql, params);
  return rows;
}

export async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

// Bentuk yang sama dengan objek transaksi di bawah, untuk fungsi yang menerima keduanya.
export const poolDb = { q: query, one };

// Jalankan fn di dalam transaksi. fn menerima koneksi dengan helper q() dan one().
export async function tx(fn) {
  const conn = await getPool().getConnection();
  const q = async (sql, params = []) => (await conn.query(sql, params))[0];
  const first = async (sql, params = []) => (await q(sql, params))[0] || null;
  try {
    await conn.beginTransaction();
    const result = await fn({ q, one: first });
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}
