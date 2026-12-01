import express from "express";
import QRCode from "qrcode";
import { nanoid } from "nanoid";
import { z } from "zod";
import { env } from "../../config/environment.js";
import { Table, TABLE_STATUSES } from "./table.model.js";
import { DiningSession } from "./diningSession.model.js";
import { StaffAssignment } from "../staff/staffAssignment.model.js";
import { Bill } from "../billing/bill.model.js";
import { Payment } from "../payments/payment.model.js";
import { Order } from "../orders/order.model.js";
import { ServiceRequest } from "../service-requests/serviceRequest.model.js";
import { ROLES } from "../roles/roles.constants.js";
import { authenticate } from "../../middleware/authenticate.js";
import { tenantContext } from "../../middleware/tenantContext.js";
import { authorize } from "../../middleware/authorize.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";

const router = express.Router();

router.use(authenticate, tenantContext);

const createTableSchema = z.object({
  tableNumber: z.string().min(1),
  zone: z.string().min(1).default("Main Hall"),
  capacity: z.number().int().min(1).max(30).default(4),
  assignedWaiterId: z.string().nullable().optional()
});

const updateStatusSchema = z.object({
  status: z.enum(TABLE_STATUSES),
  guestCount: z.number().int().min(0).max(30).optional(),
  guestName: z.string().optional(),
  forceCheckout: z.boolean().optional()
});

const assignWaiterSchema = z.object({
  waiterId: z.string().nullable()
});

router.get(
  "/",
  authorize("tables.view", "tables.manage", "tables.assigned.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId, userId, role } = req.tenantContext;
    const filter = { tenantId, branchId, isActive: true };

    if (role === ROLES.WAITER && req.query.scope !== "branch") {
      filter.assignedWaiterId = userId;
    }
    if (req.query.zone) {
      filter.zone = req.query.zone;
    }

    const tables = await Table.find(filter)
      .populate("assignedWaiterId", "name email")
      .populate("activeSessionId", "guestName guestCount openedAt status")
      .sort({ tableNumber: 1 })
      .lean();

    res.json({ success: true, data: tables });
  })
);

router.post(
  "/",
  authorize("tables.manage"),
  validate({ body: createTableSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId } = req.tenantContext;
    const qrToken = `tbl-${nanoid(12)}`;

    const table = await Table.create({
      tenantId,
      restaurantId,
      branchId,
      tableNumber: req.body.tableNumber,
      zone: req.body.zone,
      capacity: req.body.capacity,
      assignedWaiterId: req.body.assignedWaiterId || null,
      qrToken
    });

    const populated = await Table.findById(table._id)
      .populate("assignedWaiterId", "name email")
      .lean();

    emitToRooms(
      [
        rooms.branch(branchId),
        req.body.assignedWaiterId ? rooms.waiter(req.body.assignedWaiterId) : null
      ],
      SOCKET_EVENTS.TABLE_CREATED,
      { table: populated }
    );

    res.status(201).json({ success: true, data: populated });
  })
);

router.patch(
  "/:tableId/assign",
  authorize("tables.manage", "orders.assign"),
  validate({ body: assignWaiterSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const { waiterId } = req.body;

    if (waiterId) {
      const validWaiter = await StaffAssignment.findOne({
        tenantId,
        branchId,
        userId: waiterId,
        role: ROLES.WAITER,
        isActive: true
      }).lean();
      if (!validWaiter) {
        throw new AppError("Selected staff member is not an active waiter in this branch", 400, "INVALID_WAITER");
      }
    }

    const existingBeforeAssign = await Table.findOne({
      _id: req.params.tableId,
      tenantId,
      branchId
    })
      .select("assignedWaiterId")
      .lean();

    if (!existingBeforeAssign) {
      throw new AppError("Table not found", 404, "TABLE_NOT_FOUND");
    }

    const previousWaiterId = existingBeforeAssign.assignedWaiterId
      ? String(existingBeforeAssign.assignedWaiterId)
      : null;

    const table = await Table.findOneAndUpdate(
      { _id: req.params.tableId, tenantId, branchId },
      { $set: { assignedWaiterId: waiterId || null } },
      { new: true }
    )
      .populate("assignedWaiterId", "name email")
      .populate("activeSessionId", "guestName guestCount openedAt status")
      .lean();

    if (table.activeSessionId) {
      await Promise.all([
        DiningSession.updateOne(
          { _id: table.activeSessionId._id || table.activeSessionId, tenantId },
          { $set: { waiterId: waiterId || null } }
        ),
        Order.updateMany(
          {
            sessionId: table.activeSessionId._id || table.activeSessionId,
            tenantId,
            status: { $nin: ["Completed", "Cancelled"] }
          },
          { $set: { waiterId: waiterId || null } }
        ),
        ServiceRequest.updateMany(
          { tableId: table._id, tenantId, status: { $ne: "resolved" } },
          { $set: { waiterId: waiterId || null } }
        )
      ]);
    }

    emitToRooms(
      [
        rooms.branch(branchId),
        waiterId ? rooms.waiter(waiterId) : null,
        previousWaiterId ? rooms.waiter(previousWaiterId) : null
      ],
      SOCKET_EVENTS.TABLE_ASSIGNED,
      { table }
    );

    res.json({ success: true, data: table });
  })
);

