import {
  Bell,
  CircleUserRound,
  Menu,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Link } from "react-router-dom";
import { notificationTime, useNotifications } from "../notifikasi/feed.jsx";

export default function AdminTopbar({ setOpen }) {
  const { userLabel, entries, pending, state } = useNotifications();
  const [now, setNow] = useState(new Date());
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const recent = entries.filter((item) => item.pending || item.completed || item.resubmitted).slice(0, 3);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="admin-topbar">
      <button
        className="admin-mobile-menu"
        onClick={() => setOpen(true)}
        aria-label="Buka sidebar"
      >
        <Menu size={19} />
      </button>
      <div className="admin-clock" aria-live="polite">
        <span>{now.toLocaleDateString("id-ID", { weekday: "long", day: "2-digit", month: "short", year: "numeric" })}</span>
        <b>{now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</b>
      </div>
      <div className="admin-notification-wrap">
        <button
          className="admin-bell"
          aria-label="Notifikasi"
          aria-expanded={notificationsOpen}
          onClick={() => setNotificationsOpen((value) => !value)}
        >
          <Bell size={17} />
          {pending.length > 0 && <i>{pending.length}</i>}
        </button>
        {notificationsOpen && (
          <div className="admin-notification-menu">
            <div className="admin-notification-heading">
              <b>Notifikasi</b>
              <span>{pending.length} menunggu konfirmasi</span>
            </div>
            {!recent.length && <p className="p-3 text-xs">{state || "Belum ada notifikasi terbaru."}</p>}
            {recent.map((notification) => (
              <Link key={notification.id} to={notification.href} onClick={() => setNotificationsOpen(false)} className="admin-notification-item">
                <span className="admin-notification-dot" />
                <span>
                  <b>{notification.title}</b>
                  <small>{notification.completed || notification.resubmitted ? notification.reference : notification.detail} · {notification.customer}</small>
                  <em>{notificationTime(notification.time, now)}</em>
                </span>
              </Link>
            ))}
            <Link to="/admin/notifikasi" onClick={() => setNotificationsOpen(false)} className="admin-notification-footer block text-center">Lihat semua notifikasi</Link>
          </div>
        )}
      </div>
      <button className="admin-user" aria-label="Profil">
        <div>
          <b>{userLabel}</b>
        </div>
        <CircleUserRound size={22} />
      </button>
    </header>
  );
}
