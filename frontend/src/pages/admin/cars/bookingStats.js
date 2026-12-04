import { getOrderUserId } from "../orders/customer.js";

export function countCarBookings(orderSnapshots) {
  const bookingsByCar = new Map();

  for (const snapshot of orderSnapshots) {
    const order = snapshot.data();
    if (!order.carId) continue;

    const carId = String(order.carId);
    const booking = bookingsByCar.get(carId) ?? { total: 0, customerIds: new Set() };
    booking.total += 1;

    const customerId = getOrderUserId(order);
    if (customerId) booking.customerIds.add(String(customerId));
    bookingsByCar.set(carId, booking);
  }

  return bookingsByCar;
}
