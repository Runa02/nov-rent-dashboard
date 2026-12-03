import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../../../config/firebase.js";
import { useToast } from "../../../components/Toast.jsx";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import DatabaseLoading, { useMinimumLoading } from "../components/DatabaseLoading.jsx";
import { useNotifications } from "../notifikasi/feed.jsx";
import { autoAssignWaitingOrder, confirmedDriverRepairs, isReservedDriverStatus, syncConfirmedDriver } from "../orders/driverAssignment.js";
import {
  ArrowRight,
  ArrowUpRight,
  CarFront,
  ChevronDown,
  Circle,
  Clock3,
  Funnel,
  MapPin,
  Phone,
  Plus,
  Radio,
  Search,
  Smile,
  UserRound,
} from "lucide-react";

export const driverStatuses = {
  available: {
    label: "Siap Jalan",
    detail: "Tersedia untuk order",
    tone: "border-emerald-100 bg-emerald-50 text-emerald-600",
    dot: "bg-emerald-500",
  },
  working: {
    label: "Sedang Bertugas",
    detail: "Dalam penugasan",
    tone: "border-blue-100 bg-blue-50 text-blue-600",
    dot: "bg-blue-600",
  },
  leave: {
    label: "Cuti / Libur",
    detail: "Izin / Masa Rehat",
    tone: "border-amber-100 bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
  },
  inactive: {
    label: "Nonaktif",
    detail: "Suspensi / Terminasi",
    tone: "border-slate-200 bg-slate-50 text-slate-500",
    dot: "bg-slate-400",
  },
};

export function readDriver(snapshot) {
  const data = snapshot.data();
  const isReserved = isReservedDriverStatus(data.status);
  const status = Object.entries(driverStatuses).find(
    ([key, option]) =>
      key === data.status ||
      option.label.toLowerCase() === String(data.status).toLowerCase(),
  );
  return {
    ...data,
    id: snapshot.id,
    name: data.name || data.legalName || data.fullName || snapshot.id,
    status: isReserved ? "available" : status?.[0] || "inactive",
    isReserved,
    photo: data.photo || data.photoUrl || null,
  };
}

function subscribeDrivers(onData, onError) {
  return onSnapshot(
    collection(db, "drivers"),
    (snapshot) => {
      const records = snapshot.docs.map(readDriver);
      records.sort(
        (a, b) =>
          (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0) ||
          b.id.localeCompare(a.id),
      );
      onData(records);
    },
    onError,
  );
}

export function DriverPage({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState(undefined);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  return (
    <div className="admin-page fleet-page">
      <AdminSidebar open={sidebarOpen} setOpen={setSidebarOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setSidebarOpen} />
        {user === undefined ? (
          <DatabaseLoading message="Memuat akun..." />
        ) : user ? (
          children
        ) : (
          <main className="px-6 pt-24 text-sm">
            <p>Masuk dengan akun admin untuk mengakses data driver.</p>
            <Link className="mt-3 inline-block text-blue-600" to="/login">
              Masuk
            </Link>
          </main>
        )}
      </div>
    </div>
  );
}

const control =
  "flex min-h-[35px] items-center rounded-md border border-slate-100 bg-slate-50 text-slate-600";

function DriverToolbar({ search, setSearch, status, setStatus }) {
  function reset() {
    setSearch("");
    setStatus("Semua Status");
  }

  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm
      @min-[520px]:grid-cols-[minmax(0,1fr)_180px_85px]"
    >
      <label
        className={`${control} col-span-2 gap-[7px] px-2.5 focus-within:ring-2 focus-within:ring-blue-400 @min-[520px]:col-span-1`}
      >
        <Search size={15} className="shrink-0 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Cari nama atau ID driver"
          placeholder="Cari nama driver atau ID driver..."
          className="w-full min-w-0 bg-transparent text-[10px] outline-none placeholder:text-slate-400"
        />
      </label>
      <div className="relative">
        <select
          aria-label="Filter status driver"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className={`${control} h-full w-full cursor-pointer appearance-none pr-7 pl-[11px] text-[10px] font-medium`}
        >
          <option>Semua Status</option>
          <option>Siap Jalan</option>
          <option>Bertugas</option>
          <option>Cuti / Istirahat</option>
          <option>Nonaktif</option>
        </select>
        <ChevronDown
          size={15}
          className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400"
        />
      </div>
      <button
        type="button"
        onClick={reset}
        className={`${control} cursor-pointer justify-center gap-1.5 px-2.5 text-[10px] font-medium hover:bg-slate-100`}
      >
        <Funnel size={15} /> Reset
      </button>
    </div>
  );
}

