import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../../../config/firebase.js";

const referenceFields = ["orderId", "orderNumber", "bookingId"];
const payloadKeys = [...referenceFields, "order_id", "order_number", "booking_id"];

function validReference(value) {
  if (typeof value !== "string") return null;
  const reference = value.trim().replace(/^#/, "");
  return /^[a-z0-9_-]{1,128}$/i.test(reference) ? reference : null;
}

function readReference(code) {
  const text = code.trim();
  const direct = validReference(text);
  if (direct) return direct;

  try {
    if (text.startsWith("{")) {
      const data = JSON.parse(text);
      return payloadKeys.map((key) => validReference(data[key])).find(Boolean) || null;
    }

    const url = new URL(text, "https://novrent.invalid");
    const queryKeys = url.pathname === "/admin/orders" ? ["detail", ...payloadKeys] : payloadKeys;
    const reference = queryKeys.map((key) => validReference(url.searchParams.get(key))).find(Boolean);
    if (reference) return reference;

    const match = url.pathname.match(/\/(?:orders?|bookings?|pesanan)\/([^/]+)(?:\/(?:confirm|detail))?\/?$/i);
    return match ? validReference(decodeURIComponent(match[1])) : null;
  } catch {
    return null;
  }
}

function pickupResult(snapshot) {
  const method = String(snapshot.data().deliveryMethod || "")
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/g, " ");
  if (["ambil sendiri", "ambil di counter", "ambil di konter", "pickup", "self pickup", "counter", "pickup at counter"].includes(method)) {
    return { id: snapshot.id };
  }
  return { message: "Scan QR hanya untuk pesanan Ambil Sendiri di counter." };
}

export async function resolveOrderQr(code) {
  const reference = readReference(code);
  if (!reference) return { message: "QR ini tidak berisi ID pesanan yang valid." };

  const byId = await getDoc(doc(db, "orders", reference));
  if (byId.exists()) return pickupResult(byId);

  const orders = collection(db, "orders");
  const results = await Promise.all(referenceFields.map((field) =>
    getDocs(query(orders, where(field, "==", reference), limit(2))),
  ));
  const matches = new Map(results.flatMap(({ docs }) => docs.map((snapshot) => [snapshot.id, snapshot])));
  if (!matches.size) return { message: "Pesanan dari QR ini tidak ditemukan." };
  if (matches.size > 1) return { message: "ID pada QR cocok dengan lebih dari satu pesanan." };
  return pickupResult(matches.values().next().value);
}
