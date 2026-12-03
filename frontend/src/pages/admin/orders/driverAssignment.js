import { collection, doc, getDocs, query, runTransaction, serverTimestamp, where } from "firebase/firestore";
import { db } from "../../../config/firebase.js";
import { isConfirmedOrder } from "./status.js";

const normalize = (value) => String(value || "").trim().toLowerCase();
const driverName = (driver) => driver.name || driver.legalName || driver.fullName || driver.id;
const isReady = (driver) => ["available", "siap jalan"].includes(normalize(driver.status));
const isWorking = (driver) => ["working", "sedang bertugas", "bertugas"].includes(normalize(driver.status));
const ownedBy = (driver, orderId) => driver.assignmentOrderId === orderId;

export const isReservedDriverStatus = (status) => normalize(status) === "reserved";

const canAssign = (driver, orderId, hasOrderLink) => {
  if (driver.assignmentOrderId && !ownedBy(driver, orderId)) return false;
  if (driver.isReserved || isReservedDriverStatus(driver.status)) return hasOrderLink;
  return isReady(driver) || (ownedBy(driver, orderId) && isWorking(driver));
};

export function findOrderDriverId(orderId, order, drivers) {
  if (order.driverId) return String(order.driverId);
  const owned = drivers.filter((driver) => ownedBy(driver, orderId));
  if (owned.length) return owned.length === 1 ? owned[0].id : null;

  const name = normalize(order.driverName);
  if (!name) return null;
  const matches = drivers.filter((driver) => normalize(driverName(driver)) === name);
  return matches.length === 1 ? matches[0].id : null;
}

export function confirmedDriverRepairs(orderSnapshots, drivers) {
  const confirmedByDriver = new Map();
  for (const snapshot of orderSnapshots) {
    const order = snapshot.data();
    if (!isConfirmedOrder(order)) continue;
    const id = findOrderDriverId(snapshot.id, order, drivers);
    if (!id) continue;
    const matches = confirmedByDriver.get(id) || [];
    matches.push(snapshot);
    confirmedByDriver.set(id, matches);
  }

  return drivers.flatMap((driver) => {
    const orders = confirmedByDriver.get(driver.id) || [];
    const order = orders.length === 1 ? orders[0] : orders.find((snapshot) => ownedBy(driver, snapshot.id));
    if (!order || !canAssign(driver, order.id, String(order.data().driverId) === driver.id)) return [];
    if (isWorking(driver) && ownedBy(driver, order.id) && driver.trip &&
      order.data().driverId === driver.id && order.data().dispatchState === "working") return [];
    return [{ orderRef: order.ref, driverId: driver.id }];
  });
}

function tripDetails(order, booking) {
  const customer = order.customer || order.user || {};
  const vehicle = order.vehicle || order.car || {};
  const location = (value) => typeof value === "string" ? value : value?.address || value?.name || "";
  return {
    guest: order.customerName || order.userName || customer.name || order.name || booking?.customer || "Pelanggan",
    guestPhone: String(order.customerPhone || order.userPhone || customer.phone || order.phone || ""),
    car: order.vehicleName || order.carName || vehicle.name || booking?.car || "",
    plate: order.plateNumber || order.plate || vehicle.plateNumber || booking?.plate || "",
    from: location(order.pickupLocation),
    to: location(order.destination) || location(order.destinationAddress) || location(order.dropoffLocation) || location(order.deliveryAddress),
    start: order.startDate || order.pickupDate || order.rentalStart || null,
    end: order.endDate || order.returnDate || order.rentalEnd || null,
  };
}

function assignWorkingDriver(transaction, snapshot, orderId, order, booking) {
  const driver = snapshot.data();
  if (driver.status !== "working" || !ownedBy(driver, orderId) || !driver.trip) {
    transaction.update(snapshot.ref, {
      status: "working",
      assignmentOrderId: orderId,
      trip: tripDetails(order, booking),
      updatedAt: serverTimestamp(),
    });
  }
  return { driverId: snapshot.id, driverName: driverName({ ...driver, id: snapshot.id }), dispatchState: "working" };
}

export async function assignDriverOnConfirmation(transaction, orderId, order, booking) {
  const [driverSnapshots, orderSnapshots] = await Promise.all([
    getDocs(collection(db, "drivers")),
    getDocs(collection(db, "orders")),
  ]);
  const drivers = driverSnapshots.docs.map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }));
  const assignedId = findOrderDriverId(orderId, order, drivers);
  if (!assignedId && (order.driverName || drivers.some((driver) => ownedBy(driver, orderId)))) {
    throw new Error("Penugasan sopir tidak dapat dipastikan. Periksa data sopir pesanan ini.");
  }

  // Older confirmed orders may have a driver link without a lock on the driver document.
  const occupied = new Set(orderSnapshots.docs.flatMap((snapshot) => {
    if (snapshot.id === orderId || !isConfirmedOrder(snapshot.data())) return [];
    const driverId = findOrderDriverId(snapshot.id, snapshot.data(), drivers);
    return driverId ? [driverId] : [];
  }));
  const candidates = assignedId ? [assignedId] : drivers.filter((driver) => isReady(driver) && !driver.assignmentOrderId).map((driver) => driver.id);
  for (const id of candidates) {
    if (occupied.has(id)) continue;
    const snapshot = await transaction.get(doc(db, "drivers", id));
    if (snapshot.exists() && canAssign(snapshot.data(), orderId, String(order.driverId) === id)) {
      return assignWorkingDriver(transaction, snapshot, orderId, order, booking);
    }
  }
  throw new Error(assignedId
    ? "Sopir pesanan ini sedang tidak tersedia atau sudah terikat ke pesanan lain."
    : "Belum ada sopir siap jalan untuk pesanan ini.");
}

export async function syncConfirmedDriver(orderRef, driverId) {
  return runTransaction(db, async (transaction) => {
    const orderSnapshot = await transaction.get(orderRef);
    if (!orderSnapshot.exists() || !isConfirmedOrder(orderSnapshot.data())) return;
    const order = orderSnapshot.data();
    const snapshot = await transaction.get(doc(db, "drivers", driverId));
    if (!snapshot.exists()) return;
    const driver = snapshot.data();
    if (!canAssign(driver, orderRef.id, String(order.driverId) === driverId)) return;

    const stillLinked = order.driverId
      ? String(order.driverId) === driverId
      : ownedBy(driver, orderRef.id) || normalize(order.driverName) === normalize(driverName({ ...driver, id: driverId }));
    if (!stillLinked) return;

    const assignment = assignWorkingDriver(transaction, snapshot, orderRef.id, order);
    if (order.driverId !== assignment.driverId || order.dispatchState !== assignment.dispatchState) {
      transaction.update(orderRef, { ...assignment, updatedAt: serverTimestamp() });
    }
  });
}

export async function releaseOrderDriver(transaction, orderId) {
  const assignments = await getDocs(query(collection(db, "drivers"), where("assignmentOrderId", "==", orderId)));
  const drivers = await Promise.all(assignments.docs.map(({ ref }) => transaction.get(ref)));
  for (const snapshot of drivers) {
    if (!snapshot.exists() || !ownedBy(snapshot.data(), orderId)) continue;
    transaction.update(snapshot.ref, {
      assignmentOrderId: null,
      trip: null,
      ...(isWorking(snapshot.data()) ? { status: "available" } : {}),
      updatedAt: serverTimestamp(),
    });
  }
}
