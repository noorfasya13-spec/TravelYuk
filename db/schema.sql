-- Travel Yuk — skema database.
-- Kompatibel dengan MySQL 8, MariaDB 10.4+, dan TiDB (dipakai oleh `npm run db:setup`).
-- Semua waktu disimpan dalam WIB (Asia/Jakarta) tanpa zona waktu.

CREATE TABLE IF NOT EXISTS cities (
  code        CHAR(3)      NOT NULL PRIMARY KEY,
  name        VARCHAR(60)  NOT NULL,
  terminal    VARCHAR(120) NOT NULL,
  island      VARCHAR(20)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bus_classes (
  code        VARCHAR(4)   NOT NULL PRIMARY KEY,
  name        VARCHAR(40)  NOT NULL,
  layout      VARCHAR(20)  NOT NULL,
  capacity    INT          NOT NULL,
  recline     VARCHAR(60)  NOT NULL,
  legroom     VARCHAR(60)  NULL,
  meals       VARCHAR(60)  NULL,
  facilities  VARCHAR(160) NOT NULL,
  sort_order  INT          NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS routes (
  id            INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  origin        CHAR(3)      NOT NULL,
  destination   CHAR(3)      NOT NULL,
  distance_km   INT          NOT NULL,
  duration_min  INT          NOT NULL,
  status        ENUM('aktif','ditinjau','nonaktif') NOT NULL DEFAULT 'aktif',
  featured      INT          NULL,
  UNIQUE KEY uq_route (origin, destination),
  CONSTRAINT fk_route_origin FOREIGN KEY (origin) REFERENCES cities(code),
  CONSTRAINT fk_route_dest   FOREIGN KEY (destination) REFERENCES cities(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS route_prices (
  route_id    INT          NOT NULL,
  class_code  VARCHAR(4)   NOT NULL,
  price       INT          NOT NULL,
  PRIMARY KEY (route_id, class_code),
  CONSTRAINT fk_rp_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_class FOREIGN KEY (class_code) REFERENCES bus_classes(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS price_history (
  id          INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  route_id    INT          NOT NULL,
  class_code  VARCHAR(4)   NOT NULL,
  old_price   INT          NULL,
  new_price   INT          NULL,
  admin_name  VARCHAR(80)  NOT NULL,
  changed_at  DATETIME     NOT NULL,
  KEY ix_ph_route (route_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS buses (
  code          VARCHAR(10)  NOT NULL PRIMARY KEY,
  plate         VARCHAR(16)  NOT NULL,
  class_code    VARCHAR(4)   NOT NULL,
  home_city     CHAR(3)      NOT NULL,
  in_service    TINYINT(1)   NOT NULL DEFAULT 0,
  service_note  VARCHAR(120) NULL,
  CONSTRAINT fk_bus_class FOREIGN KEY (class_code) REFERENCES bus_classes(code),
  CONSTRAINT fk_bus_city  FOREIGN KEY (home_city) REFERENCES cities(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS schedules (
  id             INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  route_id       INT          NOT NULL,
  class_code     VARCHAR(4)   NOT NULL,
  bus_code       VARCHAR(10)  NULL,
  depart_at      DATETIME     NOT NULL,
  arrive_at      DATETIME     NOT NULL,
  price          INT          NOT NULL,
  driver_main    VARCHAR(80)  NULL,
  driver_backup  VARCHAR(80)  NULL,
  cancelled      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at     DATETIME     NOT NULL,
  KEY ix_sched_route_time (route_id, depart_at),
  KEY ix_sched_time (depart_at),
  KEY ix_sched_bus (bus_code, depart_at),
  CONSTRAINT fk_sched_route FOREIGN KEY (route_id) REFERENCES routes(id),
  CONSTRAINT fk_sched_class FOREIGN KEY (class_code) REFERENCES bus_classes(code),
  CONSTRAINT fk_sched_bus   FOREIGN KEY (bus_code) REFERENCES buses(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Pola jadwal harian. Jadwal untuk satu tanggal dibuat otomatis dari pola ini saat tanggal
-- itu pertama kali dicari/dibuka (lihat server/services/schedules.js), jadi tidak butuh cron.
CREATE TABLE IF NOT EXISTS schedule_templates (
  id             INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  route_id       INT          NOT NULL,
  class_code     VARCHAR(4)   NOT NULL,
  depart_time    TIME         NOT NULL,
  bus_code       VARCHAR(10)  NULL,
  driver_main    VARCHAR(80)  NULL,
  driver_backup  VARCHAR(80)  NULL,
  active         TINYINT(1)   NOT NULL DEFAULT 1,
  CONSTRAINT fk_tpl_route FOREIGN KEY (route_id) REFERENCES routes(id),
  CONSTRAINT fk_tpl_class FOREIGN KEY (class_code) REFERENCES bus_classes(code),
  CONSTRAINT fk_tpl_bus   FOREIGN KEY (bus_code) REFERENCES buses(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS schedule_days (
  day           DATE         NOT NULL PRIMARY KEY,
  generated_at  DATETIME     NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS customers (
  id          INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(120) NOT NULL,
  phone       VARCHAR(20)  NOT NULL,
  email       VARCHAR(160) NULL,
  note        TEXT         NULL,
  created_at  DATETIME     NOT NULL,
  UNIQUE KEY uq_customer_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bookings (
  code            VARCHAR(12)  NOT NULL PRIMARY KEY,
  schedule_id     INT          NOT NULL,
  customer_id     INT          NOT NULL,
  contact_name    VARCHAR(120) NOT NULL,
  contact_email   VARCHAR(160) NOT NULL,
  contact_phone   VARCHAR(20)  NOT NULL,
  pickup          VARCHAR(160) NULL,
  dropoff         VARCHAR(160) NULL,
  note            VARCHAR(255) NULL,
  unit_price      INT          NOT NULL,
  ticket_total    INT          NOT NULL,
  service_fee     INT          NOT NULL,
  payment_fee     INT          NOT NULL DEFAULT 0,
  total           INT          NOT NULL,
  status          ENUM('menunggu_bayar','lunas','dibatalkan') NOT NULL DEFAULT 'menunggu_bayar',
  payment_method  VARCHAR(20)  NULL,
  payment_ref     VARCHAR(40)  NULL,
  pay_deadline    DATETIME     NOT NULL,
  paid_at         DATETIME     NULL,
  checked_in_at   DATETIME     NULL,
  cancelled_at    DATETIME     NULL,
  refund_amount   INT          NULL,
  promo_opt_in    TINYINT(1)   NOT NULL DEFAULT 0,
  created_at      DATETIME     NOT NULL,
  KEY ix_booking_sched (schedule_id),
  KEY ix_booking_customer (customer_id),
  KEY ix_booking_created (created_at),
  KEY ix_booking_paid (paid_at),
  KEY ix_booking_status (status, pay_deadline),
  CONSTRAINT fk_booking_sched    FOREIGN KEY (schedule_id) REFERENCES schedules(id),
  CONSTRAINT fk_booking_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS passengers (
  id            INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  booking_code  VARCHAR(12)  NOT NULL,
  title         VARCHAR(10)  NOT NULL,
  name          VARCHAR(120) NOT NULL,
  nik           CHAR(16)     NOT NULL,
  seat          VARCHAR(4)   NOT NULL,
  KEY ix_pax_booking (booking_code),
  CONSTRAINT fk_pax_booking FOREIGN KEY (booking_code) REFERENCES bookings(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parcel_rates (
  max_kg      INT          NOT NULL PRIMARY KEY,
  reguler     INT          NOT NULL,
  ekspres     INT          NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS parcels (
  resi            VARCHAR(12)   NOT NULL PRIMARY KEY,
  sender_name     VARCHAR(120)  NOT NULL,
  sender_phone    VARCHAR(20)   NOT NULL,
  receiver_name   VARCHAR(120)  NOT NULL,
  receiver_phone  VARCHAR(20)   NOT NULL,
  route_id        INT           NOT NULL,
  weight_kg       DECIMAL(5,1)  NOT NULL,
  service         ENUM('reguler','ekspres') NOT NULL DEFAULT 'reguler',
  description     VARCHAR(160)  NULL,
  schedule_id     INT           NULL,
  fee             INT           NOT NULL,
  status          ENUM('diterima_agen','dalam_perjalanan','siap_diambil','selesai') NOT NULL DEFAULT 'diterima_agen',
  picked_up_at    DATETIME      NULL,
  created_at      DATETIME      NOT NULL,
  KEY ix_parcel_created (created_at),
  KEY ix_parcel_status (status),
  CONSTRAINT fk_parcel_route FOREIGN KEY (route_id) REFERENCES routes(id),
  CONSTRAINT fk_parcel_sched FOREIGN KEY (schedule_id) REFERENCES schedules(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS seasonal_prices (
  id          INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80)  NOT NULL,
  start_date  DATE         NULL,
  end_date    DATE         NULL,
  weekday     TINYINT      NULL,
  class_code  VARCHAR(4)   NULL,
  percent     INT          NOT NULL,
  active      TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admins (
  id             INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email          VARCHAR(160) NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  name           VARCHAR(80)  NOT NULL,
  city_code      CHAR(3)      NULL,
  failed_logins  INT          NOT NULL DEFAULT 0,
  locked_until   DATETIME     NULL,
  created_at     DATETIME     NOT NULL,
  UNIQUE KEY uq_admin_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
