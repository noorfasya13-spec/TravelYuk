// Data awal Travel Yuk. Harga dalam rupiah, durasi dalam menit.
// Angka diselaraskan dengan desain Figma (Rute & Harga, Kelas, Tarif paket).

export const CITIES = [
  ['PKU', 'Pekanbaru', 'Terminal BRPS Pekanbaru', 'Sumatra'],
  ['PDG', 'Padang', 'Loket Padang, Jl. Khatib Sulaiman', 'Sumatra'],
  ['BKT', 'Bukittinggi', 'Terminal Aur Kuning', 'Sumatra'],
  ['MDN', 'Medan', 'Terminal Amplas', 'Sumatra'],
  ['JMB', 'Jambi', 'Terminal Alam Barajo', 'Sumatra'],
  ['PLM', 'Palembang', 'Terminal Alang-Alang Lebar', 'Sumatra'],
  ['DUM', 'Dumai', 'Terminal Dumai', 'Sumatra'],
  ['JKT', 'Jakarta', 'Terminal Pulo Gebang', 'Jawa'],
  ['BDG', 'Bandung', 'Terminal Leuwipanjang', 'Jawa'],
  ['YOG', 'Yogyakarta', 'Terminal Giwangan', 'Jawa'],
  ['SMG', 'Semarang', 'Terminal Mangkang', 'Jawa'],
  ['SBY', 'Surabaya', 'Terminal Purabaya', 'Jawa'],
  ['MLG', 'Malang', 'Terminal Arjosari', 'Jawa'],
  ['DPS', 'Denpasar', 'Terminal Mengwi', 'Bali'],
];

export const CLASSES = [
  ['EKO', 'Ekonomi', '2–3', 45, 'Reclining 120°', null, null, 'AC, USB, bagasi 20 kg', 1],
  ['EKS', 'Eksekutif', '2–2', 32, 'Reclining 135°', 'Legrest', null, 'AC, USB, toilet', 2],
  ['SUP', 'Super Eksekutif', '2–1', 21, 'Reclining 150°', 'Legrest + footrest', '1× di rumah makan', 'Selimut, bantal, toilet', 3],
  ['SLP', 'Sleeper', '1–1 (kasur)', 22, 'Kasur datar 180 cm', null, '2× di rumah makan', 'Tirai privat, lampu baca, toilet', 4],
];

