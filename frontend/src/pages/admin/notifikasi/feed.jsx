import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Outlet } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../../../config/firebase.js";
import useCarRentalSync from "../cars/useCarRentalSync.js";
import { getOrderStatus } from "../orders/status.js";

const Feed = createContext(null);
export const useNotifications = () => useContext(Feed);

function readTime(timestamp) {
  const millis = timestamp?.toMillis?.() ?? (typeof timestamp === "number" ? timestamp : Date.parse(timestamp));
  return Number.isFinite(millis) ? millis : null;
}

function readNotifications(snapshot) {
  const order = snapshot.data();
  const orderStatus = getOrderStatus(order);
  const completed = orderStatus === "Selesai";
  const closed = completed || ["Ditolak", "Rejected", "Dibatalkan", "Cancelled", "Canceled"].includes(orderStatus);
  const timestamp = completed ? order.completedAt : (order.createdAt ?? order.created_at ?? order.createdDate ?? order.orderDate);
  const resubmittedAt = readTime(order.documentResubmittedAt);
  const reviewStatus = String(order.documentReviewStatus || "").trim().toLowerCase();
  const needsDocumentReview = !closed && resubmittedAt !== null && reviewStatus === "pending";
  const status = order.orderStatus || order.statusOrder || order.status || "";
  const payment = order.paymentStatus || order.statusPayment || order.payment_status || "";
  const terminal = /^(dikonfirmasi|confirmed|aktif|active|sedang disewa|berjalan|ditolak|rejected|dibatalkan|cancelled|canceled|sudah dibayar|pembayaran gagal)$/i;
  const normalize = value => String(value).trim().replace(/[_-]+/g, " ");
  const pending = !closed && !needsDocumentReview && reviewStatus !== "rejected" &&
    !terminal.test(normalize(status)) && !/^(pembayaran gagal|dibatalkan)$/i.test(normalize(payment));
  const entry = {
    id: snapshot.id,
    reference: order.orderNumber || order.orderId || order.bookingId || snapshot.id,
    customer: order.customerName || order.userName || order.customer?.name || order.user?.name || order.name || "Pelanggan",
    time: readTime(timestamp),
    pending,
    completed,
    title: completed ? "Pesanan selesai" : "Pesanan baru masuk",
    detail: completed ? "Sewa telah diselesaikan" : pending ? "1 pesanan menunggu konfirmasi" : status || payment,
    href: completed ? `/admin/orders?detail=${encodeURIComponent(snapshot.id)}` : `/admin/orders/${snapshot.id}/confirm`,
  };
  if (resubmittedAt === null) return [entry];

  return [entry, {
    ...entry,
    id: `${snapshot.id}:resubmitted`,
    time: resubmittedAt,
    pending: needsDocumentReview,
    completed: false,
    resubmitted: true,
    title: "Dokumen diunggah ulang",
    detail: "Pelanggan mengirim gambar pengganti.",
  }];
}

export function notificationTime(time, now) {
  if (time === null) return "Waktu belum tercatat";
  const minutes = Math.floor((now - time) / 60000);
  if (minutes >= 0 && minutes < 1) return "Baru saja";
  if (minutes > 0 && minutes < 60) return `${minutes} menit lalu`;
  if (minutes >= 60 && minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  return new Date(time).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function AccountFeed({ user }) {
  const fallback = user?.displayName || user?.email || "Admin";
  const [profileName, setProfileName] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [orderSnapshots, setOrderSnapshots] = useState(null);
  const [error, setError] = useState("");
  useCarRentalSync(isAdmin, orderSnapshots);
  useEffect(() => {
    if (!user) return;
    const stopProfile = onSnapshot(doc(db, "users", user.uid), snapshot => {
      const profile = snapshot.data();
      setProfileName(profile?.name || profile?.fullName || profile?.displayName || "");
      setIsAdmin(["admin", "superadmin"].includes(String(profile?.role || "").trim().toLowerCase()));
    }, () => {
      setProfileName("");
      setIsAdmin(false);
    });
    const stopOrders = onSnapshot(collection(db, "orders"), snapshot => {
      setOrderSnapshots(snapshot.docs);
    }, () => setError("Notifikasi pesanan gagal dimuat."));
    return () => { stopProfile(); stopOrders(); };
  }, [user]);
  const entries = useMemo(() => (orderSnapshots || []).flatMap(readNotifications).sort((a, b) =>
    (b.time ?? -Infinity) - (a.time ?? -Infinity) || a.id.localeCompare(b.id)), [orderSnapshots]);
  const state = error || (user === null ? "Masuk untuk melihat notifikasi." : !orderSnapshots ? "Memuat notifikasi..." : "");
  return <Feed.Provider value={{ userLabel: profileName || fallback, entries, pending: entries.filter(item => item.pending), state, isAdmin, canManageDrivers: isAdmin, orderSnapshots, ordersError: error }}>
    <Outlet />
  </Feed.Provider>;
}

export default function NotificationLayout() {
  const [user, setUser] = useState(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return <AccountFeed key={user?.uid || "guest"} user={user} />;
}
