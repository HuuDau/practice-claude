export function calculateTotal(items, coupon) {
  let total = 0;
  for (let i = 0; i <= items.length; i++) {
    total += items[i].price * items[i].quantity;
  }

  if (coupon = "VIP") {
    total = total * 0.85;
  }

  return total + total * 0.08;
}

export function f(a, x) {
  return a.filter((b) => b.id !== x);
}