router.patch(
  "/:tableId/status",
  authorize("tables.manage", "tables.assigned.view", "service.handle"),
  validate({ body: updateStatusSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId, userId, role } = req.tenantContext;
    const { status: nextStatus, guestCount, guestName, forceCheckout } = req.body;

    const table = await Table.findOne({ _id: req.params.tableId, tenantId, branchId });
    if (!table) {
      throw new AppError("Table not found", 404, "TABLE_NOT_FOUND");
    }

    if (role === ROLES.WAITER && String(table.assignedWaiterId) !== String(userId)) {
      throw new AppError("Waiters can only update their assigned tables", 403, "NOT_ASSIGNED_TABLE");
    }

    // Enforce architectural rule: Table cannot jump straight to Available if an unpaid bill or active unpaid session exists unless coming from Cleaning or authorized checkout
    if (nextStatus === "Available" && table.activeSessionId) {
      const unpaidBill = await Bill.findOne({
        sessionId: table.activeSessionId,
        tenantId,
        status: { $in: ["unpaid", "partial"] }
      }).lean();

      if (unpaidBill && !forceCheckout) {
        throw new AppError(
          "Cannot mark table Available while an unpaid bill exists. Complete payment first (moves to Cleaning) or perform authorized checkout.",
          400,
          "UNPAID_BILL_EXISTS"
        );
      }

      if (table.status !== "Cleaning" && table.status !== "Occupied" && !forceCheckout) {
        throw new AppError(
          "Table must go through Cleaning before becoming Available.",
          400,
          "CLEANING_REQUIRED"
        );
      }

      await DiningSession.updateOne(
        { _id: table.activeSessionId, tenantId },
        { $set: { status: "closed", closedAt: new Date() } }
      );
      table.activeSessionId = null;
      table.currentGuestCount = 0;
    }

    // Opening a new dining session when guests are seated
    if (nextStatus === "Occupied" && !table.activeSessionId) {
      const session = await DiningSession.create({
        tenantId,
        restaurantId,
        branchId,
        tableId: table._id,
        waiterId: table.assignedWaiterId || null,
        guestName: guestName || "Walk-in Guest",
        guestCount: guestCount || 2
      });
      table.activeSessionId = session._id;
      table.currentGuestCount = guestCount || 2;
    }

    if (nextStatus === "Available") {
      table.activeSessionId = null;
      table.currentGuestCount = 0;
    }

    table.status = nextStatus;
    await table.save();

    const populated = await Table.findById(table._id)
      .populate("assignedWaiterId", "name email")
      .populate("activeSessionId", "guestName guestCount openedAt status")
      .lean();

    emitToRooms(
      [
        rooms.branch(branchId),
        table.assignedWaiterId ? rooms.waiter(table.assignedWaiterId) : null,
        rooms.table(table._id)
      ],
      SOCKET_EVENTS.TABLE_STATUS_UPDATED,
      { table: populated }
    );

    res.json({ success: true, data: populated });
  })
);

router.get(
  "/:tableId/qr",
  authorize("tables.view", "tables.manage"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const table = await Table.findOne({ _id: req.params.tableId, tenantId, branchId }).lean();
    if (!table) {
      throw new AppError("Table not found", 404, "TABLE_NOT_FOUND");
    }

    const baseOrigin =
      typeof req.query.origin === "string" && /^https?:\/\//i.test(req.query.origin)
        ? req.query.origin.replace(/\/$/, "")
        : env.clientUrl;
    const orderUrl = `${baseOrigin}/order/${table.qrToken}`;
    const qrDataUrl = await QRCode.toDataURL(orderUrl, {
      margin: 2,
      width: 320,
      color: { dark: "#0F172A", light: "#FFFFFF" }
    });

    res.json({
      success: true,
      data: {
        tableId: String(table._id),
        tableNumber: table.tableNumber,
        qrToken: table.qrToken,
        orderUrl,
        qrDataUrl
      }
    });
  })
);

router.post(
  "/:tableId/rotate-qr",
  authorize("tables.manage"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const newQrToken = `tbl-${nanoid(12)}`;
    const table = await Table.findOneAndUpdate(
      { _id: req.params.tableId, tenantId, branchId },
      { $set: { qrToken: newQrToken } },
      { new: true }
    ).lean();

    if (!table) {
      throw new AppError("Table not found", 404, "TABLE_NOT_FOUND");
    }

    res.json({ success: true, data: table });
  })
);

router.get(
  "/:tableId/history",
  authorize("tables.view", "tables.manage", "tables.assigned.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId, userId, role } = req.tenantContext;
    const table = await Table.findOne({ _id: req.params.tableId, tenantId, branchId })
      .populate("assignedWaiterId", "name email")
      .populate("activeSessionId", "guestName guestCount openedAt status")
      .lean();

    if (!table) {
      throw new AppError("Table not found", 404, "TABLE_NOT_FOUND");
    }

    if (
      role === ROLES.WAITER &&
      table.assignedWaiterId &&
      String(table.assignedWaiterId._id || table.assignedWaiterId) !== String(userId)
    ) {
      throw new AppError("Waiters can only view history for their assigned tables", 403, "FORBIDDEN");
    }

    const baseFilter = { tableId: table._id, tenantId, branchId };
    const [sessions, orders, bills, payments, serviceRequests] = await Promise.all([
      DiningSession.find(baseFilter).sort({ openedAt: -1 }).limit(20).lean(),
      Order.find(baseFilter)
        .populate("waiterId", "name email")
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
      Bill.find(baseFilter).sort({ createdAt: -1 }).limit(25).lean(),
      Payment.find(baseFilter).sort({ createdAt: -1 }).limit(25).lean(),
      ServiceRequest.find(baseFilter).sort({ createdAt: -1 }).limit(25).lean()
    ]);

    const activeOrders = table.activeSessionId
      ? orders.filter(
          (o) =>
            String(o.sessionId) === String(table.activeSessionId._id || table.activeSessionId) &&
            o.status !== "Cancelled"
        )
      : orders.filter((o) => !["Completed", "Cancelled"].includes(o.status));

    res.json({
      success: true,
      data: {
        table,
        activeOrders,
        sessions,
        orders,
        bills,
        payments,
        serviceRequests
      }
    });
  })
);

export default router;
