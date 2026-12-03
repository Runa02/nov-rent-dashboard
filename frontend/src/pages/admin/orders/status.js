export const displayLabel = (value) =>
  String(value || "-")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

export function getOrderStatus(order) {
  const status = displayLabel(String(order.orderStatus || order.statusOrder || order.status || "").toLowerCase());
  if (status === "Active") return "Aktif";
  if (status === "Completed") return "Selesai";
  return status || "-";
}

export function getPaymentStatus(order, payment = {}) {
  const status = payment.status || order.paymentStatus || order.statusPayment || order.payment_status || "pending";
  const labels = {
    pending: "Menunggu Verifikasi",
    paid: "Sudah Dibayar",
    success: "Sudah Dibayar",
    verified: "Sudah Dibayar",
    failed: "Pembayaran Gagal",
    rejected: "Pembayaran Gagal",
    cancelled: "Dibatalkan",
  };
  const normalized = String(status).trim().toLowerCase();
  return labels[normalized] || displayLabel(normalized);
}

export function canCompleteOrder(orderStatus, paymentStatus) {
  if (["Selesai", "Ditolak", "Rejected", "Dibatalkan", "Cancelled", "Canceled"].includes(orderStatus)) {
    return false;
  }
  return ["Aktif", "Sedang Disewa", "Berjalan", "Sudah Dibayar"].includes(orderStatus) || paymentStatus === "Sudah Dibayar";
}

export function isConfirmedOrder(order) {
  const status = getOrderStatus(order);
  const payment = getPaymentStatus(order);
  if (["Pembayaran Gagal", "Dibatalkan", "Canceled"].includes(payment)) return false;
  return ["Dikonfirmasi", "Confirmed"].includes(status) || canCompleteOrder(status, payment);
}

export function needsDriver(order = {}) {
  const service = String(order.serviceType || order.rentalType || order.service || "")
    .toLowerCase()
    .replace(/[_-]/g, " ");
  const serviceWithDriver = /sopir|supir|driver/.test(service) && !/tanpa|without|\bno\b/.test(service);
  const driverFlag = order.needsDriver ?? order.withDriver ?? order.isWithDriver;
  const driverFee = Number(order.driverFee ?? order.driverPrice ?? 0);

  return (
    driverFlag === true ||
    ["true", "1", "yes", "ya"].includes(String(driverFlag).toLowerCase()) ||
    serviceWithDriver ||
    driverFee > 0
  );
}