// [asal, tujuan, km, menit, status, urutan unggulan, {harga per kelas}, [[jam, kelas], ...]]
export const ROUTES = [
  ['PKU', 'PDG', 312, 420, 'aktif', 4, { EKO: 160000, EKS: 230000, SUP: 305000, SLP: 400000 },
    [['07:00', 'EKO'], ['08:30', 'EKS'], ['11:00', 'EKO'], ['13:30', 'EKS'], ['19:00', 'SUP'], ['21:30', 'SLP'], ['22:00', 'EKO']]],
  ['PKU', 'BKT', 220, 300, 'aktif', null, { EKO: 120000, EKS: 175000 },
    [['06:00', 'EKO'], ['09:00', 'EKS'], ['14:00', 'EKO'], ['20:00', 'EKS']]],
  ['PKU', 'MDN', 640, 660, 'aktif', null, { EKO: 330000, EKS: 480000, SUP: 625000, SLP: 825000 },
    [['09:00', 'SUP'], ['19:00', 'EKO'], ['22:00', 'EKS']]],
  ['PKU', 'JMB', 470, 540, 'aktif', null, { EKO: 240000, EKS: 350000, SUP: 455000 },
    [['08:00', 'EKS'], ['15:00', 'EKO'], ['20:00', 'SUP']]],
  ['PKU', 'PLM', 760, 840, 'aktif', null, { EKO: 295000, EKS: 430000, SUP: 560000, SLP: 740000 },
    [['10:00', 'EKS'], ['18:00', 'SLP']]],
  ['PKU', 'JKT', 1330, 1680, 'ditinjau', null, { EKO: 480000, EKS: 695000, SUP: 910000, SLP: 1200000 },
    [['12:00', 'SUP']]],
  ['PKU', 'DUM', 190, 240, 'nonaktif', null, { EKO: 95000 }, []],
  ['PDG', 'PKU', 312, 420, 'aktif', null, { EKO: 160000, EKS: 230000, SUP: 305000, SLP: 400000 },
    [['07:00', 'EKO'], ['08:30', 'EKS'], ['20:00', 'SLP']]],
  ['MDN', 'PKU', 640, 660, 'aktif', 5, { EKO: 330000, EKS: 480000, SUP: 625000, SLP: 825000 },
    [['13:30', 'EKO'], ['20:00', 'EKS']]],
  ['JKT', 'BDG', 150, 180, 'aktif', 1, { EKO: 95000, EKS: 135000 },
    [['07:00', 'EKO'], ['10:00', 'EKS'], ['15:00', 'EKO']]],
  ['JKT', 'YOG', 560, 540, 'aktif', 2, { EKO: 285000, EKS: 350000, SUP: 430000 },
    [['19:00', 'EKO'], ['20:00', 'EKS']]],
  ['SBY', 'DPS', 420, 660, 'aktif', 3, { EKO: 340000, EKS: 410000, SLP: 520000 },
    [['19:00', 'EKO'], ['20:30', 'SLP']]],
  ['SMG', 'SBY', 350, 360, 'aktif', 6, { EKO: 140000, EKS: 190000 },
    [['07:00', 'EKO']]],
  ['JKT', 'SBY', 780, 720, 'aktif', null, { EKO: 320000, EKS: 400000, SUP: 495000, SLP: 650000 },
    [['18:00', 'EKS']]],
  ['SBY', 'MLG', 95, 120, 'aktif', null, { EKO: 85000 },
    [['08:00', 'EKO']]],
];

export const PLATE_PREFIX = { PKU: 'BM', PDG: 'BA', MDN: 'BK', JKT: 'B', SBY: 'L', SMG: 'H' };

export const DRIVERS = [
  'Syafrizal', 'Joni', 'Doni Kurniawan', 'Arman Syah', 'Hasan', 'Rudi', 'Iwan', 'Dedi', 'Yusuf', 'Andre',
  'Zulkifli', 'Hendri', 'Rizal', 'Eko', 'Fadli', 'Ujang', 'Bambang', 'Teguh', 'Made Sudarsana', 'Agus',
  'Slamet', 'Wawan', 'Irfan', 'Sutrisno', 'Herman', 'Roni', 'Taufik', 'Budi', 'Asep', 'Gusti Ngurah',
];

export const PARCEL_RATES = [
  [5, 25000, 40000],
  [10, 45000, 72000],
  [20, 80000, 128000],
  [30, 115000, 184000],
];

export const SEASONS = [
  // [nama, mulai, selesai, hari (0=Minggu), kelas, persen, aktif]
  ['Libur Natal & Tahun Baru', '2026-12-20', '2027-01-04', null, null, 20, 1],
  ['Promo Selasa Hemat', null, null, 2, 'EKO', -10, 1],
  ['Lebaran 2027', '2027-03-07', '2027-03-21', null, null, 35, 0],
];

