import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot } from "firebase/firestore";
import { ArrowUpRight, CarFront, ClipboardList, UsersRound } from "lucide-react";
import { auth, db } from "../../../config/firebase.js";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import DatabaseLoading, { useMinimumLoading } from "../components/DatabaseLoading.jsx";
import { carStatus } from "../cars/Index.jsx";
import { displayLabel, normalizeOrder } from "../orders/Index.jsx";
import { driverStatuses, readDriver } from "../drivers/Index.jsx";

const panel = "min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm";
const modules = {
  cars: { label: "Armada", icon: CarFront, read: snap => carStatus(snap.data()) },
  orders: {
    label: "Pesanan", icon: ClipboardList,
    read(snap) {
      const data = snap.data();
      const row = normalizeOrder(snap);
      const created = data.created_at;
      return {
        id: snap.id,
        customer: row.customer,
        car: row.vehicle,
        period: row.period,
        payment: displayLabel(row.paymentStatus),
        service: displayLabel(row.service),
        created: created?.toMillis?.() ?? (Date.parse(created) || 0),
      };
    },
  },
  drivers: { label: "Driver", icon: UsersRound, read: readDriver },
};

function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return counts;
}

function StatusList({ title, counts, total, color }) {
  return (
    <section className={`${panel} p-5`}>
      <h2 className="mb-4 text-base font-bold">{title}</h2>
      {!total && <p className="text-sm text-slate-500">Belum ada data.</p>}
      <ul className="space-y-3">
        {[...counts].map(([label, count]) => (
          <li key={label}>
            <div className="mb-1 flex justify-between gap-2 text-xs">
              <span>{label}</span><b>{count}</b>
            </div>
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${color}`} style={{ width: `${100 * count / total}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Summary({ user }) {
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState({});
  const [errors, setErrors] = useState({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    const subscriptions = Object.entries(modules).map(([key, module]) =>
      onSnapshot(collection(db, key), snapshot => {
        const rows = snapshot.docs.map(module.read);
        setRecords(current => ({ ...current, [key]: rows }));
      }, () => setErrors(current => ({ ...current, [key]: true })))
    );
    return () => subscriptions.forEach(unsubscribe => unsubscribe());
  }, [user, attempt]);

  const failed = Object.keys(errors);
  const ready = Object.keys(records).length === 3 && !failed.length;
  const showLoading = useMinimumLoading(user !== null && !ready && !failed.length);
  const cars = countBy(records.cars || []);
  const orders = countBy((records.orders || []).map(order => order.payment));
  const drivers = countBy((records.drivers || []).map(driver => driverStatuses[driver.status].label));
  const freeDrivers = (records.drivers || []).filter(driver => driver.status === "available" && !driver.assignmentOrderId).length;
  const verify = orders.get("Menunggu Verifikasi") || 0;
  const service = cars.get("Servis") || 0;
  const notes = {
    cars: `${cars.get("Tersedia") || 0} tersedia untuk disewa`,
    orders: `${verify} menunggu verifikasi`,
    drivers: `${freeDrivers} siap menerima pesanan`,
  };
  const notifications = [];
  if (ready && verify) notifications.push({ title: "Verifikasi pesanan", detail: notes.orders });
  if (ready && service) notifications.push({ title: "Armada dalam servis", detail: `${service} kendaraan` });
  const latest = [...(records.orders || [])].sort((a, b) => b.created - a.created || a.id.localeCompare(b.id)).slice(0, 5);

  return (
    <div className="admin-page fleet-page">
      {showLoading && user !== null && !failed.length && <DatabaseLoading message="Memuat ringkasan rental..." />}
      <AdminSidebar open={open} setOpen={setOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setOpen} notifications={notifications} userLabel={user?.displayName || user?.email || "Admin"}
          notificationState={failed.length ? "Gagal memuat data." : !ready ? "Data belum tersedia." : undefined} />
        <main className="space-y-5 px-4 pt-[88px] pb-6 text-[#18345f] md:px-[34px] md:pt-[98px]">
          <header>
            <p className="mb-2 text-[10px] font-bold tracking-widest text-blue-600">OPERASIONAL RENTAL</p>
            <h1 className="text-3xl font-bold tracking-tight">Ringkasan Dashboard</h1>
          </header>
          {user === null ? <Link to="/login" className="text-blue-600">Masuk untuk melihat ringkasan</Link>
            : failed.length ? (
              <div role="alert" className={`${panel} p-4 text-sm`}>
                Gagal memuat data {failed.map(key => modules[key].label).join(", ")}.
                <button className="ml-3 text-blue-600" onClick={() => { setErrors({}); setRecords({}); setAttempt(n => n + 1); }}>Coba lagi</button>
              </div>
            ) : ready && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  {Object.entries(modules).map(([key, { label, icon: Icon }]) => (
                    <Link to={`/admin/${key}`} key={key} className={`${panel} p-5 hover:border-blue-300 focus-visible:ring-2`}>
                      <div className="flex items-center justify-between"><span className="text-sm font-semibold">Total {label}</span><Icon size={19} className="text-blue-600" /></div>
                      <strong className="my-2 block text-3xl">{records[key].length}</strong>
                      <div className="flex items-center justify-between text-xs text-slate-500">{notes[key]}<ArrowUpRight size={15} /></div>
                    </Link>
                  ))}
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <StatusList title="Ketersediaan Armada" counts={cars} total={records.cars.length} color="bg-blue-500" />
                  <StatusList title="Pembayaran Pesanan" counts={orders} total={records.orders.length} color="bg-indigo-500" />
                  <StatusList title="Status Driver" counts={drivers} total={records.drivers.length} color="bg-emerald-500" />
                </div>
                <section className={`${panel} overflow-hidden`}>
                  <header className="flex items-center justify-between gap-3 p-4">
                    <h2 className="font-bold">Pesanan Terbaru</h2>
                    <Link className="text-xs font-semibold text-blue-600" to="/admin/orders">Lihat semua pesanan</Link>
                  </header>
                  {latest.length ? <div className="overflow-x-auto"><table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500"><tr>
                      {["Pelanggan", "Kendaraan", "Periode sewa", "Layanan", "Pembayaran"].map(label => <th className="px-4 py-3" key={label}>{label}</th>)}
                    </tr></thead>
                    <tbody>{latest.map(order => (
                      <tr className="border-t border-slate-100" key={order.id}>
                        <td className="px-4 py-3"><Link to={`/admin/orders/${order.id}/confirm`} className="font-semibold text-blue-600 hover:underline">{order.customer}</Link></td>
                        <td className="px-4 py-3">{order.car}</td><td className="px-4 py-3">{order.period}</td>
                        <td className="px-4 py-3">{order.service}</td><td className="px-4 py-3">{order.payment}</td>
                      </tr>
                    ))}</tbody>
                  </table></div> : <p className="px-4 pb-5 text-sm text-slate-500">Belum ada pesanan.</p>}
                </section>
              </>
            )}
        </main>
      </div>
    </div>
  );
}

export default function Ringkasan() {
  const [user, setUser] = useState(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return <Summary key={user?.uid || "guest"} user={user} />;
}
