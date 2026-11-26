import {
  CalendarDays,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  CornerUpRight,
  Eye,
  Filter,
  LayoutList,
  X,
  Search,
} from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../../../config/firebase.js";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import DatabaseLoading, {
  useMinimumLoading,
} from "../components/DatabaseLoading.jsx";

const tone = {
  "Menunggu Pembayaran": "text-indigo-700 bg-indigo-100",
  "Menunggu Verifikasi": "text-amber-700 bg-amber-100",
  "Sudah Dibayar": "text-emerald-700 bg-emerald-100",
  "Pembayaran Gagal": "text-red-700 bg-red-100",
  Dibatalkan: "text-slate-500 bg-slate-100",
};
const money = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

const displayLabel = (value) =>
  String(value || "-")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const asDateText = (value) => {
  if (!value) return "-";
  if (typeof value?.toDate === "function") {
    return value
      .toDate()
      .toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  }
  if (value instanceof Date) return value.toLocaleString("id-ID");
  return String(value);
};

const paymentStatusLabel = (status) => {
  const labels = {
    pending: "Menunggu Verifikasi",
    paid: "Sudah Dibayar",
    success: "Sudah Dibayar",
    verified: "Sudah Dibayar",
    failed: "Pembayaran Gagal",
    rejected: "Pembayaran Gagal",
    cancelled: "Dibatalkan",
  };
  return labels[String(status || "").toLowerCase()] || displayLabel(status);
};