// [nama, nomor WA, email, catatan]
export const CUSTOMERS = [
  ['Dewi Lestari', '+62 812 7788 4521', 'dewi.lestari@email.com', 'Sering kirim paket oleh-oleh ke Padang. Minta kursi dekat jendela.'],
  ['Nur Aisyah', '+62 811 7590 6620', 'nur.aisyah@email.com', null],
  ['Rahmat Hidayat', '+62 813 6501 2278', 'rahmat.h@email.com', null],
  ['Mega Sari', '+62 813 7266 5531', 'megasari@email.com', null],
  ['Hendra Gunawan', '+62 822 8711 4456', 'hendra.gunawan@email.com', null],
  ['Yulia Putri', '+62 812 6833 9014', 'yulia.putri@email.com', null],
  ['Sari Wulandari', '+62 852 6120 3345', 'sari.w@email.com', null],
  ['Fajar Ramadhan', '+62 853 6411 0087', 'fajar.r@email.com', null],
  ['Andi Saputra', '+62 821 7044 1902', 'andi.saputra@email.com', null],
  ['Bayu Pratama', '+62 852 7180 2264', 'bayu.pratama@email.com', null],
  ['Nadia Rahma', '+62 812 7610 2201', 'nadia.rahma@email.com', null],
  ['Bagus Wicaksono', '+62 856 4410 8823', 'bagus.w@email.com', null],
  ['Rizal Fahmi', '+62 813 6390 1172', 'rizal.fahmi@email.com', null],
  ['Putri Anggraini', '+62 812 6655 3091', 'putri.ang@email.com', null],
  ['Agus Salim', '+62 821 6012 7745', 'agus.salim@email.com', null],
  ['Siti Rahmawati', '+62 852 6377 1290', 'siti.rahma@email.com', null],
  ['Ilham Maulana', '+62 811 7623 4410', 'ilham.m@email.com', null],
  ['Rina Marlina', '+62 813 7799 0213', 'rina.marlina@email.com', null],
  ['Taufik Hidayat', '+62 822 6870 3341', 'taufik.h@email.com', null],
  ['Lusi Oktaviani', '+62 853 7255 6612', 'lusi.okt@email.com', null],
  ['Dimas Prasetyo', '+62 812 1903 4478', 'dimas.p@email.com', null],
  ['Ayu Kartika', '+62 813 2288 7720', 'ayu.kartika@email.com', null],
  ['Reza Pahlevi', '+62 821 3341 9902', 'reza.p@email.com', null],
  ['Wulan Sari', '+62 857 3312 8864', 'wulan.sari@email.com', null],
  ['Kadek Ariana', '+62 819 3654 2201', 'kadek.ari@email.com', null],
  ['Fitri Handayani', '+62 852 7741 0954', 'fitri.h@email.com', null],
  ['Yoga Permana', '+62 812 8890 1123', 'yoga.permana@email.com', null],
  ['Lina Marpaung', '+62 813 6201 7789', 'lina.marpaung@email.com', null],
  ['Joko Susilo', '+62 856 4701 2290', 'joko.susilo@email.com', null],
  ['Novi Indriani', '+62 811 6604 3378', 'novi.ind@email.com', null],
];

export const EXTRA_PASSENGERS = [
  'Ahmad Fauzi', 'Ratna Dewi', 'Kevin Saputra', 'Intan Permata', 'Galih Pratama', 'Sinta Maharani', 'Arif Rahman',
  'Melati Putri', 'Yoga Aditya', 'Citra Lestari', 'Hadi Wijaya', 'Laras Ayu', 'Bima Sakti', 'Dina Mariana',
  'Fikri Hasan', 'Tari Wulandari', 'Rudi Hartono', 'Anisa Fitri', 'Surya Darma', 'Vina Oktavia',
];

export const PARCEL_PARTIES = [
  ['Toko Kue Rina', 'Bu Marlina'], ['CV Sawit Makmur', 'Pak Darwis'], ['Andi Pratama', 'Siska'],
  ['Batik Melayu Riau', 'Galeri Nusa'], ['Rahmi', 'Fauzan'], ['Elektronik Jaya', 'Servis Prima'],
  ['Dewi Lestari', 'Ibu Ros'], ['Apotek Sehat', 'Klinik Pratama'], ['Bengkel Maju', 'Pak Rusli'],
  ['Konveksi Amanah', 'Butik Sari'], ['Kopi Kampar', 'Kedai Senja'], ['Pak Yusri', 'Bu Neni'],
];

export const PAYMENT_METHODS = ['BCA_VA', 'BCA_VA', 'BRI_VA', 'MANDIRI_VA', 'BNI_VA', 'QRIS', 'QRIS', 'GOPAY', 'OVO', 'DANA', 'ALFAMART', 'INDOMARET'];
