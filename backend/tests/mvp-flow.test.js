import http from "http";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { io as createClientSocket } from "socket.io-client";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectDatabase, disconnectDatabase } from "../src/config/database.js";
import { createApp } from "../src/app.js";
import { initSocketServer, getIO } from "../src/realtime/socket.js";
import { createTestFixture } from "./fixtures/testSeed.js";

let mongoServer;
let httpServer;
let app;
let serverUrl;
let fx;

async function loginAs(email, password = "TestPass123") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data;
}

describe("Multi-Tenant Restaurant Management SaaS — Production Auth & Core Flow", () => {
  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri());

    app = createApp();
    httpServer = http.createServer(app);
    await initSocketServer(httpServer);

    await new Promise((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const { port } = httpServer.address();
        serverUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    fx = await createTestFixture();
  }, 60000);

  afterAll(async () => {
    if (getIO()) {
      await new Promise((resolve) => getIO().close(resolve));
    }
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("1. Enforces strict multi-tenant isolation between Tenant A and Tenant B", async () => {
    const ownerBSession = await loginAs("owner@beta.test");

    const crossBranchRes = await request(app)
      .get("/api/v1/tables")
      .set("Authorization", `Bearer ${ownerBSession.token}`)
      .set("X-Branch-Id", String(fx.branchDowntown._id));

    expect(crossBranchRes.status).toBe(403);

    const ownTablesRes = await request(app)
      .get("/api/v1/tables")
      .set("Authorization", `Bearer ${ownerBSession.token}`);

    expect(ownTablesRes.status).toBe(200);
    expect(ownTablesRes.body.data).toHaveLength(1);
    expect(ownTablesRes.body.data[0].tableNumber).toBe("VB-01");

    const crossMenuPatch = await request(app)
      .patch(`/api/v1/menu/items/${fx.menuItems[0]._id}`)
      .set("Authorization", `Bearer ${ownerBSession.token}`)
      .send({ price: 1 });

    expect(crossMenuPatch.status).toBe(404);
  });

  it("2. Enforces RBAC, waiter scoping, and immediate token revocation on staff suspension", async () => {
    const ownerSession = await loginAs("owner@alpha.test");
    const kitchenSession = await loginAs("kitchen@alpha.test");
    const waiter1Session = await loginAs("waiter1@alpha.test");
    const waiter2Session = await loginAs("waiter2@alpha.test");

    const kitchenBills = await request(app)
      .get("/api/v1/bills")
      .set("Authorization", `Bearer ${kitchenSession.token}`);
    expect(kitchenBills.status).toBe(403);

    const [w1Tables, w2Tables] = await Promise.all([
      request(app).get("/api/v1/tables").set("Authorization", `Bearer ${waiter1Session.token}`),
      request(app).get("/api/v1/tables").set("Authorization", `Bearer ${waiter2Session.token}`)
    ]);

    expect(w1Tables.body.data.map((t) => t.tableNumber)).toEqual(["T01", "T02"]);
    expect(w2Tables.body.data.map((t) => t.tableNumber)).toEqual(["T06"]);

    // Admin suspends Waiter 2 -> existing token must immediately fail with 401
    const staffList = await request(app)
      .get("/api/v1/staff")
      .set("Authorization", `Bearer ${ownerSession.token}`);
    const w2Row = staffList.body.data.find((s) => s.email === "waiter2@alpha.test");

    const suspendRes = await request(app)
      .patch(`/api/v1/staff/${w2Row.assignmentId}`)
      .set("Authorization", `Bearer ${ownerSession.token}`)
      .send({ isActive: false });
    expect(suspendRes.status).toBe(200);

    const revokedCheck = await request(app)
      .get("/api/v1/tables")
      .set("Authorization", `Bearer ${waiter2Session.token}`);
    expect(revokedCheck.status).toBe(401);

    // Reactivate Waiter 2
    await request(app)
      .patch(`/api/v1/staff/${w2Row.assignmentId}`)
      .set("Authorization", `Bearer ${ownerSession.token}`)
      .send({ isActive: true });
  });

  it("3. Executes full QR Order -> Realtime Socket.IO -> Kitchen -> Waiter -> Consolidated Bill -> Payment -> Cleaning lifecycle", async () => {
    const managerSession = await loginAs("manager@alpha.test");
    const kitchenSession = await loginAs("kitchen@alpha.test");
    const waiter1Session = await loginAs("waiter1@alpha.test");
    const waiter2Session = await loginAs("waiter2@alpha.test");

    const kitchenSocket = createClientSocket(serverUrl, { auth: { token: kitchenSession.token } });
    const waiter1Socket = createClientSocket(serverUrl, { auth: { token: waiter1Session.token } });
    const waiter2Socket = createClientSocket(serverUrl, { auth: { token: waiter2Session.token } });
    const customerSocket = createClientSocket(serverUrl, { auth: { qrToken: "tbl-test-01" } });

    await Promise.all([
      new Promise((r) => kitchenSocket.once("rooms:ready", r)),
      new Promise((r) => waiter1Socket.once("rooms:ready", r)),
      new Promise((r) => waiter2Socket.once("rooms:ready", r)),
      new Promise((r) => customerSocket.once("rooms:ready", r))
    ]);

    const kitchenCreatedPromise = new Promise((resolve) =>
      kitchenSocket.once("order:created", resolve)
    );
    const waiter1CreatedPromise = new Promise((resolve) =>
      waiter1Socket.once("order:created", resolve)
    );
    let waiter2ReceivedOrder = false;
    waiter2Socket.on("order:created", () => {
      waiter2ReceivedOrder = true;
    });

    const item1 = fx.menuItems[0]; // 420 + 60 = 480
    const item2 = fx.menuItems[1]; // 240 * 2 = 480

    const order1Res = await request(app)
      .post("/api/v1/public/table/tbl-test-01/orders")
      .send({
        customerName: "Riya Sharma",
        guestCount: 2,
        items: [
          { menuItemId: String(item1._id), quantity: 1, selectedAddonNames: ["Extra Sourdough Slice"] },
          { menuItemId: String(item2._id), quantity: 2 }
        ]
      });

    expect(order1Res.status).toBe(201);
    expect(order1Res.body.data.subtotal).toBe(960);

    const [kitchenEvt, waiter1Evt] = await Promise.all([
      kitchenCreatedPromise,
      waiter1CreatedPromise
    ]);
    expect(kitchenEvt.order._id).toBe(order1Res.body.data._id);
    expect(waiter1Evt.order._id).toBe(order1Res.body.data._id);
    expect(waiter2ReceivedOrder).toBe(false);

    const customerMenuUpdatedPromise = new Promise((resolve) =>
      customerSocket.once("menu:updated", resolve)
    );
    await request(app)
      .patch(`/api/v1/menu/items/${item1._id}`)
      .set("Authorization", `Bearer ${managerSession.token}`)
      .send({ description: "Freshly updated description" });
    const menuUpdatedEvt = await customerMenuUpdatedPromise;
    expect(menuUpdatedEvt.action).toBe("item:updated");

    const dessertItem = fx.menuItems[2]; // 360
    const order2Res = await request(app)
      .post("/api/v1/public/table/tbl-test-01/orders")
      .send({
        customerName: "Riya Sharma",
        items: [{ menuItemId: String(dessertItem._id), quantity: 1 }]
      });
    expect(order2Res.status).toBe(201);
    expect(order2Res.body.data.sessionId).toBe(order1Res.body.data.sessionId);

    // Pre-prep customer cancellation works while Confirmed, then locks once Preparing
    const tempOrderRes = await request(app)
      .post("/api/v1/public/table/tbl-test-02/orders")
      .send({
        customerName: "Cancel Tester",
        items: [{ menuItemId: String(dessertItem._id), quantity: 1 }]
      });
    expect(tempOrderRes.status).toBe(201);

    const cancelPrePrepRes = await request(app).post(
      `/api/v1/public/table/tbl-test-02/orders/${tempOrderRes.body.data._id}/cancel`
    );
    expect(cancelPrePrepRes.status).toBe(200);
    expect(cancelPrePrepRes.body.data.status).toBe("Cancelled");

    // Lock check: move order2 to Preparing with custom 10m cooking ETA, verify customer cancel is rejected
    const prepRes = await request(app)
      .patch(`/api/v1/kitchen/orders/${order2Res.body.data._id}/status`)
      .set("Authorization", `Bearer ${kitchenSession.token}`)
      .send({ status: "Preparing", estimatedPrepMins: 10 });
    expect(prepRes.status).toBe(200);
    expect(prepRes.body.data.estimatedPrepMins).toBe(10);
    expect(prepRes.body.data.startedPreparingAt).toBeTruthy();
    expect(prepRes.body.data.estimatedReadyAt).toBeTruthy();
    const blockedCancelRes = await request(app).post(
      `/api/v1/public/table/tbl-test-01/orders/${order2Res.body.data._id}/cancel`
    );
    expect(blockedCancelRes.status).toBe(400);
    expect(blockedCancelRes.body.error.code).toBe("CANNOT_CANCEL_AFTER_PREP");

    const customerReadyPromise = new Promise((resolve) =>
      customerSocket.once("order:item-ready", resolve)
    );

    const ready1Res = await request(app)
      .patch(`/api/v1/kitchen/orders/${order1Res.body.data._id}/status`)
      .set("Authorization", `Bearer ${kitchenSession.token}`)
      .send({ status: "Ready" });
    expect(ready1Res.status).toBe(200);

    const readyEvt = await customerReadyPromise;
    expect(readyEvt.order._id).toBe(order1Res.body.data._id);

    await request(app)
      .patch(`/api/v1/orders/${order1Res.body.data._id}/status`)
      .set("Authorization", `Bearer ${waiter1Session.token}`)
      .send({ status: "Served" });

    await request(app)
      .patch(`/api/v1/orders/${order2Res.body.data._id}/status`)
      .set("Authorization", `Bearer ${waiter1Session.token}`)
      .send({ status: "Served" });

    const table1Doc = fx.tables.find((t) => t.tableNumber === "T01");
    const billRes = await request(app)
      .post("/api/v1/bills/generate")
      .set("Authorization", `Bearer ${managerSession.token}`)
      .send({ tableId: String(table1Doc._id) });

    expect(billRes.status).toBe(201);
    expect(billRes.body.data.subtotal).toBe(1320);
    expect(billRes.body.data.grandTotal).toBe(1452);

    const prematureAvailRes = await request(app)
      .patch(`/api/v1/tables/${table1Doc._id}/status`)
      .set("Authorization", `Bearer ${managerSession.token}`)
      .send({ status: "Available" });
    expect(prematureAvailRes.status).toBe(400);

    const intentRes = await request(app).post("/api/v1/public/table/tbl-test-01/pay/create-intent");
    expect(intentRes.status).toBe(200);

    const verifyRes = await request(app)
      .post("/api/v1/public/table/tbl-test-01/pay/verify")
      .send({
        providerOrderId: intentRes.body.data.providerOrderId,
        signature: intentRes.body.data.sandboxSignatureToken
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.table.status).toBe("Cleaning");

    const cleanDoneRes = await request(app)
      .patch(`/api/v1/tables/${table1Doc._id}/status`)
      .set("Authorization", `Bearer ${waiter1Session.token}`)
      .send({ status: "Available" });
    expect(cleanDoneRes.status).toBe(200);
    expect(cleanDoneRes.body.data.status).toBe("Available");

    const receptionSession = await loginAs("reception@alpha.test");
    const deskRes = await request(app)
      .get("/api/v1/analytics/daily-desk")
      .set("Authorization", `Bearer ${receptionSession.token}`);
    expect(deskRes.status).toBe(200);
    expect(deskRes.body.data.dailyIncome).toBe(1452);
    expect(deskRes.body.data.customersToday).toBe(4);
    expect(deskRes.body.data.ordersTodayCount).toBe(2);
    expect(deskRes.body.data.todaysBills).toHaveLength(1);
    expect(deskRes.body.data.todaysPayments).toHaveLength(1);
    expect(deskRes.body.data.topItemsToday.length).toBeGreaterThan(0);

    // Per-table persistent database history check & waiter RBAC boundary
    const historyRes = await request(app)
      .get(`/api/v1/tables/${table1Doc._id}/history`)
      .set("Authorization", `Bearer ${receptionSession.token}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.table.tableNumber).toBe("T01");
    expect(historyRes.body.data.sessions).toHaveLength(1);
    expect(historyRes.body.data.orders).toHaveLength(2);
    expect(historyRes.body.data.bills).toHaveLength(1);
    expect(historyRes.body.data.payments).toHaveLength(1);
    expect(historyRes.body.data.activeOrders).toHaveLength(0);

    const waiter1HistoryRes = await request(app)
      .get(`/api/v1/tables/${table1Doc._id}/history`)
      .set("Authorization", `Bearer ${waiter1Session.token}`);
    expect(waiter1HistoryRes.status).toBe(200);

    const waiter2HistoryRes = await request(app)
      .get(`/api/v1/tables/${table1Doc._id}/history`)
      .set("Authorization", `Bearer ${waiter2Session.token}`);
    expect(waiter2HistoryRes.status).toBe(403);

    kitchenSocket.disconnect();
    waiter1Socket.disconnect();
    waiter2Socket.disconnect();
    customerSocket.disconnect();
  });
});