function normalizeOrder(snapshot, users, cars, payments) {
  const data = snapshot.data();
  const customer = users.get(String(data.userId)) || {};
  const vehicle = cars.get(String(data.carId)) || {};
  const payment = payments.get(String(snapshot.id)) || {};
  const start = data.startDate;
  const end = data.endDate;
  const startText = asDateText(start);
  const endText = asDateText(end);
  const paymentStatus = payment.status || data.paymentStatus || "pending";
  return {
    id: data.orderNumber || snapshot.id,
    ref: snapshot.id,
    customer:
      data.customerName || customer.name || customer.displayName || "Pelanggan",
    email: data.customerEmail || customer.email || "-",
    vehicle:
      data.vehicleName || vehicle.name ||
      [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "Kendaraan",
    plate: data.plateNumber || vehicle.plateNumber || vehicle.plate || "-",
    period: `${startText} - ${endText}`,
    rentalDays: data.rentalDays ?? "-",
    total: Number(data.grandTotal ?? 0),
    paymentMethod: payment.bankName || data.paymentMethod || "-",
    paymentStatus: paymentStatusLabel(paymentStatus),
    orderStatus: displayLabel(data.orderStatus || "-"),
    service: displayLabel(data.deliveryMethod || "-"),
    serviceNote: data.deliveryAddress ||
      (data.deliveryMethod === "ambil_sendiri" ? "Ambil Sendiri" : "-"),
    created: asDateText(data.created_at),
  };
}

function PaymentBadge({ status }) {
  return (
    <span
      className={`inline-flex max-w-[120px] items-center gap-1 rounded-full px-1.5 py-1 font-bold leading-tight ${tone[status] || "text-slate-700 bg-slate-100"}`}
    >
      <i className="h-1 w-1 shrink-0 rounded-full bg-current" />
      {displayLabel(status)}
    </span>
  );
}

export default function OrderManagementPage() {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Semua Status Sewa");
  const [page, setPage] = useState(1);
  const showLoading = useMinimumLoading(loading);

  useEffect(() => {
    let orderSnapshots = [];
    const users = new Map();
    const cars = new Map();
    const payments = new Map();
    let loadedOrders = false;
    let loadedUsers = false;
    let loadedCars = false;
    let loadedPayments = false;
    const render = () => {
      if (!loadedOrders) return;
      setOrders(orderSnapshots.map((snapshot) =>
        normalizeOrder(snapshot, users, cars, payments),
      ));
      if (loadedUsers && loadedCars && loadedPayments) setLoading(false);
    };
    const unsubscribeOrders = onSnapshot(
      collection(db, "orders"),
      (snapshot) => {
        orderSnapshots = snapshot.docs;
        loadedOrders = true;
        render();
      },
      (error) => {
        console.error("Gagal memuat pesanan dari Firestore:", error);
        setOrders([]);
        setLoading(false);
        setLoadError("Data pesanan gagal dimuat dari Firestore.");
      },
    );
    const subscribeLookup = (name, map, setLoaded) => onSnapshot(
      collection(db, name),
      (snapshot) => {
        map.clear();
        snapshot.docs.forEach((item) => {
          const data = item.data();
          map.set(name === "payments" ? String(data.orderId || item.id) : item.id, data);
        });
        setLoaded(true);
        render();
      },
      (error) => {
        console.error(`Gagal memuat koleksi ${name}:`, error);
        setLoaded(true);
        render();
      },
    );
    const unsubscribeUsers = subscribeLookup("users", users, (value) => {
      loadedUsers = value;
    });
    const unsubscribeCars = subscribeLookup("cars", cars, (value) => {
      loadedCars = value;
    });
    const unsubscribePayments = subscribeLookup("payments", payments, (value) => {
      loadedPayments = value;
    });
    return () => {
      unsubscribeOrders();
      unsubscribeUsers();
      unsubscribeCars();
      unsubscribePayments();
    };
  }, []);

  const filteredOrders = useMemo(
    () =>
      orders.filter((order) => {
        const text = [order.id, order.customer, order.email, order.vehicle]
          .join(" ")
          .toLowerCase();
        return (
          text.includes(query.toLowerCase()) &&
          (status === "Semua Status Sewa" || order.orderStatus === status)
        );
      }),
    [orders, query, status],
  );
  const waitingCount = orders.filter(
    (order) =>
      order.paymentStatus === "Menunggu Pembayaran" ||
      order.paymentStatus === "Menunggu Verifikasi",
  ).length;
  const activeCount = orders.filter((order) =>
    ["Aktif", "Sedang Disewa", "Berjalan"].includes(order.orderStatus),
  ).length;
  const totalRevenue = orders.reduce((total, order) => total + order.total, 0);
  const reset = () => {
    setQuery("");
    setStatus("Semua Status Sewa");
    setPage(1);
  };
  const exportData = () => {
    const csv = [
      "ID, pelanggan, kendaraan, status pembayaran, total",
      ...filteredOrders.map((order) =>
        [order.id, order.customer, order.vehicle, order.paymentStatus, order.total].join(","),
      ),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "data-pesanan-nov-rent.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const inputClass =
    "h-7 rounded-md border-0 bg-indigo-50 px-2 text-slate-600 outline-none";
  const muted = "mt-1 block text-slate-400";

  return (
    <div className="admin-page bg-[#f7f8fe] text-slate-700">
      {showLoading && <DatabaseLoading message="Memuat data pesanan..." />}
      <AdminSidebar open={sidebarOpen} setOpen={setSidebarOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setSidebarOpen} />
        <main className="pb-8 pt-[78px] text-[11px] sm:px-7 [&_button]:text-[10px] [&_input]:text-[11px] [&_select]:text-[11px] [&_small]:text-[10px] [&_td]:text-[11px] [&_th]:text-[10px]">
          <div className="mb-5 flex w-full flex-col items-start justify-between gap-3 md:flex-row md:items-end">
            <div>
              <p className="mb-1 font-extrabold tracking-[.09em] text-blue-600">
                OPERASIONAL RENTAL
              </p>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-800">
                Manajemen Pesanan
              </h1>
              <p className="mt-1 text-[9px] text-slate-400">
                Kelola transaksi penyewaan kendaraan, pembayaran, dan status
                pesanan pelanggan.
              </p>
            </div>
          </div>
          <section className="mx-auto mb-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-100 bg-white p-2 xl:flex-nowrap">
            <label
              className={`${inputClass} flex min-w-[220px] flex-[1.7] items-center gap-1`}
            >
              <Search size={14} className="text-slate-400" />
              <input
                className="w-full bg-transparent outline-none"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama pelanggan, kendaraan, atau ID pesanan..."
              />
            </label>
            {[[
              status,
              setStatus,
              ["Semua Status Sewa", "Menunggu Verifikasi", "Dikonfirmasi", "Dibatalkan"],
            ]].map(([value, setter, options]) => (
              <label key={value} className="relative min-w-[140px] flex-1">
                <select
                  className={`${inputClass} w-full appearance-none pr-6`}
                  value={value}
                  onChange={(event) => setter(event.target.value)}
                >
                  {options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
                <ChevronDown
                  size={13}
                  className="pointer-events-none absolute right-2 top-2 text-slate-400"
                />
              </label>
            ))}
            <div className="flex shrink-0 gap-1">
              <button
                className={`${inputClass} inline-flex items-center gap-1 px-2`}
              >
                <CalendarDays size={12} /> 11 Nov 2026 - 18 Nov 2026
              </button>
              <button
                onClick={reset}
                className={`${inputClass} inline-flex items-center gap-1 px-2 hover:bg-indigo-100`}
              >
                <Filter size={12} /> Reset Filter
              </button>
            </div>
          </section>
          <section className="mx-auto overflow-hidden rounded-lg border border-slate-100 bg-white">
            <div className="flex items-center justify-between p-3">
              <h2 className="text-[10px] font-bold text-slate-700">
                Daftar Pesanan{" "}
                <small className="ml-1 rounded bg-indigo-50 px-1.5 py-1 font-normal text-slate-500">
                  {filteredOrders.length} dari {orders.length} pesanan
                </small>
              </h2>
              <span className="hidden items-center gap-1 text-slate-500 sm:inline-flex">
                <i className="h-1 w-1 rounded-full bg-emerald-600" /> Sinkron
                dengan Firestore · Live update
              </span>
            </div>
            {loadError && (
              <div className="mx-3 mb-3 rounded-lg border border-red-100 bg-red-50 p-3 text-[10px] text-red-700">
                {loadError}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1020px] table-fixed border-collapse text-left">
                <thead>
                  <tr className="bg-indigo-50/60 text-slate-500">
                    <th className="w-8 pl-3">
                      <input type="checkbox" aria-label="Pilih semua pesanan" />
                    </th>
                    {[
                      "PELANGGAN",
                      "KENDARAAN",
                      "PERIODE SEWA",
                      "TOTAL PEMBAYARAN",
                      "STATUS PEMBAYARAN",
                      "LAYANAN",
                      "AKSI",
                    ].map((title) => (
                      <th key={title} className="p-2">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td
                        colSpan="8"
                        className="p-8 text-center text-slate-400"
                      >
                        Memuat pesanan dari Firestore...
                      </td>
                    </tr>
                  )}
                  {filteredOrders
                    .slice((page - 1) * 5, page * 5)
                    .map((order) => (
                      <tr
                        key={order.ref}
                        className="border-t border-slate-100 text-slate-600"
                      >
                        <td className="pl-3">
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${order.id}`}
                          />
                        </td>
                        <td className="p-2">
                          <b className="block text-slate-700">{order.customer}</b>
                          <small className={muted}>{order.email}</small>
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <div className="min-w-0">
                              <b className="block truncate text-slate-700">
                                {order.vehicle}
                              </b>
                              <small className={muted}>{order.plate}</small>
                            </div>
                          </div>
                        </td>
                        <td className="p-2">
                          <b className="block text-slate-700">{order.period}</b>
                          <small className={muted}>{order.rentalDays} hari</small>
                        </td>
                        <td className="p-2">
                          <strong className="block text-slate-700">
                            {money(order.total)}
                          </strong>
                          <small className={muted}>{order.paymentMethod}</small>
                        </td>
                        <td className="p-2">
                          <PaymentBadge status={order.paymentStatus} />
                        </td>
                        <td className="p-2">
                          <b className="block w-max rounded bg-indigo-50 px-1 py-1 font-bold text-indigo-700">
                            {displayLabel(order.service)}
                          </b>
                          <small className={muted}>
                            {displayLabel(order.serviceNote)}
                          </small>
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() =>
                                setSelectedOrder(order)
                              }
                              className="inline-flex items-center gap-1 rounded bg-indigo-100 px-2 py-2 font-bold text-indigo-700 hover:bg-indigo-200"
                            >
                              <Eye size={12} />
                            </button>
                            {order.paymentStatus !== "Sudah Dibayar" && (
                              <button
                                onClick={() =>
                                  navigate(
                                    `/admin/orders/${order.ref}/confirm`,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded bg-green-100 px-2 py-2 font-bold text-green-700 hover:bg-green-200"
                                aria-label={`Konfirmasi pesanan ${order.id}`}
                              >
                                <CornerUpRight size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!filteredOrders.length && (
              <div className="p-8 text-center text-[9px] text-slate-400">
                Pesanan tidak ditemukan. Coba ubah kata kunci atau filter.
              </div>
            )}
            <div className="flex items-center justify-between p-3 text-slate-400">
              <span>
                Menampilkan{" "}
                <b>
                  {filteredOrders.length ? (page - 1) * 5 + 1 : 0}-
                  {Math.min(page * 5, filteredOrders.length)}
                </b>{" "}
                dari <strong>{filteredOrders.length} pesanan</strong>
              </span>
              <div className="flex gap-1">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((value) => value - 1)}
                  className="grid h-5 w-5 place-items-center rounded border border-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft size={13} />
                </button>
                <button className="grid h-5 w-5 place-items-center rounded border border-blue-600 bg-blue-600 text-white">
                  {page}
                </button>
                <button
                  disabled={page * 5 >= filteredOrders.length}
                  onClick={() => setPage((value) => value + 1)}
                  className="grid h-5 w-5 place-items-center rounded border border-slate-200 disabled:opacity-40"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"
          onClick={() => setSelectedOrder(null)}
          role="presentation"
        >
          <section
            className="w-full max-w-lg rounded-xl bg-white p-5 text-[11px] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-detail-title"
          >
            <div className="mb-4 flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                  Detail Pesanan
                </p>
                <h2 id="order-detail-title" className="mt-1 text-base font-extrabold text-slate-800">
                  {selectedOrder.id}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup detail pesanan"
              >
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                ["Pelanggan", selectedOrder.customer],
                ["Email", selectedOrder.email],
                ["Kendaraan", selectedOrder.vehicle],
                ["Nomor Polisi", selectedOrder.plate],
                ["Periode Sewa", selectedOrder.period],
                ["Durasi", `${selectedOrder.rentalDays} hari`],
                ["Total Pembayaran", money(selectedOrder.total)],
                ["Status Pembayaran", selectedOrder.paymentStatus],
                ["Layanan", selectedOrder.service],
                ["Keterangan", selectedOrder.serviceNote],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                    {label}
                  </p>
                  <p className="mt-1 font-bold text-slate-700">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-md bg-slate-700 px-4 py-2 text-[10px] font-bold text-white hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
