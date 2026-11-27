import { useState } from "react";
import { Link } from "react-router-dom";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import { useNotifications } from "./feed.jsx";

export default function Notifikasi() {
  const [open, setOpen] = useState(false);
  const { entries, state } = useNotifications();
  return (
    <div className="admin-page fleet-page">
      <AdminSidebar open={open} setOpen={setOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setOpen} />
        <main className="space-y-5 px-4 pt-[88px] pb-6 text-[#18345f] md:px-[34px] md:pt-[98px]">
          <header><p className="mb-2 text-[10px] font-bold tracking-widest text-blue-600">OPERASIONAL RENTAL</p>
            <h1 className="text-3xl font-bold tracking-tight">Riwayat Notifikasi</h1></header>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
            {state || !entries.length ? <li className="p-5 text-sm">{state || "Belum ada pesanan masuk."}</li> : entries.map(item => (
              <li key={item.id}>
                <Link className="flex flex-wrap items-start justify-between gap-3 p-4 hover:bg-blue-50" to={`/admin/orders/${item.id}/confirm`}>
                  <div><strong className="text-sm">Pesanan baru masuk</strong>
                    <p className="mt-1 text-xs">{item.customer} · {item.reference}</p>
                    <p className="mt-1 text-xs text-slate-500">{item.detail}</p></div>
                  <span className="text-xs text-slate-500">{item.time === null ? "Waktu masuk belum tercatat" : new Date(item.time).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </main>
      </div>
    </div>
  );
}