const panel =
  "min-w-0 rounded-[9px] border border-slate-200 bg-white shadow-sm";
const heading = "text-[15px] leading-tight font-bold tracking-tight";
const blueBadge = "border-blue-100 bg-blue-50 text-blue-600";
const iconButton =
  "grid size-8 place-items-center rounded-full bg-blue-50 text-blue-600 disabled:cursor-not-allowed";

function Metric({ label, icon: Icon, value, unit, children, positive }) {
  return (
    <article className={`${panel} p-[15px]`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[9px] font-bold tracking-wide text-slate-500">
          {label}
        </span>
        <span className="grid size-6 place-items-center rounded-full bg-blue-50 text-blue-600">
          <Icon size={16} />
        </span>
      </div>
      <p className="mt-2 flex items-baseline gap-1.5">
        <strong className="text-[23px] leading-tight font-bold tracking-tight">
          {value}
        </strong>
        <span
          className={
            positive
              ? "text-[11px] font-bold text-emerald-600"
              : "text-[11px] font-medium text-slate-500"
          }
        >
          {unit}
        </span>
      </p>
      <p
        className={`mt-[3px] flex items-center gap-1 text-[9px] ${positive ? "text-slate-500" : "text-emerald-600"}`}
      >
        {children}
      </p>
    </article>
  );
}

function DriverStats() {
  return (
    <section>
      <h2 className={`${heading} mb-3`}>Laporan Kinerja Minggu Ini</h2>
      <div className="grid gap-3 @min-[270px]:grid-cols-2">
        <Metric label="JAM KEMUDI" icon={Clock3} value="42" unit="Jam">
          <ArrowUpRight size={14} /> +14% beban stabil
        </Metric>
        <Metric
          label="KEPUASAN TAMU"
          icon={Smile}
          value="98%"
          unit="Puas"
          positive
        >
          Dari 64 ulasan tamu
        </Metric>
      </div>
    </section>
  );
}

function whatsappNumber(value) {
  let number = String(value ?? "").replace(/[\s().-]/g, "");
  if (number.startsWith("+")) number = number.slice(1);
  else if (number.startsWith("00")) number = number.slice(2);
  else if (number.startsWith("0")) number = "62" + number.slice(1);
  else if (number.startsWith("8")) number = "62" + number;
  return /^[1-9]\d{6,14}$/.test(number) ? number : "";
}

function DriverCard({ driver }) {
  const trip = driver.trip || driver;
  const phone = driver.assignmentOrderId && whatsappNumber(driver.trip?.guestPhone);
  const working = driver.status === "working";
  const awaitingConfirmation = driver.status === "available" && (driver.isReserved || driver.assignmentOrderId);
  const status = awaitingConfirmation
    ? { label: "Direservasi", detail: "Menunggu konfirmasi pesanan", tone: "border-amber-100 bg-amber-50 text-amber-700", dot: "bg-amber-500" }
    : driverStatuses[driver.status];
  const photoUrl = typeof driver.photo === "string" ? driver.photo : driver.photo?.url;
  const [failedPhotoUrl, setFailedPhotoUrl] = useState(null);
  return (
    <article
      className={`${panel} relative p-[15px] hover:border-blue-300 focus-within:ring-2 focus-within:ring-blue-500`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600">
            {photoUrl?.startsWith("https://") && photoUrl !== failedPhotoUrl ? (
              <img
                src={photoUrl}
                alt=""
                className="size-full rounded-full object-cover"
                onError={() => setFailedPhotoUrl(photoUrl)}
              />
            ) : (
              <UserRound size={19} />
            )}
            <i
              className={`absolute right-0 bottom-0 size-3 rounded-full border-2 border-white ${status.dot}`}
            />
          </span>
          <div>
            <h3 className="text-[14px] leading-tight font-bold">
              <Link
                to={`/admin/drivers/${driver.id}/edit`}
                aria-label={`Edit data ${driver.name}`}
                className="outline-none after:absolute after:inset-0 after:z-10 after:rounded-[9px]"
              >
                {driver.name}
              </Link>
            </h3>
            <p className="text-[10px] text-slate-400">{driver.id}</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${status.tone}`}
        >
          <i className="size-2 rounded-full bg-current" /> {status.label}
        </span>
      </div>
      {working && (
        <>
          {trip.car && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-[11px]">
            <CarFront size={17} className="text-slate-500" />
            <strong className="font-semibold">{trip.car}</strong>
            <span className="rounded bg-slate-200 px-2.5 py-0.5 text-slate-600">
              {trip.plate}
            </span>
            <span className="ml-auto text-slate-500">
              {trip.transmission}
            </span>
          </div>}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            {trip.from && <><Circle size={13} /> {trip.from} <ArrowRight size={15} /></>}
            <MapPin size={15} className="text-emerald-600" />
            {trip.to || "Tujuan belum dicantumkan"}
          </div>
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-[11px]">
        {working ? (
          <>
            <span className="flex items-center gap-2 text-slate-500">
              <UserRound size={17} />
              <span>
                {trip.guest ? (
                  <>
                    Tamu:{" "}
                    <strong className="font-semibold text-slate-800">
                      {trip.guest}
                    </strong>
                  </>
                ) : (
                  status.detail
                )}
              </span>
            </span>
            {phone ? (
              <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer"
                className={`relative z-20 ${iconButton}`}
                title="Chat WhatsApp pelanggan" aria-label={`Chat WhatsApp dengan ${trip.guest || "pelanggan"}`}>
                <Phone size={16} />
              </a>
            ) : (
              <button type="button" disabled className={`relative z-20 opacity-50 ${iconButton}`}
                title="Nomor WhatsApp pelanggan belum tersedia" aria-label="Nomor WhatsApp pelanggan belum tersedia">
                <Phone size={16} />
              </button>
            )}
          </>
        ) : (
          <span
            className={`flex items-center gap-1.5 ${driver.status === "available" ? "text-emerald-600" : "text-slate-500"}`}
          >
            <Clock3 size={14} /> {awaitingConfirmation ? "Menunggu konfirmasi pesanan" : status.detail}
          </span>
        )}
      </div>
    </article>
  );
}

const rentalDayFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" });
const rentalDateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });

function rentalDay(value) {
  if (!value) return "";
  const dayOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = dayOnly ? new Date(`${value}T00:00:00+07:00`) : value.toDate?.() || new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = rentalDayFormatter.format(date);
  return dayOnly && day !== value ? "" : day;
}

function ScheduleRow({ driver, start, end }) {
  const { guest, to } = driver.trip;
  const name = typeof guest === "string" && guest.trim() ? guest.trim() : "Pelanggan";
  const firstDay = rentalDateLabel.format(new Date(`${start}T00:00:00+07:00`));
  const period = start === end ? firstDay : `${firstDay} – ${rentalDateLabel.format(new Date(`${end}T00:00:00+07:00`))}`;

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5 p-[15px] sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <span className="grid size-8 place-items-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-600">
        {name.slice(0, 2).toUpperCase()}
      </span>
      <div className="space-y-0.5">
        <h3 className="text-[13px] leading-4 font-bold">{name}</h3>
        <p className="text-[11px] text-slate-500">{to || "Tujuan belum dicantumkan"}</p>
        <p className="text-[10px] text-slate-400">Driver pendamping: {driver.name}</p>
      </div>
      <span
        className={`col-start-2 w-fit self-center rounded-md border px-2 py-1 text-[10px] font-medium sm:col-auto ${blueBadge}`}
      >
        {period}
      </span>
    </li>
  );
}

function ScheduleSection({ title, trips, emptyMessage }) {
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className={heading}>{title}</h2>
        <span className="text-[11px] text-slate-500">{trips.length} jadwal</span>
      </div>
      <ul className={`${panel} divide-y divide-slate-100`}>
        {trips.map(({ driver, start, end }) => (
          <ScheduleRow key={driver.id} driver={driver} start={start} end={end} />
        ))}
        {!trips.length && <li className="p-4 text-xs text-slate-500">{emptyMessage}</li>}
      </ul>
    </section>
  );
}

function DriverSchedule({ drivers }) {
  const [today, setToday] = useState(() => rentalDay(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(rentalDay(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayTrips = [];
  const upcomingTrips = [];
  for (const driver of drivers) {
    if (driver.status !== "working" || !driver.trip) continue;
    const start = rentalDay(driver.trip.start);
    const end = rentalDay(driver.trip.end) || start;
    if (!start || end < start || end < today) continue;
    const trip = { driver, start, end };
    if (start > today) upcomingTrips.push(trip);
    else todayTrips.push(trip);
  }
  upcomingTrips.sort((a, b) => a.start.localeCompare(b.start));

  return (
    <>
      <ScheduleSection
        title="Jadwal Pendampingan Tamu Hari Ini"
        trips={todayTrips}
        emptyMessage="Belum ada jadwal pendampingan hari ini."
      />
      {upcomingTrips.length > 0 && (
        <ScheduleSection title="Jadwal Pendampingan Tamu Mendatang" trips={upcomingTrips} />
      )}
    </>
  );
}

function DriverContent({ search = "", status = "Semua Status", drivers }) {
  const keyword = search.toLowerCase().trim();
  const statusMap = {
    "Siap Jalan": "available",
    Bertugas: "working",
    "Cuti / Istirahat": "leave",
    Nonaktif: "inactive",
  };
  const visible = drivers.filter((driver) => {
    const textMatches = `${driver.name} ${driver.id}`
      .toLowerCase()
      .includes(keyword);
    const statusMatches =
      status === "Semua Status" || (driver.status === statusMap[status] &&
        (status !== "Siap Jalan" || (!driver.isReserved && !driver.assignmentOrderId)));
    return textMatches && statusMatches;
  });

  return (
    <>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className={heading}>Status Pengemudi Aktif</h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${blueBadge}`}
          >
            Live Dispatch <Radio size={15} />
          </span>
        </div>
        <div className="grid items-start gap-3 @min-[650px]:grid-cols-2">
          {visible.map((driver) => (
            <DriverCard key={driver.id} driver={driver} />
          ))}
          {visible.length === 0 && (
            <p
              className={`${panel} col-span-full p-5 text-[12px] text-center text-slate-500`}
            >
              Tidak ada driver yang sesuai dengan pencarian atau filter.
            </p>
          )}
        </div>
      </section>
      <DriverSchedule drivers={drivers} />
    </>
  );
}

// Lengkapi snapshot lama tanpa membaca dokumen identitas sopir dari Flutter.
async function repairMissingDriverSnapshot(orderRef, driverId) {
  await runTransaction(db, async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    const driverSnap = await transaction.get(doc(db, "drivers", driverId));
    if (!orderSnap.exists() || !driverSnap.exists()) return;
    const order = orderSnap.data();
    const driver = driverSnap.data();
    const status = String(order.orderStatus || "").trim().toLowerCase();
    if (!["aktif", "active", "confirmed", "dikonfirmasi", "menunggu_verifikasi", "pending_verification"].includes(status)) return;
    if (order.driverSnapshot?.name || String(order.driverId || "") !== driverId) return;
    if (driver.assignmentOrderId !== orderRef.id) return;
    if (!["working", "reserved"].includes(String(driver.status || "").trim().toLowerCase())) return;
    const name = driver.name || driver.legalName || driver.fullName || order.driverName || "";
    const photo = driver.photo || driver.photoUrl || "";
    transaction.update(orderRef, {
      driverName: name,
      driverSnapshot: { name, phone: String(driver.phone || ""), photoUrl: typeof photo === "string" ? photo : photo.url || "" },
      updatedAt: serverTimestamp(),
    });
  });
}

