
import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";

import { db } from "../../../config/firebase.js";
import { isConfirmedOrder } from "./status.js";

const normalize = (value) =>
  String(value || "").trim().toLowerCase();

const driverName = (driver) =>
  driver.name ||
  driver.legalName ||
  driver.fullName ||
  driver.id;

const isReady = (driver) =>
  ["available", "siap jalan"].includes(
    normalize(driver.status)
  );

const isWorking = (driver) =>
  ["working", "sedang bertugas", "bertugas"].includes(
    normalize(driver.status)
  );

const ownedBy = (driver, orderId) =>
  driver.assignmentOrderId === orderId;

export const isReservedDriverStatus = (status) =>
  normalize(status) === "reserved";

const canAssign = (driver, orderId, hasOrderLink) => {
  if (
    driver.assignmentOrderId &&
    !ownedBy(driver, orderId)
  ) {
    return false;
  }

  if (
    driver.isReserved ||
    isReservedDriverStatus(driver.status)
  ) {
    return ownedBy(driver, orderId) || hasOrderLink;
  }

  return (
    isReady(driver) ||
    (ownedBy(driver, orderId) && isWorking(driver))
  );
};

const isFinished = (order) =>
  [
    "selesai",
    "completed",
    "dibatalkan",
    "cancelled",
    "canceled",
    "rejected",
    "ditolak",
  ].includes(normalize(order.orderStatus));

const isConfirmed = (order) =>
  !isFinished(order) &&
  (
    isConfirmedOrder(order) ||
    ["confirmed", "dikonfirmasi", "lunas", "active", "aktif"]
      .includes(normalize(order.orderStatus))
  );

const isWaitingOrder = (order) => {
  const status = normalize(order.orderStatus);

  return (
    normalize(order.serviceType) === "dengan_sopir" &&
    !order.driverId &&
    !order.driverName &&
    !order.driverSnapshot &&
    Boolean(order.userId) &&
    !isFinished(order) &&
    normalize(order.documentReviewStatus) !== "rejected" &&
    (
      [
        "menunggu_verifikasi",
        "pending_verification",
        "pending",
      ].includes(status) ||
      isConfirmed(order)
    )
  );
};

function makeDriverSnapshot(driver, id) {
  return {
    name: driverName({ ...driver, id }),
    phone: driver.phone || "",
    photoUrl: driver.photo || driver.photoUrl || "",
  };
}

// ==========================================
// CARI DRIVER YANG SUDAH TERKAIT PESANAN
// ==========================================

export function findOrderDriverId(
  orderId,
  order,
  drivers
) {
  if (order.driverId) {
    return String(order.driverId);
  }

  const owned = drivers.filter((driver) =>
    ownedBy(driver, orderId)
  );

  if (owned.length) {
    return owned.length === 1
      ? owned[0].id
      : null;
  }

  const name = normalize(order.driverName);

  if (!name) return null;

  const matches = drivers.filter(
    (driver) =>
      normalize(driverName(driver)) === name
  );

  return matches.length === 1
    ? matches[0].id
    : null;
}

// ==========================================
// PERBAIKAN DATA PENUGASAN LAMA
// ==========================================

export function confirmedDriverRepairs(
  orderSnapshots,
  drivers
) {
  const confirmedByDriver = new Map();

  for (const snapshot of orderSnapshots) {
    const order = snapshot.data();

    if (!isConfirmed(order)) continue;

    const id = findOrderDriverId(
      snapshot.id,
      order,
      drivers
    );

    if (!id) continue;

    const matches =
      confirmedByDriver.get(id) || [];

    matches.push(snapshot);

    confirmedByDriver.set(id, matches);
  }

  return drivers.flatMap((driver) => {
    const orders =
      confirmedByDriver.get(driver.id) || [];

    const order =
      orders.length === 1
        ? orders[0]
        : orders.find((snapshot) =>
            ownedBy(driver, snapshot.id)
          );

    if (
      !order ||
      !canAssign(
        driver,
        order.id,
        String(order.data().driverId) === driver.id
      )
    ) {
      return [];
    }

    if (
      isWorking(driver) &&
      ownedBy(driver, order.id) &&
      driver.trip &&
      order.data().driverId === driver.id &&
      order.data().dispatchState === "working"
    ) {
      return [];
    }

    return [
      {
        orderRef: order.ref,
        driverId: driver.id,
      },
    ];
  });
}

// ==========================================
// INFORMASI PERJALANAN
// ==========================================

