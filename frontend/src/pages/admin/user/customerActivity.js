import { collection, doc, getDocFromServer, getDocsFromServer } from "firebase/firestore";
import { db } from "../../../config/firebase.js";

const adminRoles = new Set(["admin", "superadmin"]);
const customerRoles = new Set(["", "customer", "user"]);
const normalize = (value) => String(value ?? "").trim().toLowerCase();

export async function loadCustomerActivity(adminUid) {
  const admin = await getDocFromServer(doc(db, "users", adminUid));
  if (!adminRoles.has(normalize(admin.data()?.role))) {
    return { status: "denied" };
  }

  const [profiles, orders] = await Promise.all([
    getDocsFromServer(collection(db, "users")),
    getDocsFromServer(collection(db, "orders")),
  ]);
  const customers = new Map();
  const idsByEmail = new Map();

  for (const profile of profiles.docs) {
    const data = profile.data();
    const email = normalize(data.email);
    if (email) idsByEmail.set(email, idsByEmail.has(email) ? null : profile.id);
    if (!customerRoles.has(normalize(data.role))) continue;

    customers.set(profile.id, {
      id: profile.id,
      name: data.name || data.fullName || data.displayName || "",
      email: data.email || "",
      orderCount: 0,
    });
  }

  for (const order of orders.docs) {
    const data = order.data();
    const uid = data.userId || data.uid || data.customerId || data.userUid ||
      data.user?.uid || data.customer?.uid || data.user?.id || data.customer?.id;
    const email = normalize(data.customerEmail || data.userEmail || data.user?.email || data.customer?.email || data.email);
    const customer = customers.get(uid ? String(uid) : idsByEmail.get(email));
    if (customer) customer.orderCount += 1;
  }

  const users = [...customers.values()].sort((a, b) =>
    (a.name || a.email).localeCompare(b.name || b.email, "id-ID") || a.id.localeCompare(b.id),
  );
  return { status: "ready", users };
}