function DriverList() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { canManageDrivers, orderSnapshots } = useNotifications();
  const repairsInFlight = useRef(new Set());
  const queueInFlight = useRef(new Set());
  const [drivers, setDrivers] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const showLoading = useMinimumLoading(drivers === null && !error);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("Semua Status");

  useEffect(
    () => subscribeDrivers(setDrivers, (failure) => setError(failure.message)),
    [attempt],
  );

  useEffect(() => {
    if (!canManageDrivers || !drivers || !orderSnapshots) return;
    const pending = repairsInFlight.current;
    const jobs = confirmedDriverRepairs(orderSnapshots, drivers)
      .filter(({ driverId }) => !pending.has(driverId))
      .map(async ({ orderRef, driverId }) => {
        pending.add(driverId);
        try {
          await syncConfirmedDriver(orderRef, driverId);
        } finally {
          pending.delete(driverId);
        }
      });
    if (!jobs.length) return;
    Promise.allSettled(jobs).then((results) => {
      const failures = results.filter((result) => result.status === "rejected");
      if (failures.length) {
        console.error("Gagal menyinkronkan penugasan sopir:", failures.map(({ reason }) => reason));
        showToast("Sebagian status sopir gagal disinkronkan.", "error");
      }
    });
  }, [canManageDrivers, drivers, orderSnapshots, showToast]);

  // Jalankan saat daftar sopir atau pesanan berubah, termasuk saat halaman dibuka.
  useEffect(() => {
    if (!canManageDrivers || !drivers || !orderSnapshots) return;
    const pending = queueInFlight.current;
    const jobs = [];
    const enqueue = (key, task) => {
      if (pending.has(key)) return;
      pending.add(key);
      jobs.push(Promise.resolve().then(task).finally(() => pending.delete(key)));
    };
    for (const snapshot of orderSnapshots) {
      const order = snapshot.data();
      if (order.driverId && !order.driverSnapshot?.name) {
        const id = String(order.driverId);
        const driver = drivers.find((item) => item.id === id);
        if (driver?.assignmentOrderId === snapshot.id) {
          enqueue(`repair:${snapshot.id}`, () => repairMissingDriverSnapshot(snapshot.ref, id));
        }
      }
    }
    const hasWaiting = orderSnapshots.some((snapshot) => {
      const order = snapshot.data();
      const status = String(order.orderStatus || "").trim().toLowerCase();
      return order.serviceType === "dengan_sopir" && !order.driverId && !order.driverName &&
        !order.driverSnapshot && order.documentReviewStatus !== "rejected" &&
        ["menunggu_verifikasi", "pending_verification", "pending", "aktif", "active", "confirmed", "dikonfirmasi", "lunas"].includes(status);
    });
    if (hasWaiting) {
      for (const driver of drivers) {
        if (driver.status === "available" && !driver.isReserved && !driver.assignmentOrderId && !driver.trip) {
          enqueue(`assign:${driver.id}`, () => autoAssignWaitingOrder(driver.id));
        }
      }
    }
    Promise.allSettled(jobs).then((results) => {
      const failures = results.filter((result) => result.status === "rejected");
      if (failures.length) {
        console.error("Penugasan susulan / perbaikan snapshot gagal:", failures.map((result) => result.reason));
        showToast("Penugasan sopir gagal disinkronkan. Periksa Console.", "error");
      }
    });
  }, [canManageDrivers, drivers, orderSnapshots, showToast]);

  if (error)
    return (
      <main className="px-6 pt-24 text-sm">
        <p role="alert">Data driver gagal dimuat. {error}</p>
        <button
          className="mt-3 text-blue-600"
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          Coba lagi
        </button>
      </main>
    );
  return (
    <main
      className="@container flex min-w-0 flex-col gap-[18px] bg-[#f8fafc] px-4 pt-[88px] pb-3 text-slate-900
      [--color-blue-600:#2863ef] min-[721px]:px-[34px] min-[721px]:pt-[98px]"
    >
      <header className="flex flex-col items-start gap-3 @min-[600px]:flex-row @min-[600px]:items-center @min-[600px]:justify-between">
        <div className="min-w-0 flex-1">
          <p className="mb-[7px] text-[8px] font-bold tracking-wider text-blue-600">
            OPERASIONAL RENTAL
          </p>
          <h1 className="text-[25px] leading-[1.2] font-extrabold tracking-[-0.6px]">
            Manajemen Driver
          </h1>
          <p className="mt-[7px] text-[11px] text-slate-500">
            Kelola data pengemudi, pantau status ketersediaan, dan atur
            penugasan driver NOV Rent.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/admin/drivers/create")}
          className="inline-flex min-h-[35px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-[13px] text-[10px] font-bold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus size={15} /> Tambah Sopir Baru
        </button>
      </header>
      {showLoading && <DatabaseLoading message="Memuat data driver..." />}
      <DriverStats />
      <DriverToolbar
        search={search}
        setSearch={setSearch}
        status={status}
        setStatus={setStatus}
      />
      {drivers && <DriverContent search={search} status={status} drivers={drivers} />}
    </main>
  );
}

export default function ManajemenDriver() {
  return (
    <DriverPage>
      <DriverList />
    </DriverPage>
  );
}
