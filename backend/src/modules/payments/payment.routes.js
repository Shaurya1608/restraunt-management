import express from "express";
import crypto from "crypto";
import Razorpay from "razorpay";
import { nanoid } from "nanoid";
import { z } from "zod";
import { env } from "../../config/environment.js";
import { Payment } from "./payment.model.js";
import { Bill } from "../billing/bill.model.js";
import { Order } from "../orders/order.model.js";
import { Table } from "../tables/table.model.js";
import { DiningSession } from "../tables/diningSession.model.js";
import { ServiceRequest } from "../service-requests/serviceRequest.model.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";
import { queuePaymentReconciliation } from "../../jobs/payment.jobs.js";

const router = express.Router();

const razorpayClient = env.hasRazorpay
  ? new Razorpay({
      key_id: env.razorpay.keyId,
      key_secret: env.razorpay.keySecret
    })
  : null;

export async function finalizeBillSettlement({ bill, payment, recordedBy = null }) {
  bill.paidAmount = Math.round((bill.paidAmount + payment.amount + Number.EPSILON) * 100) / 100;
  const isFullyPaid = bill.paidAmount + 0.01 >= bill.grandTotal;
  bill.status = isFullyPaid ? "paid" : "partial";
  if (isFullyPaid) {
    bill.paidAt = new Date();
  }
  await bill.save();

  let populatedTable = null;

  if (isFullyPaid) {
    // Mark all orders paid, but ONLY close already-served/billed orders to Completed.
    // Orders still waiting to be cooked (Created/Confirmed/Preparing/Ready) stay visible in Kitchen!
    await Order.updateMany(
      { sessionId: bill.sessionId, tenantId: bill.tenantId, status: { $ne: "Cancelled" } },
      { $set: { isPaid: true } }
    );

    await Order.updateMany(
      {
        sessionId: bill.sessionId,
        tenantId: bill.tenantId,
        status: { $in: ["Served", "BillRequested", "Billed", "Paid"] }
      },
      { $set: { status: "Completed" } }
    );

    const remainingKitchenOrders = await Order.countDocuments({
      sessionId: bill.sessionId,
      tenantId: bill.tenantId,
      status: { $in: ["Created", "Confirmed", "Preparing", "Ready"] }
    });

    if (remainingKitchenOrders === 0) {
      await DiningSession.updateOne(
        { _id: bill.sessionId, tenantId: bill.tenantId },
        { $set: { status: "closed", closedAt: new Date() } }
      );

      await ServiceRequest.updateMany(
        { tableId: bill.tableId, tenantId: bill.tenantId, status: { $ne: "resolved" } },
        { $set: { status: "resolved", resolvedBy: recordedBy, resolvedAt: new Date() } }
      );

      // Architectural rule: Paid table transitions to Cleaning (NOT straight to Available)
      populatedTable = await Table.findOneAndUpdate(
        { _id: bill.tableId, tenantId: bill.tenantId },
        {
          $set: {
            status: "Cleaning",
            activeSessionId: null,
            currentGuestCount: 0
          }
        },
        { new: true }
      )
        .populate("assignedWaiterId", "name email")
        .lean();
    } else {
      populatedTable = await Table.findOneAndUpdate(
        { _id: bill.tableId, tenantId: bill.tenantId },
        { $set: { status: "Serving" } },
        { new: true }
      )
        .populate("assignedWaiterId", "name email")
        .populate("activeSessionId", "guestName guestCount openedAt status")
        .lean();
    }
  }

  const targetRooms = [
    rooms.branch(bill.branchId),
    populatedTable?.assignedWaiterId ? rooms.waiter(populatedTable.assignedWaiterId._id) : null,
    rooms.table(bill.tableId)
  ];

  emitToRooms(targetRooms, SOCKET_EVENTS.PAYMENT_COMPLETED, {
    payment: payment.toObject ? payment.toObject() : payment,
    bill: bill.toObject ? bill.toObject() : bill,
    table: populatedTable
  });

  if (populatedTable) {
    emitToRooms(targetRooms, SOCKET_EVENTS.TABLE_STATUS_UPDATED, { table: populatedTable });
  }

  await queuePaymentReconciliation({ paymentId: String(payment._id) });

  return { bill, payment, table: populatedTable };
}

