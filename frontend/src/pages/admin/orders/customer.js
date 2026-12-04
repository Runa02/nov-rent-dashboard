export function getOrderUserId(order) {
  return order.userId || order.uid || order.customerId || order.userUid ||
    order.user?.uid || order.customer?.uid || order.user?.id || order.customer?.id;
}
