import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { createApp } from "../src/app.js";
import { createTestFixture } from "./fixtures/testSeed.js";

let mongoServer;
let app;
let fx;

async function loginAs(email, password = "TestPass123") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data;
}

describe("Billing, Auto-Bill Sync, Split Payments & Cancellation Edge Cases", () => {
  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri());
    app = createApp();
    fx = await createTestFixture();
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("1. Auto-generates bill on request_bill, recalculates when extra dish is ordered, and handles partial + final settlement", async () => {
    const reception = await loginAs("reception@alpha.test");
    const dish1 = fx.menuItems[0]; // 420
    const dish2 = fx.menuItems[1]; // 240

    // Customer places Order #1 on T01 (420)
    const ord1 = await request(app)
      .post("/api/v1/public/table/tbl-test-01/orders")
      .send({ items: [{ menuItemId: String(dish1._id), quantity: 1 }] });
    expect(ord1.status).toBe(201);

    // Customer taps "Request Bill" -> auto-generates consolidated bill (420 + 5% GST 21 + 5% SC 21 = 462)
    const reqBillRes = await request(app)
      .post("/api/v1/public/table/tbl-test-01/service-requests")
      .send({ type: "request_bill" });
    expect(reqBillRes.status).toBe(201);

    const t01 = fx.tables.find((t) => t.tableNumber === "T01");
    const activeBill1 = await request(app)
      .get(`/api/v1/bills/table/${t01._id}/active`)
      .set("Authorization", `Bearer ${reception.token}`);
    expect(activeBill1.status).toBe(200);
    expect(activeBill1.body.data.subtotal).toBe(420);
    expect(activeBill1.body.data.grandTotal).toBe(462);

    // Customer orders an extra drink before paying -> unpaid bill auto-recalculates (420 + 240 = 660; +10% = 726)
    const ord2 = await request(app)
      .post("/api/v1/public/table/tbl-test-01/orders")
      .send({ items: [{ menuItemId: String(dish2._id), quantity: 1 }] });
    expect(ord2.status).toBe(201);

    const activeBill2 = await request(app)
      .get(`/api/v1/bills/table/${t01._id}/active`)
      .set("Authorization", `Bearer ${reception.token}`);
    expect(activeBill2.body.data.subtotal).toBe(660);
    expect(activeBill2.body.data.grandTotal).toBe(726);

    // Waiter marks both orders Served before final checkout
    const waiter1 = await loginAs("waiter1@alpha.test");
    await request(app)
      .patch(`/api/v1/orders/${ord1.body.data._id}/status`)
      .set("Authorization", `Bearer ${waiter1.token}`)
      .send({ status: "Served" });
    await request(app)
      .patch(`/api/v1/orders/${ord2.body.data._id}/status`)
      .set("Authorization", `Bearer ${waiter1.token}`)
      .send({ status: "Served" });

    // Split payment: 300 cash -> bill becomes partial, table NOT Cleaning yet
    const part1 = await request(app)
      .post("/api/v1/payments/manual")
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ billId: activeBill2.body.data._id, method: "cash", amount: 300 });
    expect(part1.status).toBe(201);
    expect(part1.body.data.bill.status).toBe("partial");
    expect(part1.body.data.table).toBeNull();

    // Remaining 426 via UPI -> bill becomes paid, table moves to Cleaning
    const part2 = await request(app)
      .post("/api/v1/payments/manual")
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ billId: activeBill2.body.data._id, method: "upi" });
    expect(part2.status).toBe(201);
    expect(part2.body.data.bill.status).toBe("paid");
    expect(part2.body.data.bill.paidAmount).toBe(726);
    expect(part2.body.data.table.status).toBe("Cleaning");

    // Paying again on already-paid bill fails
    const overpay = await request(app)
      .post("/api/v1/payments/manual")
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ billId: activeBill2.body.data._id, method: "cash" });
    expect(overpay.status).toBe(400);
    expect(overpay.body.error.code).toBe("BILL_NOT_PAYABLE");
  });

  it("2. Recalculates subtotal on item cancellation and voids unpaid bill if all session items are cancelled", async () => {
    const reception = await loginAs("reception@alpha.test");
    const dish1 = fx.menuItems[0]; // 420
    const dish2 = fx.menuItems[1]; // 240

    const ordRes = await request(app)
      .post("/api/v1/public/table/tbl-test-02/orders")
      .send({
        items: [
          { menuItemId: String(dish1._id), quantity: 1 },
          { menuItemId: String(dish2._id), quantity: 1 }
        ]
      });
    expect(ordRes.status).toBe(201);
    const order = ordRes.body.data;

    // Generate bill for T02 (660 + 10% = 726)
    const t02 = fx.tables.find((t) => t.tableNumber === "T02");
    const billRes = await request(app)
      .post("/api/v1/bills/generate")
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ tableId: String(t02._id) });
    expect(billRes.status).toBe(201);
    expect(billRes.body.data.grandTotal).toBe(726);

    // Reception cancels the 420 dish -> subtotal becomes 240, bill recalculates to 264
    const cancelItem1 = await request(app)
      .patch(`/api/v1/orders/${order._id}/items/${order.items[0]._id}`)
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ status: "cancelled" });
    expect(cancelItem1.status).toBe(200);
    expect(cancelItem1.body.data.subtotal).toBe(240);

    const updatedBill = await request(app)
      .get(`/api/v1/bills/${billRes.body.data._id}`)
      .set("Authorization", `Bearer ${reception.token}`);
    expect(updatedBill.body.data.subtotal).toBe(240);
    expect(updatedBill.body.data.grandTotal).toBe(264);

    // Reception cancels the remaining dish -> order becomes Cancelled, bill becomes void, table returns to Occupied
    const cancelItem2 = await request(app)
      .patch(`/api/v1/orders/${order._id}/items/${order.items[1]._id}`)
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ status: "cancelled" });
    expect(cancelItem2.status).toBe(200);
    expect(cancelItem2.body.data.status).toBe("Cancelled");

    const voidedBill = await request(app)
      .get(`/api/v1/bills/${billRes.body.data._id}`)
      .set("Authorization", `Bearer ${reception.token}`);
    expect(voidedBill.body.data.status).toBe("void");

    // Paying a voided bill must fail
    const payVoid = await request(app)
      .post("/api/v1/payments/manual")
      .set("Authorization", `Bearer ${reception.token}`)
      .send({ billId: billRes.body.data._id, method: "cash" });
    expect(payVoid.status).toBe(400);
  });

  it("3. Keeps pay-before-cook orders visible on standalone KDS until cooked & served, then transitions table to Cleaning", async () => {
    const waiter2 = await loginAs("waiter2@alpha.test");
    const dish1 = fx.menuItems[0]; // 420
    const kdsToken = fx.branchDowntown.kdsToken;
    expect(kdsToken).toBeTruthy();

    // Customer places order on T06 and pays online immediately BEFORE kitchen starts cooking
    const ordRes = await request(app)
      .post("/api/v1/public/table/tbl-test-06/orders")
      .send({ items: [{ menuItemId: String(dish1._id), quantity: 1 }] });
    expect(ordRes.status).toBe(201);
    const orderId = ordRes.body.data._id;

    const intentRes = await request(app).post("/api/v1/public/table/tbl-test-06/pay/create-intent");
    expect(intentRes.status).toBe(200);

    const verifyRes = await request(app)
      .post("/api/v1/public/table/tbl-test-06/pay/verify")
      .send({
        providerOrderId: intentRes.body.data.providerOrderId,
        signature: intentRes.body.data.sandboxSignatureToken
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.bill.status).toBe("paid");
    // Table stays Serving (not Cleaning) because food is still in Kitchen!
    expect(verifyRes.body.data.table.status).toBe("Serving");

    // Standalone KDS still sees the paid ticket!
    const kdsRes = await request(app).get(`/api/v1/public/kds/${kdsToken}`);
    expect(kdsRes.status).toBe(200);
    const kdsOrder = kdsRes.body.data.orders.find((o) => o._id === orderId);
    expect(kdsOrder).toBeTruthy();
    expect(kdsOrder.isPaid).toBe(true);
    expect(kdsOrder.status).toBe("Confirmed");

    // Chef marks Ready via standalone KDS
    const kdsReady = await request(app)
      .patch(`/api/v1/public/kds/${kdsToken}/orders/${orderId}/status`)
      .send({ status: "Ready" });
    expect(kdsReady.status).toBe(200);
    expect(kdsReady.body.data.status).toBe("Ready");

    // Waiter marks Served -> now session closes and Table T06 moves to Cleaning
    const servedRes = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${waiter2.token}`)
      .send({ status: "Served" });
    expect(servedRes.status).toBe(200);

    const t06Res = await request(app)
      .get("/api/v1/tables")
      .set("Authorization", `Bearer ${waiter2.token}`);
    const t06 = t06Res.body.data.find((t) => t.tableNumber === "T06");
    expect(t06.status).toBe("Cleaning");
  });
});
