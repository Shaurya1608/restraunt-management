import express from "express";
import mongoose from "mongoose";
import { Order } from "../orders/order.model.js";
import { Bill } from "../billing/bill.model.js";
import { Payment } from "../payments/payment.model.js";
import { Table } from "../tables/table.model.js";
import { DiningSession } from "../tables/diningSession.model.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = express.Router();

router.use(authenticate, tenantContext);

router.get(
  "/overview",
  authorize("reports.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const tenantObjId = new mongoose.Types.ObjectId(tenantId);
    const branchObjId = new mongoose.Types.ObjectId(branchId);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      paidBillsToday,
      allPaidBills,
      ordersTodayCount,
      activeOrdersCount,
      tables,
      topItems,
      paymentBreakdown
    ] = await Promise.all([
      Bill.aggregate([
        {
          $match: {
            tenantId: tenantObjId,
            branchId: branchObjId,
            status: "paid",
            paidAt: { $gte: startOfToday }
          }
        },
        {
          $group: {
            _id: null,
            revenue: { $sum: "$grandTotal" },
            count: { $sum: 1 }
          }
        }
      ]),
      Bill.aggregate([
        {
          $match: {
            tenantId: tenantObjId,
            branchId: branchObjId,
            status: "paid"
          }
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: "$grandTotal" },
            billCount: { $sum: 1 }
          }
        }
      ]),
      Order.countDocuments({
        tenantId,
        branchId,
        status: { $ne: "Cancelled" },
        createdAt: { $gte: startOfToday }
      }),
      Order.countDocuments({
        tenantId,
        branchId,
        status: { $in: ["Created", "Confirmed", "Preparing", "Ready"] }
      }),
      Table.find({ tenantId, branchId, isActive: true }).select("status").lean(),
      Order.aggregate([
        {
          $match: {
            tenantId: tenantObjId,
            branchId: branchObjId,
            status: { $ne: "Cancelled" }
          }
        },
        { $unwind: "$items" },
        { $match: { "items.status": { $ne: "cancelled" } } },
        {
          $group: {
            _id: "$items.name",
            quantitySold: { $sum: "$items.quantity" },
            revenue: { $sum: "$items.lineTotal" }
          }
        },
        { $sort: { quantitySold: -1 } },
        { $limit: 6 }
      ]),
      Payment.aggregate([
        {
          $match: {
            tenantId: tenantObjId,
            branchId: branchObjId,
            status: "completed"
          }
        },
        {
          $group: {
            _id: "$method",
            total: { $sum: "$amount" },
            count: { $sum: 1 }
          }
        }
      ])
    ]);

    const todayRevenue = paidBillsToday[0]?.revenue || 0;
    const totalRevenue = allPaidBills[0]?.totalRevenue || 0;
    const billCount = allPaidBills[0]?.billCount || 0;
    const occupiedTables = tables.filter((t) => t.status !== "Available").length;

    res.json({
      success: true,
      data: {
        todayRevenue: Math.round(todayRevenue * 100) / 100,
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        ordersTodayCount,
        activeOrdersCount,
        averageBillValue: billCount ? Math.round((totalRevenue / billCount) * 100) / 100 : 0,
        tablesSummary: {
          total: tables.length,
          occupied: occupiedTables,
          available: tables.length - occupiedTables
        },
        topItems: topItems.map((i) => ({
          name: i._id,
          quantitySold: i.quantitySold,
          revenue: Math.round(i.revenue * 100) / 100
        })),
        paymentBreakdown: paymentBreakdown.map((p) => ({
          method: p._id,
          total: Math.round(p.total * 100) / 100,
          count: p.count
        }))
      }
    });
  })
);

