import { MINIMARKET_FEE } from '../../shared/seats.js';

export const PAYMENT_METHODS = {
  BCA_VA: { group: 'va', label: 'BCA Virtual Account', short: 'BCA', prefix: '8077' },
  BRI_VA: { group: 'va', label: 'BRIVA', short: 'BRI', prefix: '88810' },
  MANDIRI_VA: { group: 'va', label: 'Mandiri Virtual Account', short: 'MDR', prefix: '89022' },
  BNI_VA: { group: 'va', label: 'BNI Virtual Account', short: 'BNI', prefix: '8241' },
  QRIS: { group: 'qris', label: 'QRIS', short: 'QRIS' },
  GOPAY: { group: 'ewallet', label: 'GoPay', short: 'GOPAY' },
  OVO: { group: 'ewallet', label: 'OVO', short: 'OVO' },
  DANA: { group: 'ewallet', label: 'DANA', short: 'DANA' },
  ALFAMART: { group: 'minimarket', label: 'Alfamart / Alfamidi', short: 'ALFA' },
  INDOMARET: { group: 'minimarket', label: 'Indomaret', short: 'INDO' },
  // Hanya dipakai operator saat menerima uang tunai di loket; tidak ditawarkan ke pelanggan.
  TUNAI: { group: 'loket', label: 'Tunai di loket', short: 'TUNAI' },
};

export const CUSTOMER_PAYMENT_GROUPS = ['va', 'qris', 'ewallet', 'minimarket'];

export function paymentFee(method) {
  return PAYMENT_METHODS[method]?.group === 'minimarket' ? MINIMARKET_FEE : 0;
}

// Nomor pembayaran yang ditampilkan ke pelanggan. Untuk VA dipakai nomor HP pemesan
// (seperti di desain: 8077 + 0812 7788 4521). Untuk metode lain dibuat dari kode booking.
export function paymentRef(method, bookingCode, phone) {
  const m = PAYMENT_METHODS[method];
  if (!m) return null;
  const digits = String(phone || '').replace(/\D/g, '').replace(/^62/, '0');
  const fromCode = bookingCode.replace(/[^A-Z0-9]/g, '');
  if (m.group === 'va') return `${m.prefix}${digits.slice(-12)}`;
  if (m.group === 'minimarket') return `TY${fromCode.slice(-5)}${digits.slice(-4)}`;
  return `${m.short}-${fromCode}`;
}