export async function createGatewayPaymentIntent(bill) {
  const remaining = Math.max(0, Math.round((bill.grandTotal - bill.paidAmount) * 100) / 100);
  if (remaining <= 0 || bill.status === "paid") {
    throw new AppError("This bill is already paid in full", 400, "ALREADY_PAID");
  }

  if (razorpayClient) {
    const rzpOrder = await razorpayClient.orders.create({
      amount: Math.round(remaining * 100),
      currency: "INR",
      receipt: bill.billNumber
    });

    const payment = await Payment.create({
      tenantId: bill.tenantId,
      restaurantId: bill.restaurantId,
      branchId: bill.branchId,
      billId: bill._id,
      tableId: bill.tableId,
      amount: remaining,
      currency: "INR",
      method: "razorpay",
      provider: "razorpay",
      providerOrderId: rzpOrder.id,
      status: "pending"
    });

    return {
      mode: "razorpay",
      keyId: env.razorpay.keyId,
      providerOrderId: rzpOrder.id,
      amount: remaining,
      currency: "INR",
      paymentId: String(payment._id),
      billNumber: bill.billNumber
    };
  }

  // Local Sandbox Simulator fallback when Razorpay keys are not set
  const sandboxOrderId = `order_sim_${nanoid(10)}`;
  const sandboxSignatureToken = crypto
    .createHmac("sha256", env.jwtSecret)
    .update(`${sandboxOrderId}|${bill._id}`)
    .digest("hex");

  const payment = await Payment.create({
    tenantId: bill.tenantId,
    restaurantId: bill.restaurantId,
    branchId: bill.branchId,
    billId: bill._id,
    tableId: bill.tableId,
    amount: remaining,
    currency: "INR",
    method: "razorpay",
    provider: "sandbox",
    providerOrderId: sandboxOrderId,
    status: "pending"
  });

  return {
    mode: "sandbox",
    providerOrderId: sandboxOrderId,
    sandboxSignatureToken,
    amount: remaining,
    currency: "INR",
    paymentId: String(payment._id),
    billNumber: bill.billNumber
  };
}

export async function verifyGatewayPayment({
  bill,
  providerOrderId,
  providerPaymentId,
  signature
}) {
  const payment = await Payment.findOne({
    billId: bill._id,
    tenantId: bill.tenantId,
    providerOrderId
  });

  if (!payment) {
    throw new AppError("Payment intent not found", 404, "PAYMENT_NOT_FOUND");
  }
  if (payment.status === "completed") {
    return { bill, payment };
  }

  if (payment.provider === "razorpay") {
    const expected = crypto
      .createHmac("sha256", env.razorpay.keySecret)
      .update(`${providerOrderId}|${providerPaymentId}`)
      .digest("hex");
    if (expected !== signature) {
      payment.status = "failed";
      await payment.save();
      throw new AppError("Invalid Razorpay payment signature", 400, "INVALID_SIGNATURE");
    }
    payment.providerPaymentId = providerPaymentId;
  } else {
    const expectedSandbox = crypto
      .createHmac("sha256", env.jwtSecret)
      .update(`${providerOrderId}|${bill._id}`)
      .digest("hex");
    if (expectedSandbox !== signature) {
      throw new AppError("Invalid sandbox payment token", 400, "INVALID_SANDBOX_SIGNATURE");
    }
    payment.providerPaymentId = providerPaymentId || `pay_sim_${nanoid(10)}`;
  }

  payment.status = "completed";
  await payment.save();

  return finalizeBillSettlement({ bill, payment });
}

router.use(authenticate, tenantContext);

const recordManualPaymentSchema = z.object({
  billId: z.string().min(1),
  method: z.enum(["cash", "card", "upi"]),
  amount: z.number().min(0.01).optional()
});

router.get(
  "/",
  authorize("payments.manage", "reports.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const payments = await Payment.find({ tenantId, branchId })
      .populate("tableId", "tableNumber zone")
      .populate("billId", "billNumber grandTotal")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ success: true, data: payments });
  })
);

router.post(
  "/manual",
  authorize("payments.manage"),
  validate({ body: recordManualPaymentSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId, userId } = req.tenantContext;
    const bill = await Bill.findOne({ _id: req.body.billId, tenantId, branchId });
    if (!bill) {
      throw new AppError("Bill not found", 404, "BILL_NOT_FOUND");
    }
    if (bill.status === "paid" || bill.status === "void") {
      throw new AppError(`Bill is already ${bill.status}`, 400, "BILL_NOT_PAYABLE");
    }

    const remaining = Math.round((bill.grandTotal - bill.paidAmount) * 100) / 100;
    if (remaining <= 0) {
      throw new AppError("No remaining balance on this bill", 400, "ALREADY_PAID");
    }
    const payAmount = req.body.amount ? Math.min(req.body.amount, remaining) : remaining;

    const payment = await Payment.create({
      tenantId,
      restaurantId: bill.restaurantId,
      branchId,
      billId: bill._id,
      tableId: bill.tableId,
      amount: payAmount,
      method: req.body.method,
      provider: "manual",
      providerPaymentId: `MAN-${nanoid(8).toUpperCase()}`,
      status: "completed",
      recordedBy: userId
    });

    const settled = await finalizeBillSettlement({ bill, payment, recordedBy: userId });
    res.status(201).json({ success: true, data: settled });
  })
);

export default router;
