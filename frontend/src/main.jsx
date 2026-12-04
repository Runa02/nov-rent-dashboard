import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import App from "./App.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import AdminDashboardPage from "./pages/admin/ringkasan/Index.jsx";
import FleetManagementPage from "./pages/admin/cars/Index.jsx";
import FleetFormPage from "./pages/admin/cars/form.jsx";
import OrderManagementPage from "./pages/admin/orders/Index.jsx";
import OrderConfirmationPage from "./pages/admin/orders/confirmation.jsx";
import ManajemenDriver from "./pages/admin/drivers/Index.jsx";
import DriverFormPage from "./pages/admin/drivers/form.jsx";
import UserManagementPage from "./pages/admin/user/Index.jsx";
import NotificationLayout from "./pages/admin/notifikasi/feed.jsx";
import Notifikasi from "./pages/admin/notifikasi/Index.jsx";
import { ToastProvider } from "./components/Toast.jsx";
import "./index.css";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <ToastProvider>
      <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<NotificationLayout />}>
        <Route path="/admin/notifikasi" element={<Notifikasi />} />
        <Route path="/admin/dashboard" element={<AdminDashboardPage />} />

        <Route path="/admin/cars" element={<FleetManagementPage />} />

        <Route path="/admin/cars/create" element={<FleetFormPage />} />

        <Route path="/admin/cars/:id/edit" element={<FleetFormPage />} />

        <Route path="/admin/orders" element={<OrderManagementPage />} />

        <Route
          path="/admin/orders/:id/confirm"
          element={<OrderConfirmationPage />}
        />

        <Route path="/admin/drivers" element={<ManajemenDriver />} />
        <Route path="/admin/drivers/create" element={<DriverFormPage />} />
        <Route path="/admin/drivers/:id/edit" element={<DriverFormPage />} />
        <Route path="/admin/pengguna" element={<UserManagementPage />} />
      </Route>

      <Route path="*" element={<App />} />
      </Routes>
    </ToastProvider>
  </BrowserRouter>,
);

document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href="#lapor"]');
  if (link) {
    event.preventDefault();
    window.location.assign("/lapor");
  }
});
