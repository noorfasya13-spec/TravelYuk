import jwt from 'jsonwebtoken';
import { HttpError, secret } from '../../http.js';
import { one } from '../../db.js';

export async function requireAdmin(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Silakan masuk terlebih dahulu.');
    let payload;
    try {
      payload = jwt.verify(token, secret());
    } catch {
      throw new HttpError(401, 'Sesi berakhir. Silakan masuk lagi.');
    }
    const admin = await one('SELECT id, email, name, city_code FROM admins WHERE id = ?', [payload.sub]);
    if (!admin) throw new HttpError(401, 'Akun tidak ditemukan.');
    req.admin = admin;
    next();
  } catch (err) {
    next(err);
  }
}

// Kota asal yang sedang dilihat. Default: kota agen operator; "ALL" = semua kota.
export function originOf(req) {
  const o = String(req.query.origin || req.body?.origin || '').toUpperCase();
  if (o === 'ALL') return null;
  if (/^[A-Z]{3}$/.test(o)) return o;
  return req.admin.city_code || null;
}

export const ORIGIN_SQL = '(? IS NULL OR r.origin = ?)';

export function csv(rows, columns) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => esc(c[0])).join(',');
  const body = rows.map((r) => columns.map((c) => esc(typeof c[1] === 'function' ? c[1](r) : r[c[1]])).join(','));
  return `﻿${[head, ...body].join('\r\n')}`;
}
