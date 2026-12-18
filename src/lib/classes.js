// Info tampilan per kelas bus (fasilitas singkat untuk kartu hasil pencarian & filter).
export const CLASS_INFO = {
  EKO: { short: 'AC · USB · Reclining', toilet: false, meal: false, usb: true },
  EKS: { short: 'AC · USB · Toilet · Legrest', toilet: true, meal: false, usb: true },
  SUP: { short: 'Legrest · Selimut · Makan 1×', toilet: true, meal: true, usb: true },
  SLP: { short: 'Kasur datar · Tirai · Makan 2×', toilet: true, meal: true, usb: false },
};

export const CLASS_ORDER = ['EKO', 'EKS', 'SUP', 'SLP'];