function tripDetails(order, booking) {
  const customer =
    order.customer || order.user || {};

  const vehicle =
    order.vehicle || order.car || {};

  const location = (value) =>
    typeof value === "string"
      ? value
      : value?.address || value?.name || "";

  return {
    guest:
      order.customerName ||
      order.userName ||
      customer.name ||
      order.name ||
      booking?.customer ||
      "Pelanggan",

    guestPhone: String(
      order.customerPhone ||
      order.userPhone ||
      customer.phone ||
      order.phone ||
      ""
    ),

    car:
      order.vehicleName ||
      order.carName ||
      vehicle.name ||
      booking?.car ||
      "",

    plate:
      order.plateNumber ||
      order.plate ||
      vehicle.plateNumber ||
      booking?.plate ||
      "",

    from: location(order.pickupLocation),

    to:
      location(order.destination) ||
      location(order.destinationAddress) ||
      location(order.dropoffLocation) ||
      location(order.deliveryAddress),

    start:
      order.startDate ||
      order.pickupDate ||
      order.rentalStart ||
      null,

    end:
      order.endDate ||
      order.returnDate ||
      order.rentalEnd ||
      null,
  };
}

// ==========================================
// NOTIFIKASI DRIVER
// ==========================================

function notifyDriverAssigned(
  transaction,
  orderId,
  order,
  name
) {
  if (!order.userId) return;

  transaction.set(
    doc(db, "notifications", `${orderId}_driver`),
    {
      userId: order.userId,
      orderId,
      title: "Sopir telah tersedia",
      message:
        `Sopir ${name} telah ditugaskan untuk pesanan ` +
        `${order.orderNumber || orderId}.`,
      type: "driver",
      isRead: false,
      read: false,
      createdAt: serverTimestamp(),
    }
  );
}

// ==========================================
// TUGASKAN DRIVER
// ==========================================

function assignWorkingDriver(
  transaction,
  snapshot,
  orderId,
  order,
  booking
) {
  const driver = snapshot.data();

  const driverInfo = makeDriverSnapshot(
    driver,
    snapshot.id
  );

  if (
    driver.status !== "working" ||
    !ownedBy(driver, orderId) ||
    !driver.trip
  ) {
    transaction.update(snapshot.ref, {
      status: "working",
      assignmentOrderId: orderId,
      trip: tripDetails(order, booking),
      updatedAt: serverTimestamp(),
    });
  }

  return {
    driverId: snapshot.id,
    driverName: driverInfo.name,
    driverSnapshot: driverInfo,
    dispatchState: "working",
  };
}

// ==========================================
// PENUGASAN SAAT KONFIRMASI ADMIN
// ==========================================

export async function assignDriverOnConfirmation(
  transaction,
  orderId,
  order,
  booking
) {
  const [driverSnapshots, orderSnapshots] =
    await Promise.all([
      getDocs(collection(db, "drivers")),
      getDocs(collection(db, "orders")),
    ]);

  const drivers = driverSnapshots.docs.map(
    (snapshot) => ({
      ...snapshot.data(),
      id: snapshot.id,
    })
  );

  const assignedId = findOrderDriverId(
    orderId,
    order,
    drivers
  );

  if (
    !assignedId &&
    (
      order.driverName ||
      drivers.some((driver) =>
        ownedBy(driver, orderId)
      )
    )
  ) {
    throw new Error(
      "Penugasan sopir tidak dapat dipastikan. Periksa data sopir pesanan ini."
    );
  }

  const occupied = new Set(
    orderSnapshots.docs.flatMap((snapshot) => {
      if (
        snapshot.id === orderId ||
        !isConfirmed(snapshot.data())
      ) {
        return [];
      }

      const id = findOrderDriverId(
        snapshot.id,
        snapshot.data(),
        drivers
      );

      return id ? [id] : [];
    })
  );

  const candidates = assignedId
    ? [assignedId]
    : drivers
        .filter(
          (driver) =>
            isReady(driver) &&
            !driver.assignmentOrderId &&
            !driver.isReserved
        )
        .map((driver) => driver.id);

  for (const id of candidates) {
    if (occupied.has(id)) continue;

    const snapshot = await transaction.get(
      doc(db, "drivers", id)
    );

    if (!snapshot.exists()) continue;

    const driver = snapshot.data();

    if (
      !canAssign(
        driver,
        orderId,
        String(order.driverId) === id
      )
    ) {
      continue;
    }

    const assignment = assignWorkingDriver(
      transaction,
      snapshot,
      orderId,
      order,
      booking
    );

    if (!assignedId) {
      notifyDriverAssigned(
        transaction,
        orderId,
        order,
        assignment.driverName
      );
    }

    return assignment;
  }

  // Pertahankan penugasan lama jika bermasalah.
  // Jangan menghapus hubungan driver secara diam-diam.
  if (assignedId) {
    throw new Error(
      "Sopir pesanan ini sedang tidak tersedia atau sudah terikat ke pesanan lain."
    );
  }

  // Jika belum mendapatkan sopir,
  // konfirmasi pesanan tetap dapat dilanjutkan.
  return {
    driverId: null,
    driverName: null,
    driverSnapshot: null,
    dispatchState: "waiting_driver",
  };
}

// ==========================================
// SINKRONISASI DRIVER
// ==========================================

