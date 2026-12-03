import { collection, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { useToast } from "../../../components/Toast.jsx";
import { db } from "../../../config/firebase.js";
import { isRentingOrder, paymentOrderId, rentalUpdate, syncCarRental } from "./rentalAvailability.js";

export default function useCarRentalSync(isAdmin, orderSnapshots) {
  const { showToast } = useToast();
  const [cars, setCars] = useState(null);
  const [payments, setPayments] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    const onError = (error) => {
      console.error("Gagal memuat data sinkronisasi armada:", error);
      showToast("Ketersediaan armada gagal disinkronkan.", "error");
    };
    const stopCars = onSnapshot(collection(db, "cars"), (snapshot) => setCars(snapshot.docs), onError);
    const stopPayments = onSnapshot(collection(db, "payments"), (snapshot) => {
      setPayments(new Map(snapshot.docs.map((payment) => [paymentOrderId(payment), payment.data()])));
    }, onError);
    return () => {
      stopCars();
      stopPayments();
    };
  }, [isAdmin, showToast]);

  useEffect(() => {
    if (!isAdmin || !cars || !orderSnapshots || !payments) return;

    const activeByCar = new Map();
    for (const snapshot of orderSnapshots) {
      const order = snapshot.data();
      if (!order.carId || !isRentingOrder(order, payments.get(snapshot.id))) continue;
      const carId = String(order.carId);
      const active = activeByCar.get(carId) || [];
      active.push(snapshot.id);
      activeByCar.set(carId, active);
    }
    const jobs = cars.filter((snapshot) => {
      const car = snapshot.data();
      const active = activeByCar.get(snapshot.id) || [];
      const orderId = active.includes(car.rentalOrderId) ? car.rentalOrderId : active[0];
      return rentalUpdate(car, orderId);
    });
    if (!jobs.length) return;

    Promise.allSettled(jobs.map(({ ref }) => syncCarRental(ref))).then((results) => {
      const failed = results.filter((result) => result.status === "rejected");
      if (!failed.length) return;
      console.error("Gagal menyinkronkan status armada:", failed.map((result) => result.reason));
      showToast("Ketersediaan armada gagal disinkronkan. Muat ulang untuk mencoba lagi.", "error");
    });
  }, [isAdmin, cars, orderSnapshots, payments, showToast]);
}
