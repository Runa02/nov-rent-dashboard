import {
  collection, doc, getDocsFromServer, query, runTransaction, serverTimestamp, where,
} from "firebase/firestore";
import { db } from "../../../config/firebase.js";
import { canCompleteOrder, getOrderStatus, getPaymentStatus } from "../orders/status.js";

export function carStatus(car) {
  const status = String(car.status || "").trim().toLowerCase();
  if (["servis", "maintenance"].includes(status)) return "Servis";
  if (["disewa", "rented"].includes(status)) return "Disewa";
  if (status && !["tersedia", "available"].includes(status)) return car.status;
  return car.rentalOrderId || car.isAvailable === false ? "Disewa" : "Tersedia";
}

export function paymentOrderId(snapshot) {
  return String(snapshot.data()?.orderId || snapshot.id);
}

export function isRentingOrder(order, payment) {
  return canCompleteOrder(getOrderStatus(order), getPaymentStatus(order, payment));
}

export function rentalUpdate(car, orderId, completing = false) {
  const status = carStatus(car);
  if (orderId) {
    if (status !== "Tersedia" && status !== "Disewa") return null;
    if (car.rentalOrderId === orderId && car.status === "Disewa" && car.isAvailable === false) return null;
    return { status: "Disewa", isAvailable: false, rentalOrderId: orderId };
  }
  if (!car.rentalOrderId && !(completing && status === "Disewa")) return null;
  if (status !== "Tersedia" && status !== "Disewa") return { rentalOrderId: null };
  return { status: "Tersedia", isAvailable: true, rentalOrderId: null };
}

async function readCar(transaction, order) {
  if (!order.carId) return null;
  const snapshot = await transaction.get(doc(db, "cars", String(order.carId)));
  return snapshot.exists() ? snapshot : null;
}

async function findRental(transaction, carSnapshot, excludedOrderId) {
  const orders = await getDocsFromServer(query(collection(db, "orders"), where("carId", "==", carSnapshot.id)));
  const refs = new Map(orders.docs
    .filter((snapshot) => canCompleteOrder(getOrderStatus(snapshot.data()), "Sudah Dibayar"))
    .map(({ id, ref }) => [id, ref]));
  const currentId = carSnapshot.data().rentalOrderId;
  if (currentId && !refs.has(currentId)) refs.set(currentId, doc(db, "orders", currentId));
  refs.delete(excludedOrderId);

  const snapshots = await Promise.all([...refs.values()].map((ref) => transaction.get(ref)));
  const candidates = snapshots.filter((snapshot) => {
    const order = snapshot.data();
    return order && String(order.carId) === carSnapshot.id && canCompleteOrder(getOrderStatus(order), "Sudah Dibayar");
  });
  const active = candidates.find((snapshot) => canCompleteOrder(getOrderStatus(snapshot.data()), ""));
  if (active) return active.id;

  // Older orders may record the paid status only in the linked payment document.
  const payments = new Map();
  const ids = candidates.map(({ id }) => id);
  for (let offset = 0; offset < ids.length; offset += 10) {
    const batch = ids.slice(offset, offset + 10);
    const matches = await getDocsFromServer(query(collection(db, "payments"), where("orderId", "in", batch)));
    for (const snapshot of matches.docs) payments.set(paymentOrderId(snapshot), snapshot.ref);
  }
  const paidOrders = await Promise.all(candidates.map(async (snapshot) => {
    const payment = await transaction.get(payments.get(snapshot.id) || doc(db, "payments", snapshot.id));
    const matched = paymentOrderId(payment) === snapshot.id ? payment.data() : undefined;
    return isRentingOrder(snapshot.data(), matched) ? snapshot.id : null;
  }));
  return paidOrders.find(Boolean) || null;
}

function prepareWrite(snapshot, orderId, completing) {
  const update = rentalUpdate(snapshot.data(), orderId, completing);
  return update && { ref: snapshot.ref, data: { ...update, updatedAt: serverTimestamp() } };
}

export async function prepareCarReservation(transaction, orderSnapshot, payment) {
  const order = orderSnapshot.data();
  const car = await readCar(transaction, order);
  if (!car) throw new Error("Kendaraan pesanan tidak ditemukan di Armada.");

  const existingRental = await findRental(transaction, car, orderSnapshot.id);
  const status = carStatus(car.data());
  const alreadyRenting = isRentingOrder(order, payment);
  const available = status === "Tersedia" && !existingRental;
  const sameRental = alreadyRenting && ["Tersedia", "Disewa"].includes(status);
  if (!available && !sameRental) {
    throw new Error("Kendaraan ini sedang tidak tersedia. Periksa statusnya di Manajemen Armada.");
  }
  return prepareWrite(car, existingRental || orderSnapshot.id);
}

export async function prepareCarRelease(transaction, orderSnapshot) {
  const car = await readCar(transaction, orderSnapshot.data());
  if (!car) return null;
  const remaining = await findRental(transaction, car, orderSnapshot.id);
  return prepareWrite(car, remaining, true);
}

export async function syncCarRental(carRef) {
  await runTransaction(db, async (transaction) => {
    const car = await transaction.get(carRef);
    if (!car.exists()) return;
    const current = await findRental(transaction, car);
    const write = prepareWrite(car, current);
    if (write) transaction.update(write.ref, write.data);
  });
}
