import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { auth } from "../../../config/firebase.js";
import AdminSidebar from "../components/AdminSidebar.jsx";
import AdminTopbar from "../components/AdminTopbar.jsx";
import { loadCustomerActivity } from "./customerActivity.js";

const orderCount = new Intl.NumberFormat("id-ID");
const initialState = { status: "loading" };

export default function UserManagementPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activity, setActivity] = useState(initialState);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadActivity() {
      try {
        await auth.authStateReady();
        if (!active) return;
        if (!auth.currentUser) {
          setActivity({ status: "signedOut" });
          return;
        }

        const result = await loadCustomerActivity(auth.currentUser.uid);
        if (active) setActivity(result);
      } catch (error) {
        if (active) setActivity({ status: "error", code: error.code });
      }
    }

    loadActivity();
    return () => { active = false; };
  }, [attempt]);

  if (activity.status === "signedOut") return <Navigate to="/login" replace />;

  return (
    <div className="admin-page bg-[#f7f8fe] text-slate-700">
      <AdminSidebar open={sidebarOpen} setOpen={setSidebarOpen} />
      <div className="admin-content">
        <AdminTopbar setOpen={setSidebarOpen} />
        <main className="px-4 pb-8 pt-[78px] sm:px-7">
          <h1 className="mb-5 text-lg font-extrabold tracking-tight text-slate-800">Manajemen User</h1>
          <section aria-labelledby="customer-list-heading" className="overflow-hidden rounded-lg border border-slate-100 bg-white">
            <h2 id="customer-list-heading" className="p-3 text-xs font-bold text-slate-700">Daftar Pelanggan</h2>
            {activity.status === "loading" && (
              <p role="status" className="px-4 py-6 text-sm text-slate-500">Memuat data pelanggan…</p>
            )}
            {activity.status === "denied" && (
              <p role="alert" className="px-4 py-6 text-sm text-red-700">Hanya admin yang dapat melihat data pelanggan.</p>
            )}
            {activity.status === "error" && (
              <div className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm">
                <p role="alert" className="text-red-700">
                  {activity.code === "permission-denied"
                    ? "Firestore menolak akses baca data pelanggan atau pesanan."
                    : "Data pelanggan dan pesanan gagal dimuat dari Firestore."}
                </p>
                <button
                  type="button"
                  className="rounded-md bg-blue-50 px-3 py-2 font-semibold text-blue-700 hover:bg-blue-100"
                  onClick={() => {
                    setActivity(initialState);
                    setAttempt((value) => value + 1);
                  }}
                >
                  Coba lagi
                </button>
              </div>
            )}
            {activity.status === "ready" && (
              activity.users.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500">Belum ada akun pelanggan.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-indigo-50/60 text-slate-600">
                      <tr>
                        <th scope="col" className="px-3 py-2.5">Nama dan Email</th>
                        <th scope="col" className="px-3 py-2.5 text-right">Total Pesanan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activity.users.map((user) => (
                        <tr key={user.id} className="border-t border-slate-100">
                          <th scope="row" className="px-3 py-3 font-normal [overflow-wrap:anywhere]">
                            <span className="block font-semibold">{user.name || "Pelanggan"}</span>
                            {user.email && <span className="mt-0.5 block text-slate-500">{user.email}</span>}
                          </th>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums">{orderCount.format(user.orderCount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
