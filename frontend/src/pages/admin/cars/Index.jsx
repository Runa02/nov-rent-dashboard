import {
  Bell,
  CarFront,
  CheckCircle2,
  ChevronDown,
  CircleUserRound,
  Edit,
  Edit3,
  Eye,
  Filter,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { collection, deleteDoc, doc, onSnapshot, updateDoc } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../../components/Toast.jsx";
import { db } from "../../../config/firebase.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import DatabaseLoading, {
  useMinimumLoading,
} from "../components/DatabaseLoading.jsx";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import { useNotifications } from "../notifikasi/feed.jsx";
import { countCarBookings } from "./bookingStats.js";
import { carStatus } from "./rentalAvailability.js";

const statusTone = {
  Tersedia: "available",
  Disewa: "rented",
};

function formatPrice(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function StatusBadge({ status }) {
  return (
    <span className={`fleet-status ${statusTone[status]}`}>
      <i />
      {status}
    </span>
  );
}

function PopularSwitch({ car, isAdmin, saving, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={`Populer untuk ${car.name}`}
      aria-checked={car.isPopular}
      aria-busy={saving}
      disabled={!isAdmin || saving}
      className="fleet-popular-toggle"
      onClick={() => onToggle(car)}
    >
      <span aria-hidden="true" className="fleet-popular-track" />
      {saving ? "Menyimpan…" : car.isPopular ? "Aktif" : "Nonaktif"}
    </button>
  );
}

export default function FleetManagementPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { isAdmin, orderSnapshots, ordersError } = useNotifications();
  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Semua Status");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selected, setSelected] = useState([]);
  const [savingPopularIds, setSavingPopularIds] = useState(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const showLoading = useMinimumLoading(loading);
  const bookingsByCar = useMemo(
    () => orderSnapshots && !ordersError ? countCarBookings(orderSnapshots) : null,
    [orderSnapshots, ordersError],
  );

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, "cars"),
      (snapshot) => {
        setCars(
          snapshot.docs.map((item) => {
            const data = item.data();
            const status = carStatus(data);
            return {
              id: item.id,
              name:
                data.name ||
                [data.brand, data.model].filter(Boolean).join(" ") ||
                "Tanpa nama",
              type: data.category || data.type || "-",
              year: data.year || data.productionYear || "-",
              plate: data.plateNumber || data.plate || "-",
              price: Number(data.pricePerDay ?? data.rentalRate ?? 0),
              status,
              isPopular: String(data.isPopular).toLowerCase() === "true",
              tone: data.tone || "blue",
              imageUrl: data.imageUrl || "",
            };
          }),
        );
        setLoading(false);
        setLoadError("");
      },
      (error) => {
        console.error("Gagal memuat armada:", error);
        setLoadError(
          "Data armada gagal dimuat. Periksa koneksi atau permission Firestore.",
        );
        setLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  const filteredCars = useMemo(
    () =>
      cars
        .filter((car) => {
          const text = `${car.name} ${car.id} ${car.plate}`.toLowerCase();
          return (
            text.includes(query.toLowerCase()) &&
            (status === "Semua Status" || car.status === status)
          );
        })
        .map((car) => {
          const booking = bookingsByCar?.get(car.id);
          return {
            ...car,
            bookings: booking?.total ?? 0,
            bookingCustomers: booking?.customerIds.size ?? 0,
          };
        })
        .sort((a, b) => b.bookingCustomers - a.bookingCustomers || b.bookings - a.bookings),
    [cars, query, status, bookingsByCar],
  );

  const toggleSelected = (id) =>
    setSelected((items) =>
      items.includes(id) ? items.filter((item) => item !== id) : [...items, id],
    );
  const toggleAll = () =>
    setSelected(
      selected.length === filteredCars.length
        ? []
        : filteredCars.map((car) => car.id),
    );
  const reset = () => {
    setQuery("");
    setStatus("Semua Status");
  };
  const togglePopular = async (car) => {
    if (!isAdmin || savingPopularIds.has(car.id)) return;

    setSavingPopularIds((ids) => new Set(ids).add(car.id));
    try {
      await updateDoc(doc(db, "cars", car.id), { isPopular: !car.isPopular });
    } catch (error) {
      console.error("Gagal mengubah status populer armada:", error);
      showToast(`Status populer ${car.name} gagal disimpan. Coba lagi.`, "error");
    } finally {
      setSavingPopularIds((ids) => {
        const nextIds = new Set(ids);
        nextIds.delete(car.id);
        return nextIds;
      });
    }
  };
  const removeCar = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, "cars", deleteTarget.id));
      setSelected((items) => items.filter((item) => item !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (error) {
      console.error("Gagal menghapus armada:", error);
      setLoadError("Kendaraan gagal dihapus. Coba lagi.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="admin-page fleet-page">
      {showLoading && <DatabaseLoading message="Memuat data armada..." />}
      <AdminSidebar open={sidebarOpen} setOpen={setSidebarOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setSidebarOpen} />
        <main className="fleet-main">
          <div className="fleet-heading">
            <div>
              <p className="fleet-eyebrow">OPERASIONAL RENTAL</p>
              <h1>Manajemen Armada</h1>
              <p>
                Kelola seluruh kendaraan, ketersediaan unit, dan informasi tarif
                rental Anda.
              </p>
            </div>
            <button
              className="fleet-primary"
              onClick={() => navigate("/admin/cars/create")}
            >
              <Plus size={15} /> Tambah Kendaraan
            </button>
          </div>
          <section className="fleet-kpis">
            <article>
              <span>
                Total Kendaraan <CarFront size={16} />
              </span>
              <b>{cars.length}</b>
              <small>Unit terdaftar dalam armada</small>
            </article>
            <article>
              <span>
                Unit Tersedia <CheckCircle2 size={16} />
              </span>
              <b>{cars.filter((car) => car.status === "Tersedia").length}</b>
              <small className="fleet-green">Siap menerima booking</small>
            </article>
            <article>
              <span>
                Sedang Disewa <Users size={16} />
              </span>
              <b>{cars.filter((car) => car.status === "Disewa").length}</b>
              <small>Unit sedang berjalan</small>
            </article>
          </section>
          <section className="fleet-filter-card">
            <label className="fleet-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari nama kendaraan, ID, atau nomor polisi..."
              />
            </label>
            <label className="fleet-select">
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option>Semua Status</option>
                <option>Tersedia</option>
                <option>Disewa</option>
              </select>
              <ChevronDown size={14} />
            </label>
            <button className="fleet-reset" onClick={reset}>
              <Filter size={13} /> Reset
            </button>
          </section>
          <section className="fleet-table-card">
            <div className="fleet-table-heading">
              <h2>
                Daftar Kendaraan{" "}
                <small>
                  {filteredCars.length} dari {cars.length} unit
                </small>
              </h2>
              <span>
                {loading ? "Memuat data..." : "Sinkron dengan Firestore"}
              </span>
            </div>
            {loadError && <p className="fleet-error-banner">{loadError}</p>}
            <div className="fleet-table-wrap">
              <table className="fleet-table">
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        checked={
                          filteredCars.length > 0 &&
                          selected.length === filteredCars.length
                        }
                        onChange={toggleAll}
                        aria-label="Pilih semua kendaraan"
                      />
                    </th>
                    <th>KENDARAAN</th>
                    <th>ID ARMADA</th>
                    <th>TIPE / TAHUN</th>
                    <th>TARIF HARIAN</th>
                    <th>BOOKING</th>
                    <th scope="col">POPULER</th>
                    <th>STATUS</th>
                    <th>AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="9" className="fleet-empty">
                        Memuat data armada...
                      </td>
                    </tr>
                  ) : filteredCars.length ? (
                    filteredCars.map((car) => (
                      <tr key={car.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selected.includes(car.id)}
                            onChange={() => toggleSelected(car.id)}
                            aria-label={`Pilih ${car.name}`}
                          />
                        </td>
                        <td>
                          <div className="fleet-car-name">
                            {car.imageUrl ? (
                              <img
                                className="fleet-car-icon"
                                src={car.imageUrl}
                                alt=""
                              />
                            ) : (
                              <span className={`fleet-car-icon ${car.tone}`}>
                                <CarFront size={18} />
                              </span>
                            )}
                            <div>
                              <b>{car.name}</b>
                              <small>{car.plate}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <code>{car.id}</code>
                        </td>
                        <td>
                          <b>{car.type}</b>
                          <small className="fleet-muted">
                            Tahun {car.year}
                          </small>
                        </td>
                        <td>
                          <strong>{formatPrice(car.price)}</strong>
                          <small className="fleet-muted">per 24 jam</small>
                        </td>
                        <td>
                          {bookingsByCar ? (
                            <>
                              <b>{car.bookings} pesanan</b>
                              <small className="fleet-muted">{car.bookingCustomers} akun pelanggan</small>
                            </>
                          ) : (
                            <small className="fleet-muted">{ordersError ? "Gagal dimuat" : "Memuat…"}</small>
                          )}
                        </td>
                        <td>
                          <PopularSwitch
                            car={car}
                            isAdmin={isAdmin}
                            saving={savingPopularIds.has(car.id)}
                            onToggle={togglePopular}
                          />
                        </td>
                        <td>
                          <StatusBadge status={car.status} />
                        </td>
                        <td>
                          <div className="gap-1 flex items-center">
                            <button
                              aria-label={`Edit ${car.name}`}
                              onClick={() =>
                                navigate(`/admin/cars/${car.id}/edit`)
                              }
                              className="inline-flex items-center gap-1 rounded bg-indigo-100 px-2 py-2 font-bold text-indigo-700 hover:bg-indigo-200"
                            >
                              <Edit size={14} />
                            </button>
                            <button
                              aria-label={`Hapus ${car.name}`}
                              onClick={() => setDeleteTarget(car)}
                              className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-2 font-bold text-red-700 hover:bg-red-200"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="9" className="fleet-empty">
                        Belum ada kendaraan di Firestore.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="fleet-pagination">
              <span>
                Menampilkan <b>{filteredCars.length}</b> dari{" "}
                <strong>{cars.length} kendaraan</strong>
              </span>
              <div>
                <button disabled>‹</button>
                <button className="current">1</button>
                <button disabled>›</button>
              </div>
            </div>
          </section>
        </main>
      </div>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus armada?"
        message={
          deleteTarget
            ? `Kendaraan ${deleteTarget.name} akan dihapus permanen dari database.`
            : ""
        }
        confirmLabel="Ya, hapus armada"
        loading={deleting}
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={removeCar}
      />
    </div>
  );
}
