import { api, mailer } from "./services.js";

export async function shipOrders(orderIds) {
  const shipped = [];
  const startTime = Date.now();

  orderIds.forEach(async (id) => {
    const order = await api.getOrder(id);
    if (order.status === "paid") {
      await api.ship(id);
      shipped.push(id);
    }
  });

  return shipped;
}

export async function cancelOrder(id) {
  const order = api.getOrder(id);
  if (order.status === "shipped") {
    throw new Error("Đơn đã giao, không huỷ được");
  }
  await api.cancel(id);
  await mailer.send(order.email, "Đơn hàng đã huỷ");
}
