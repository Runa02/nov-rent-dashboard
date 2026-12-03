import {
  CarFront,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  CornerUpRight,
  Eye,
  LayoutList,
  X,
  Search,
} from "lucide-react";
import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useToast } from "../../../components/Toast.jsx";
import { db } from "../../../config/firebase.js";
import { paymentOrderId, prepareCarRelease } from "../cars/rentalAvailability.js";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import DatabaseLoading, { useMinimumLoading } from "../components/DatabaseLoading.jsx";
import OrderQrButton from "./OrderQrButton.jsx";
import { releaseOrderDriver } from "./driverAssignment.js";
import { canCompleteOrder, displayLabel, getOrderStatus, getPaymentStatus, needsDriver } from "./status.js";

export { displayLabel } from "./status.js";

const tone = {
  "Menunggu Pembayaran": "text-indigo-700 bg-indigo-100",
  "Menunggu Verifikasi": "text-amber-700 bg-amber-100",
  "Sudah Dibayar": "text-emerald-700 bg-emerald-100",
  Ditolak: "text-red-700 bg-red-100",
  Dibatalkan: "text-slate-500 bg-slate-100",
  Selesai: "text-slate-600 bg-slate-100",
};
const money = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

const asDateText = (value) => {
  if (!value) return "-";
  if (typeof value?.toDate === "function") {
    return value.toDate().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  }
  if (value instanceof Date) return value.toLocaleString("id-ID");
  return String(value);
};