router.get(
  "/daily-desk",
  authorize("tables.view", "billing.manage", "reports.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const tenantObjId = new mongoose.Types.ObjectId(tenantId);
    const branchObjId = new mongoose.Types.ObjectId(branchId);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      todaysSessions,
      activeSessions,
      todaysOrders,
      activeOrders,
      topItemsToday,
      todaysBills,
      todaysPayments
    ] = await Promise.all([
      DiningSession.find({
        tenantId,
        branchId,
        openedAt: { $gte: startOfToday }
      })
        .select("guestCount status tableId")
        .lean(),
      DiningSession.find({
        tenantId,
        branchId,
        status: { $in: ["open", "billed"] }
      })
        .select("guestCount tableId")
        .lean(),
      Order.find({
        tenantId,
        branchId,
        status: { $ne: "Cancelled" },
        createdAt: { $gte: startOfToday }
      })
        .select("tableId sessionId subtotal status")
        .lean(),
      Order.find({
        tenantId,
        branchId,
        status: { $nin: ["Completed", "Cancelled"] }
      })
        .select("tableId sessionId subtotal status")
        .lean(),
      Order.aggregate([
        {
          $match: {
            tenantId: tenantObjId,
            branchId: branchObjId,
            status: { $ne: "Cancelled" },
            createdAt: { $gte: startOfToday }
          }
        },
        { $unwind: "$items" },
        { $match: { "items.status": { $ne: "cancelled" } } },
        {
          $group: {
            _id: "$items.name",
            quantitySold: { $sum: "$items.quantity" },
            revenue: { $sum: "$items.lineTotal" }
          }
        },
        { $sort: { quantitySold: -1 } },
        { $limit: 8 }
      ]),
      Bill.find({
        tenantId,
        branchId,
        createdAt: { $gte: startOfToday }
      })
        .populate("tableId", "tableNumber zone")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Payment.find({
        tenantId,
        branchId,
        createdAt: { $gte: startOfToday }
      })
        .populate("tableId", "tableNumber zone")
        .populate("billId", "billNumber grandTotal")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
    ]);

    const customersToday = todaysSessions.reduce((acc, s) => acc + (s.guestCount || 0), 0);
    const activeGuestsNow = activeSessions.reduce((acc, s) => acc + (s.guestCount || 0), 0);

    const dailyIncome = todaysBills
      .filter((b) => b.status === "paid")
      .reduce((acc, b) => acc + (b.grandTotal || 0), 0);

    const activeUnpaidTotal = activeOrders.reduce((acc, o) => acc + (o.subtotal || 0), 0);

    // Per-table rollup
    const tableMetrics = {};
    for (const ord of activeOrders) {
      const tid = String(ord.tableId);
      if (!tableMetrics[tid]) {
        tableMetrics[tid] = {
          activeOrdersCount: 0,
          activeSubtotal: 0,
          todayOrdersCount: 0,
          todaySpent: 0
        };
      }
      tableMetrics[tid].activeOrdersCount += 1;
      tableMetrics[tid].activeSubtotal =
        Math.round((tableMetrics[tid].activeSubtotal + (ord.subtotal || 0)) * 100) / 100;
    }
    for (const ord of todaysOrders) {
      const tid = String(ord.tableId);
      if (!tableMetrics[tid]) {
        tableMetrics[tid] = {
          activeOrdersCount: 0,
          activeSubtotal: 0,
          todayOrdersCount: 0,
          todaySpent: 0
        };
      }
      tableMetrics[tid].todayOrdersCount += 1;
      tableMetrics[tid].todaySpent =
        Math.round((tableMetrics[tid].todaySpent + (ord.subtotal || 0)) * 100) / 100;
    }

    res.json({
      success: true,
      data: {
        dailyIncome: Math.round(dailyIncome * 100) / 100,
        activeUnpaidTotal: Math.round(activeUnpaidTotal * 100) / 100,
        customersToday,
        activeGuestsNow,
        sessionsTodayCount: todaysSessions.length,
        ordersTodayCount: todaysOrders.length,
        topItemsToday: topItemsToday.map((i) => ({
          name: i._id,
          quantitySold: i.quantitySold,
          revenue: Math.round(i.revenue * 100) / 100
        })),
        tableMetrics,
        todaysBills,
        todaysPayments
      }
    });
  })
);

export default router;
