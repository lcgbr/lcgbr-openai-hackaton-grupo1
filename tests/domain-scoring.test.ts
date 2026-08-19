import assert from "node:assert/strict";
import test from "node:test";

import {
  calculateEngagementScore,
  rankEngagementSnapshots,
  selectTopEngagedCustomers,
} from "../lib/domain/scoring";
import {
  DEMO_CUSTOMERS,
  DEMO_ENGAGEMENT_SNAPSHOTS,
  DEMO_EVENTS,
  DEMO_MENU_ITEMS,
  DEMO_ORDERS,
  DEMO_REFERENCE_DATE,
} from "../lib/data/seed";

test("a massa sintética tem tamanho e chaves estáveis", () => {
  assert.equal(DEMO_CUSTOMERS.length, 12);
  assert.equal(DEMO_MENU_ITEMS.length, 18);
  assert.equal(DEMO_ORDERS.length, 48);
  assert.equal(new Set(DEMO_ORDERS.map((order) => order.id)).size, 48);
});

test("Herman repetiu a mesma cesta em quatro sextas consecutivas", () => {
  const orders = DEMO_ORDERS.filter((order) => order.customerId === "cust-herman");
  assert.equal(orders.length, 4);
  assert.deepEqual(
    orders.map((order) => new Date(order.placedAt).getUTCDay()),
    [5, 5, 5, 5],
  );
  assert.deepEqual(
    orders.map((order) => order.items.map((item) => item.menuItemId)),
    Array.from({ length: 4 }, () => [
      "pizza-portuguesa-g",
      "pizza-siciliana-g",
      "bebida-coca-2l",
    ]),
  );
  assert.ok(
    orders.every((order) =>
      order.items.some(
        (item) =>
          item.menuItemId === "pizza-portuguesa-g" &&
          Array.isArray(item.customizations.remove) &&
          item.customizations.remove.includes("cebola"),
      ),
    ),
  );
});

test("o score é reproduzível e coloca Herman no primeiro lugar", () => {
  const hermanScore = calculateEngagementScore({
    customerId: "cust-herman",
    orders: DEMO_ORDERS.filter((order) => order.customerId === "cust-herman"),
    events: DEMO_EVENTS.filter((event) => event.customerId === "cust-herman"),
    asOf: DEMO_REFERENCE_DATE,
  });
  assert.equal(hermanScore.score, 77.5);
  assert.equal(hermanScore.components.regularity, 100);

  const ranking = rankEngagementSnapshots(DEMO_ENGAGEMENT_SNAPSHOTS);
  assert.equal(ranking[0].customerId, "cust-herman");
  assert.equal(ranking[0].rank, 1);
});

test("a seleção Top N limita a lista e rejeita limites inválidos", () => {
  const selected = selectTopEngagedCustomers(DEMO_ENGAGEMENT_SNAPSHOTS, 5);
  assert.equal(selected.length, 5);
  assert.equal(selected[0].customerId, "cust-herman");
  assert.throws(
    () => selectTopEngagedCustomers(DEMO_ENGAGEMENT_SNAPSHOTS, 0),
    /topN deve ser um inteiro maior que zero/,
  );
});
