import { createContext, useContext, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../../../config/firebase.js";

const Feed = createContext(null);
export const useNotifications = () => useContext(Feed);

function readNotification(snapshot) {
  const order = snapshot.data();
  const timestamp = order.createdAt ?? order.createdDate ?? order.orderDate;
  const millis = timestamp?.toMillis?.() ?? (typeof timestamp === "number" ? timestamp : Date.parse(timestamp));
  const status = order.orderStatus || order.statusOrder || order.status || "";
  const payment = order.paymentStatus || order.statusPayment || order.payment_status || "";
  const terminal = /^(dikonfirmasi|confirmed|aktif|sedang disewa|berjalan|selesai|completed|ditolak|rejected|dibatalkan|cancelled|canceled|sudah dibayar|pembayaran gagal)$/i;
  const normalize = value => String(value).trim().replace(/[_-]+/g, " ");
  const pending = !terminal.test(normalize(status)) && !/^(pembayaran gagal|dibatalkan)$/i.test(normalize(payment));
  return {
    id: snapshot.id,
    reference: order.orderId || order.bookingId || snapshot.id,
    customer: order.customerName || order.userName || order.customer?.name || order.user?.name || order.name || "Pelanggan",
    time: Number.isFinite(millis) ? millis : null,
    pending,
    detail: pending ? "1 pesanan menunggu konfirmasi" : status || payment,
  };
}

export function notificationTime(time, now) {
  if (time === null) return "Waktu masuk belum tercatat";
  const minutes = Math.floor((now - time) / 60000);
  if (minutes >= 0 && minutes < 1) return "Baru saja";
  if (minutes > 0 && minutes < 60) return `${minutes} menit lalu`;
  if (minutes >= 60 && minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  return new Date(time).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function AccountFeed({ user }) {
  const fallback = user?.displayName || user?.email || "Admin";
  const [profileName, setProfileName] = useState("");
  const [records, setRecords] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    const stopProfile = onSnapshot(doc(db, "users", user.uid), snapshot => {
      const profile = snapshot.data();
      setProfileName(profile?.name || profile?.fullName || profile?.displayName || "");
    }, () => setProfileName(""));
    const stopOrders = onSnapshot(collection(db, "orders"), snapshot => {
      setRecords(snapshot.docs.map(readNotification).sort((a, b) =>
        (b.time ?? -Infinity) - (a.time ?? -Infinity) || a.id.localeCompare(b.id)));
    }, () => setError("Notifikasi pesanan gagal dimuat."));
    return () => { stopProfile(); stopOrders(); };
  }, [user]);
  const state = error || (user === null ? "Masuk untuk melihat notifikasi." : !records ? "Memuat notifikasi..." : "");
  const entries = records || [];
  return <Feed.Provider value={{ userLabel: profileName || fallback, entries, pending: entries.filter(item => item.pending), state }}>
    <Outlet />
  </Feed.Provider>;
}

export default function NotificationLayout() {
  const [user, setUser] = useState(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return <AccountFeed key={user?.uid || "guest"} user={user} />;
}