export function normalizeOrder(
  snapshot,
  users = new Map(),
  cars = new Map(),
  payments = new Map(),
) {
  const data = snapshot.data();
  const customer = users.get(String(data.userId)) || {};
  const vehicle = cars.get(String(data.carId)) || {};
  const payment = payments.get(String(snapshot.id)) || {};
  const start = data.startDate;
  const end = data.endDate;
  const createdAt = data.createdAt ?? data.created_at ?? data.createdDate ?? data.orderDate;
  const createdAtMillis = createdAt?.toMillis?.() ?? new Date(createdAt ?? NaN).getTime();
  const startText = asDateText(start);
  const endText = asDateText(end);
  return {
    id: data.orderNumber || snapshot.id,
    ref: snapshot.id,
    customer: data.customerName || customer.name || customer.displayName || "Pelanggan",
    email: data.customerEmail || customer.email || "-",
    vehicle:
      data.vehicleName || vehicle.name || [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "Kendaraan",
    plate: data.plateNumber || vehicle.plateNumber || vehicle.plate || "-",
    period: `${startText} - ${endText}`,
    rentalDays: data.rentalDays ?? "-",
    total: Number(data.grandTotal ?? 0),
    paymentMethod: payment.bankName || data.paymentMethod || "-",
    paymentRef: payment.ref,
    paymentStatus: getPaymentStatus(data, payment),
    orderStatus: getOrderStatus(data),
    service: displayLabel(data.deliveryMethod || "-"),
    serviceNote: data.deliveryAddress || (data.deliveryMethod === "ambil_sendiri" ? "Ambil Sendiri" : "-"),
    created: asDateText(createdAt),
    createdAtMillis: Number.isFinite(createdAtMillis) ? createdAtMillis : null,
  };
}

function getOrderListStatus(order) {
  if (order.orderStatus === "Selesai") return "Selesai";
  if (["Ditolak", "Rejected"].includes(order.orderStatus) || ["Pembayaran Gagal", "Ditolak"].includes(order.paymentStatus)) {
    return "Ditolak";
  }
  return order.orderStatus;
}

function PaymentBadge({ order }) {
  const listStatus = getOrderListStatus(order);
  const status = ["Selesai", "Ditolak"].includes(listStatus) ? listStatus : order.paymentStatus;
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
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [completionTarget, setCompletionTarget] = useState(null);
  const [completing, setCompleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Semua Status Sewa");
  const [page, setPage] = useState(1);
  const showLoading = useMinimumLoading(loading);
  const selectedOrder = orders.find((order) => order.ref === searchParams.get("detail"));

  const selectOrder = (order) => {
    const params = new URLSearchParams(searchParams);
    if (order) params.set("detail", order.ref);
    else params.delete("detail");
    setSearchParams(params, { replace: true });
  };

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
      const rows = orderSnapshots.map((snapshot) => normalizeOrder(snapshot, users, cars, payments));
      rows.sort((a, b) => (b.createdAtMillis ?? -Infinity) - (a.createdAtMillis ?? -Infinity) || a.ref.localeCompare(b.ref));
      setOrders(rows);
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
    const subscribeLookup = (name, map, setLoaded) =>
      onSnapshot(
        collection(db, name),
        (snapshot) => {
          map.clear();
          snapshot.docs.forEach((item) => {
            const data = item.data();
            if (name === "payments") map.set(paymentOrderId(item), { ...data, ref: item.ref });
            else map.set(item.id, data);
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

  const completeOrder = async () => {
    if (!completionTarget || completing) return;
    setCompleting(true);
    const { ref: orderId, id: orderNumber, paymentRef } = completionTarget;
    const orderRef = doc(db, "orders", orderId);

    try {
      const completed = await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(orderRef);
        if (!snapshot.exists()) throw new Error("Pesanan tidak ditemukan.");
        const order = snapshot.data();
        const orderStatus = getOrderStatus(order);
        if (orderStatus === "Selesai") return false;

        const paymentSnapshot = paymentRef ? await transaction.get(paymentRef) : null;
        const currentPayment = paymentSnapshot && paymentOrderId(paymentSnapshot) === orderId
          ? paymentSnapshot.data()
          : undefined;
        if (!canCompleteOrder(orderStatus, getPaymentStatus(order, currentPayment))) {
          throw new Error("Hanya pesanan aktif atau sudah dibayar yang dapat diselesaikan.");
        }

        const carUpdate = await prepareCarRelease(transaction, snapshot);
        if (order.driverId || order.driverName || order.dispatchState || needsDriver(order)) {
          await releaseOrderDriver(transaction, orderId);
        }
        if (carUpdate) transaction.update(carUpdate.ref, carUpdate.data);
        transaction.update(orderRef, {
          orderStatus: "Selesai",
          ...(order.dispatchState ? { dispatchState: null } : {}),
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const userId = order.userId || order.uid || order.customerId || order.userUid || order.user?.uid || order.customer?.uid;
        if (userId) {
          transaction.set(doc(db, "notifications", `${orderId}_order_completed`), {
            userId: String(userId),
            orderId,
            title: "Pesanan Selesai",
            message: `Pesanan ${order.orderNumber || orderNumber} telah diselesaikan.`,
            type: "order_completed",
            isRead: false,
            createdAt: serverTimestamp(),
          });
        }
        return true;
      });
      setCompletionTarget(null);
      showToast(
        completed ? `Pesanan ${orderNumber} berhasil diselesaikan.` : `Pesanan ${orderNumber} sudah selesai.`,
        completed ? "success" : "info",
      );
    } catch (error) {
      console.error("Gagal menyelesaikan pesanan:", error);
      showToast(error instanceof Error && !error.code ? error.message : "Pesanan gagal diselesaikan. Coba lagi.", "error");
    } finally {
      setCompleting(false);
    }
  };

  const filteredOrders = useMemo(
    () =>
      orders.filter((order) => {
        const text = [order.id, order.customer, order.email, order.vehicle].join(" ").toLowerCase();
        return text.includes(query.toLowerCase()) && (status === "Semua Status Sewa" || getOrderListStatus(order) === status);
      }),
    [orders, query, status],
  );
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filteredOrders.length / 5)));
  const waitingCount = orders.filter(
    (order) => order.paymentStatus === "Menunggu Pembayaran" || order.paymentStatus === "Menunggu Verifikasi",
  ).length;
  const activeCount = orders.filter((order) =>
    ["Aktif", "Sedang Disewa", "Berjalan"].includes(order.orderStatus),
  ).length;
  const totalRevenue = orders.reduce((total, order) => total + order.total, 0);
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
  const muted = "mt-1 block text-slate-400";

  return (
    <div className="admin-page bg-[#f7f8fe] text-slate-700">
      {showLoading && <DatabaseLoading message="Memuat data pesanan..." />}
      <AdminSidebar open={sidebarOpen} setOpen={setSidebarOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setSidebarOpen} />
        <main className="pb-8 pt-[78px] text-[11px] sm:px-7 [&_button]:text-[10px] [&_input]:text-[11px] [&_small]:text-[10px] [&_td]:text-[11px] [&_th]:text-[10px]">
          <div className="mb-5 flex w-full flex-col items-start justify-between gap-3 md:flex-row md:items-end">
            <div>
              <p className="mb-1 font-extrabold tracking-[.09em] text-blue-600">OPERASIONAL RENTAL</p>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-800">Manajemen Pesanan</h1>
              <p className="mt-1 text-[9px] text-slate-400">
                Kelola transaksi penyewaan kendaraan, pembayaran, dan status pesanan pelanggan.
              </p>
            </div>
            <OrderQrButton />
          </div>
          <section className="mx-auto mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-white p-2">
            <div
              role="group"
              aria-label="Filter status sewa"
              className="grid min-w-0 flex-[0_1_38rem] auto-rows-fr grid-cols-3 gap-1.5 min-[480px]:grid-cols-5"
            >
              {["Semua Status Sewa", "Menunggu Verifikasi", "Aktif", "Selesai", "Ditolak"].map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={status === option}
                  onClick={() => {
                    setStatus(option);
                    setPage(1);
                  }}
                  className="min-h-7 rounded-md bg-indigo-50 px-2 py-1 leading-tight text-slate-600 hover:bg-indigo-100 aria-pressed:bg-blue-600 aria-pressed:font-semibold aria-pressed:text-white aria-pressed:hover:bg-blue-700"
                >
                  {option}
                </button>
              ))}
            </div>
            <label className="flex h-7 min-w-0 flex-[1_1_16rem] items-center gap-1 rounded-md bg-indigo-50 px-2 text-slate-600 focus-within:ring-2 focus-within:ring-blue-500">
              <Search size={14} className="shrink-0 text-slate-400" />
              <input
                className="w-full min-w-0 bg-transparent outline-none"
                aria-label="Cari pesanan"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama pelanggan, kendaraan, atau ID pesanan..."
              />
            </label>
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
                <i className="h-1 w-1 rounded-full bg-emerald-600" /> Sinkron dengan Firestore · Live update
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
                    <th scope="col" className="w-32 p-2">ID ORDER</th>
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
                      <td colSpan="9" className="p-8 text-center text-slate-400">
                        Memuat pesanan dari Firestore...
                      </td>
                    </tr>
                  )}
                  {filteredOrders.slice((currentPage - 1) * 5, currentPage * 5).map((order) => (
                    <tr key={order.ref} className="border-t border-slate-100 text-slate-600">
                      <td className="pl-3">
                        <input type="checkbox" aria-label={`Pilih ${order.id}`} />
                      </td>
                      <td className="p-2 font-mono font-semibold text-slate-700 [overflow-wrap:anywhere]">
                        {order.id}
                      </td>
                      <td className="p-2">
                        <b className="block text-slate-700">{order.customer}</b>
                        <small className={muted}>{order.email}</small>
                      </td>
                      <td className="p-2">
                        <div className="flex items-center gap-1.5">
                          <div className="min-w-0">
                            <b className="block truncate text-slate-700">{order.vehicle}</b>
                            <small className={muted}>{order.plate}</small>
                          </div>
                        </div>
                      </td>
                      <td className="p-2">
                        <b className="block text-slate-700">{order.period}</b>
                        <small className={muted}>{order.rentalDays} hari</small>
                      </td>
                      <td className="p-2">
                        <strong className="block text-slate-700">{money(order.total)}</strong>
                        <small className={muted}>{order.paymentMethod}</small>
                      </td>
                      <td className="p-2">
                        <PaymentBadge order={order} />
                      </td>
                      <td className="p-2">
                        <b className="block w-max rounded bg-indigo-50 px-1 py-1 font-bold text-indigo-700">
                          {displayLabel(order.service)}
                        </b>
                        <small className={muted}>{displayLabel(order.serviceNote)}</small>
                      </td>
                      <td className="p-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => selectOrder(order)}
                            className="inline-flex items-center gap-1 rounded bg-indigo-100 px-2 py-2 font-bold text-indigo-700 hover:bg-indigo-200"
                            aria-label={`Detail pesanan ${order.id}`}
                          >
                            <Eye size={12} />
                          </button>
                          {order.orderStatus !== "Selesai" && order.paymentStatus !== "Sudah Dibayar" && (
                            <button
                              onClick={() => navigate(`/admin/orders/${order.ref}/confirm`)}
                              className="inline-flex items-center gap-1 rounded bg-green-100 px-2 py-2 font-bold text-green-700 hover:bg-green-200"
                              aria-label={`Konfirmasi pesanan ${order.id}`}
                            >
                              <CornerUpRight size={12} />
                            </button>
                          )}
                          {!loading && canCompleteOrder(order.orderStatus, order.paymentStatus) && (
                            <button
                              type="button"
                              onClick={() => setCompletionTarget(order)}
                              className="inline-flex items-center rounded bg-red-600 px-2 py-2 text-white hover:bg-red-700"
                              aria-label={`Selesaikan pesanan ${order.id}`}
                              title="Selesaikan pesanan"
                            >
                              <Check size={12} strokeWidth={2.5} />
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
                  {filteredOrders.length ? (currentPage - 1) * 5 + 1 : 0}-{Math.min(currentPage * 5, filteredOrders.length)}
                </b>{" "}
                dari <strong>{filteredOrders.length} pesanan</strong>
              </span>
              <div className="flex gap-1">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                  className="grid h-5 w-5 place-items-center rounded border border-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft size={13} />
                </button>
                <button className="grid h-5 w-5 place-items-center rounded border border-blue-600 bg-blue-600 text-white">
                  {currentPage}
                </button>
                <button
                  disabled={currentPage * 5 >= filteredOrders.length}
                  onClick={() => setPage(currentPage + 1)}
                  className="grid h-5 w-5 place-items-center rounded border border-slate-200 disabled:opacity-40"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
      <ConfirmDialog
        open={Boolean(completionTarget)}
        title="Selesaikan pesanan?"
        message={completionTarget ? `Pesanan ${completionTarget.id} untuk ${completionTarget.customer} akan ditandai selesai.` : ""}
        confirmLabel="Selesaikan"
        loadingLabel="Menyelesaikan..."
        loading={completing}
        onCancel={() => setCompletionTarget(null)}
        onConfirm={completeOrder}
      />
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"
          onClick={() => selectOrder(null)}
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
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Detail Pesanan</p>
                <h2 id="order-detail-title" className="mt-1 text-base font-extrabold text-slate-800">
                  {selectedOrder.id}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => selectOrder(null)}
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
                ["Status Sewa", selectedOrder.orderStatus],
                ["Layanan", selectedOrder.service],
                ["Keterangan", selectedOrder.serviceNote],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
                  <p className="mt-1 font-bold text-slate-700">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => selectOrder(null)}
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