export async function syncConfirmedDriver(
  orderRef,
  driverId
) {
  return runTransaction(
    db,
    async (transaction) => {
      const orderSnapshot =
        await transaction.get(orderRef);

      if (
        !orderSnapshot.exists() ||
        !isConfirmed(orderSnapshot.data())
      ) {
        return;
      }

      const order = orderSnapshot.data();

      const snapshot = await transaction.get(
        doc(db, "drivers", driverId)
      );

      if (!snapshot.exists()) return;

      const driver = snapshot.data();

      if (
        !canAssign(
          driver,
          orderRef.id,
          String(order.driverId) === driverId
        )
      ) {
        return;
      }

      const stillLinked = order.driverId
        ? String(order.driverId) === driverId
        : ownedBy(driver, orderRef.id) ||
          normalize(order.driverName) ===
            normalize(
              driverName({
                ...driver,
                id: driverId,
              })
            );

      if (!stillLinked) return;

      const assignment = assignWorkingDriver(
        transaction,
        snapshot,
        orderRef.id,
        order
      );

      if (
        order.driverId !== assignment.driverId ||
        order.dispatchState !== assignment.dispatchState ||
        !order.driverSnapshot
      ) {
        transaction.update(orderRef, {
          ...assignment,
          updatedAt: serverTimestamp(),
        });
      }
    }
  );
}

// ==========================================
// LEPASKAN DRIVER SETELAH SELESAI
// ==========================================

export async function releaseOrderDriver(
  transaction,
  orderId
) {
  const assignments = await getDocs(
    query(
      collection(db, "drivers"),
      where("assignmentOrderId", "==", orderId)
    )
  );

  const drivers = await Promise.all(
    assignments.docs.map(({ ref }) =>
      transaction.get(ref)
    )
  );

  const releasedIds = [];

  for (const snapshot of drivers) {
    if (
      !snapshot.exists() ||
      !ownedBy(snapshot.data(), orderId)
    ) {
      continue;
    }

    const driver = snapshot.data();

    const canRelease =
      isWorking(driver) ||
      isReservedDriverStatus(driver.status);

    transaction.update(snapshot.ref, {
      assignmentOrderId: null,
      trip: null,
      ...(canRelease
        ? {
            status: "available",
            isReserved: false,
          }
        : {}),
      updatedAt: serverTimestamp(),
    });

    if (canRelease) {
      releasedIds.push(snapshot.id);
    }
  }

  return releasedIds;
}

// ==========================================
// AUTO ASSIGN PESANAN MENUNGGU SOPIR
// ==========================================

export async function autoAssignWaitingOrder(
  driverId
) {
  const [orderSnapshots, driverSnapshots] =
    await Promise.all([
      getDocs(collection(db, "orders")),
      getDocs(collection(db, "drivers")),
    ]);

  const drivers = driverSnapshots.docs.map(
    (snapshot) => ({
      ...snapshot.data(),
      id: snapshot.id,
    })
  );

  // Hindari driver yang masih tercatat
  // dalam pesanan aktif lama.
  const occupied = orderSnapshots.docs.some(
    (snapshot) => {
      const order = snapshot.data();

      if (isFinished(order)) return false;

      return (
        findOrderDriverId(
          snapshot.id,
          order,
          drivers
        ) === driverId
      );
    }
  );

  if (occupied) return false;

  const createdTime = (snapshot) => {
    const order = snapshot.data();

    return (
      (order.createdAt || order.created_at)
        ?.toMillis?.() || 0
    );
  };

  const waitingOrders = orderSnapshots.docs
    .filter((snapshot) =>
      isWaitingOrder(snapshot.data())
    )
    .sort(
      (a, b) => createdTime(a) - createdTime(b)
    );

  const driverRef = doc(
    db,
    "drivers",
    driverId
  );

  for (const candidate of waitingOrders) {
    const assigned = await runTransaction(
      db,
      async (transaction) => {
        const driverSnap =
          await transaction.get(driverRef);

        const orderSnap =
          await transaction.get(candidate.ref);

        if (
          !driverSnap.exists() ||
          !orderSnap.exists()
        ) {
          return false;
        }

        const driver = driverSnap.data();
        const order = orderSnap.data();

        if (
          !isReady(driver) ||
          driver.assignmentOrderId ||
          driver.isReserved ||
          !isWaitingOrder(order)
        ) {
          return false;
        }

        const confirmed = isConfirmed(order);

        const driverInfo = makeDriverSnapshot(
          driver,
          driverId
        );

        transaction.update(driverRef, {
          status: confirmed
            ? "working"
            : "reserved",

          assignmentOrderId: candidate.id,

          trip: confirmed
            ? tripDetails(order)
            : null,

          updatedAt: serverTimestamp(),
        });

        transaction.update(candidate.ref, {
          driverId,
          driverName: driverInfo.name,
          driverSnapshot: driverInfo,

          dispatchState: confirmed
            ? "working"
            : "reserved",

          updatedAt: serverTimestamp(),
        });

        notifyDriverAssigned(
          transaction,
          candidate.id,
          order,
          driverInfo.name
        );

        return true;
      }
    );

    if (assigned) return true;
  }

  return false;
}
