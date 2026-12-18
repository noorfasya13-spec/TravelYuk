import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Spinner } from './components/ui.jsx';
import { BookingShell } from './components/site.jsx';
import Home from './pages/Home.jsx';
import Search from './pages/Search.jsx';
import SeatSelect from './pages/SeatSelect.jsx';
import Passengers from './pages/Passengers.jsx';
import Payment from './pages/Payment.jsx';
import Ticket from './pages/Ticket.jsx';
import CheckBooking from './pages/CheckBooking.jsx';
import TrackParcel from './pages/TrackParcel.jsx';

// Panel admin dimuat terpisah agar halaman pelanggan tetap ringan.
const AdminLayout = lazy(() => import('./admin/AdminLayout.jsx'));
const Login = lazy(() => import('./admin/Login.jsx'));
const Dashboard = lazy(() => import('./admin/Dashboard.jsx'));
const Bookings = lazy(() => import('./admin/Bookings.jsx'));
const Schedules = lazy(() => import('./admin/Schedules.jsx'));
const Parcels = lazy(() => import('./admin/Parcels.jsx'));
const RoutesPrices = lazy(() => import('./admin/RoutesPrices.jsx'));
const Customers = lazy(() => import('./admin/Customers.jsx'));

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return null;
}

function NotFound() {
  return (
    <BookingShell>
      <div className="empty">
        <h1 className="display-l">Halaman tidak ditemukan</h1>
        <p style={{ marginTop: 12 }}>
          <Link className="btn btn-dark" to="/">Kembali ke beranda</Link>
        </p>
      </div>
    </BookingShell>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cari" element={<Search />} />
          <Route path="/kursi/:id" element={<SeatSelect />} />
          <Route path="/data-penumpang" element={<Passengers />} />
          <Route path="/bayar/:code" element={<Payment />} />
          <Route path="/tiket/:code" element={<Ticket />} />
          <Route path="/cek-pesanan" element={<CheckBooking />} />
          <Route path="/pesanan/:code" element={<CheckBooking />} />
          <Route path="/lacak-paket" element={<TrackParcel />} />
          <Route path="/admin/masuk" element={<Login />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="pemesanan" element={<Bookings />} />
            <Route path="jadwal" element={<Schedules />} />
            <Route path="paket" element={<Parcels />} />
            <Route path="rute" element={<RoutesPrices />} />
            <Route path="pelanggan" element={<Customers />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </>
  );
}
