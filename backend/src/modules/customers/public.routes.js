import express from "express";
import { z } from "zod";
import { Restaurant } from "../restaurants/restaurant.model.js";
import { Branch } from "../branches/branch.model.js";
import { Table } from "../tables/table.model.js";
import { MenuCategory, MenuItem } from "../menu/menu.model.js";
import { Order } from "../orders/order.model.js";
import { Bill } from "../billing/bill.model.js";
import { ServiceRequest } from "../service-requests/serviceRequest.model.js";
import { createCustomerOrderSchema } from "../orders/order.validation.js";
import {
  createOrderForTable,
  cancelCustomerOrder,
  transitionOrderStatus,
  transitionOrderItemStatus
} from "../orders/order.service.js";
import { generateConsolidatedBillForTable } from "../billing/billing.service.js";
import {
  createGatewayPaymentIntent,
  verifyGatewayPayment
} from "../payments/payment.routes.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { AppError } from "../../utils/AppError.js";
import { emitToRooms } from "../../realtime/socket.js";
import { rooms } from "../../realtime/rooms.js";
import { SOCKET_EVENTS } from "../../realtime/events.js";

const router = express.Router();

async function resolveTableByQrToken(tableToken) {
  const table = await Table.findOne({ qrToken: tableToken, isActive: true });
  if (!table) {
    throw new AppError("Invalid or expired table QR code", 404, "INVALID_QR_TOKEN");
  }
  return table;
}

// Public restaurant landing page by slug
router.get(
  "/restaurant/:slug",
  asyncHandler(async (req, res) => {
    const restaurant = await Restaurant.findOne({
      slug: req.params.slug.toLowerCase(),
      isActive: true
    }).lean();
    if (!restaurant) {
      throw new AppError("Restaurant not found", 404, "NOT_FOUND");
    }
    const branches = await Branch.find({
      tenantId: restaurant.tenantId,
      restaurantId: restaurant._id,
      isActive: true
    }).lean();

    const primaryBranch = branches[0];
    const [categories, items] = primaryBranch
      ? await Promise.all([
          MenuCategory.find({
            tenantId: restaurant.tenantId,
            branchId: primaryBranch._id,
            isActive: true
          })
            .sort({ sortOrder: 1 })
            .lean(),
          MenuItem.find({
            tenantId: restaurant.tenantId,
            branchId: primaryBranch._id
          }).lean()
        ])
      : [[], []];

    res.json({
      success: true,
      data: { restaurant, branches, categories, items }
    });
  })
);

// Public menu by restaurantId (and optional branchId)
router.get(
  "/menu/:restaurantId",
  asyncHandler(async (req, res) => {
    const restaurant = await Restaurant.findOne({
      _id: req.params.restaurantId,
      isActive: true
    }).lean();
    if (!restaurant) {
      throw new AppError("Restaurant not found", 404, "NOT_FOUND");
    }

    const branch = req.query.branchId
      ? await Branch.findOne({ _id: req.query.branchId, tenantId: restaurant.tenantId }).lean()
      : await Branch.findOne({ restaurantId: restaurant._id, tenantId: restaurant.tenantId }).lean();

    if (!branch) {
      throw new AppError("Branch not found", 404, "BRANCH_NOT_FOUND");
    }

    const [categories, items] = await Promise.all([
      MenuCategory.find({ tenantId: restaurant.tenantId, branchId: branch._id, isActive: true })
        .sort({ sortOrder: 1 })
        .lean(),
      MenuItem.find({ tenantId: restaurant.tenantId, branchId: branch._id }).lean()
    ]);

    res.json({ success: true, data: { restaurant, branch, categories, items } });
  })
);

// QR Table Session State + Menu + Active Orders + Active Bill
router.get(
  "/table/:tableToken",
  asyncHandler(async (req, res) => {
    const table = await Table.findOne({ qrToken: req.params.tableToken, isActive: true })
      .populate("assignedWaiterId", "name")
      .lean();
    if (!table) {
      throw new AppError("Invalid or expired table QR code", 404, "INVALID_QR_TOKEN");
    }

    const [restaurant, branch, categories, items, sessionOrders, activeBill, activeRequests] =
      await Promise.all([
        Restaurant.findOne({ _id: table.restaurantId, tenantId: table.tenantId }).lean(),
        Branch.findOne({ _id: table.branchId, tenantId: table.tenantId }).lean(),
        MenuCategory.find({
          tenantId: table.tenantId,
          branchId: table.branchId,
          isActive: true
        })
          .sort({ sortOrder: 1 })
          .lean(),
        MenuItem.find({ tenantId: table.tenantId, branchId: table.branchId })
          .sort({ isFeatured: -1, name: 1 })
          .lean(),
        table.activeSessionId
          ? Order.find({
              tenantId: table.tenantId,
              sessionId: table.activeSessionId,
              status: { $ne: "Cancelled" }
            })
              .sort({ createdAt: -1 })
              .lean()
          : [],
        table.activeSessionId
          ? Bill.findOne({
              tenantId: table.tenantId,
              sessionId: table.activeSessionId
            }).lean()
          : null,
        ServiceRequest.find({
          tenantId: table.tenantId,
          tableId: table._id,
          status: { $in: ["pending", "acknowledged"] }
        })
          .sort({ createdAt: -1 })
          .lean()
      ]);

    res.json({
      success: true,
      data: {
        restaurant,
        branch,
        table: {
          id: String(table._id),
          tableNumber: table.tableNumber,
          zone: table.zone,
          capacity: table.capacity,
          status: table.status,
          qrToken: table.qrToken,
          assignedWaiter: table.assignedWaiterId ? { name: table.assignedWaiterId.name } : null
        },
        categories,
        items,
        orders: sessionOrders,
        bill: activeBill,
        serviceRequests: activeRequests
      }
    });
  })
);

// Place QR Order
router.post(
  "/table/:tableToken/orders",
  validate({ body: createCustomerOrderSchema }),
  asyncHandler(async (req, res) => {
    const table = await resolveTableByQrToken(req.params.tableToken);
    const result = await createOrderForTable({
      table,
      itemsInput: req.body.items,
      source: "qr",
      customerName: req.body.customerName || "Table Guest",
      guestCount: req.body.guestCount || 2,
      specialInstructions: req.body.specialInstructions || ""
    });

    res.status(201).json({ success: true, data: result.order });
  })
);

// Customer Cancel Order (Allowed only before Kitchen starts preparing)
router.post(
  "/table/:tableToken/orders/:orderId/cancel",
  asyncHandler(async (req, res) => {
    const table = await resolveTableByQrToken(req.params.tableToken);
    const cancelled = await cancelCustomerOrder({
      table,
      orderId: req.params.orderId
    });
    res.json({ success: true, data: cancelled });
  })
);

// Customer Service Request (Water, Napkins, Call Waiter, Request Bill)
const customerServiceSchema = z.object({
  type: z.enum(["water", "napkins", "call_waiter", "request_bill", "cutlery", "other"]),
  note: z.string().max(200).optional().default("")
});

router.post(
  "/table/:tableToken/service-requests",
  validate({ body: customerServiceSchema }),
  asyncHandler(async (req, res) => {
    const table = await resolveTableByQrToken(req.params.tableToken);

    const sr = await ServiceRequest.create({
      tenantId: table.tenantId,
      restaurantId: table.restaurantId,
      branchId: table.branchId,
      tableId: table._id,
      waiterId: table.assignedWaiterId || null,
      type: req.body.type,
      note: req.body.note
    });

    if (req.body.type === "request_bill" && table.activeSessionId && table.status !== "PaymentPending") {
      table.status = "BillRequested";
      await table.save();
    }

    const populatedSr = await ServiceRequest.findById(sr._id)
      .populate("tableId", "tableNumber zone")
      .lean();

    const targetRooms = [
      rooms.branch(table.branchId),
      table.assignedWaiterId ? rooms.waiter(table.assignedWaiterId) : null,
      rooms.table(table._id)
    ];

    emitToRooms(targetRooms, SOCKET_EVENTS.SERVICE_REQUESTED, { serviceRequest: populatedSr });

    if (req.body.type === "request_bill") {
      if (table.activeSessionId) {
        try {
          await generateConsolidatedBillForTable({
            tableId: table._id,
            tenantId: table.tenantId,
            branchId: table.branchId
          });
        } catch {
          // If no orders exist yet, just leave status update
          const populatedTable = await Table.findById(table._id)
            .populate("assignedWaiterId", "name email")
            .lean();
          emitToRooms(targetRooms, SOCKET_EVENTS.TABLE_STATUS_UPDATED, { table: populatedTable });
        }
      }
    }

    res.status(201).json({ success: true, data: populatedSr });
  })
);

// Customer Generate/View Consolidated Bill for Current Table Session
router.post(
  "/table/:tableToken/bill",
  asyncHandler(async (req, res) => {
    const table = await resolveTableByQrToken(req.params.tableToken);
    const { bill } = await generateConsolidatedBillForTable({
      tableId: table._id,
      tenantId: table.tenantId,
      branchId: table.branchId
    });
    res.json({ success: true, data: bill });
  })
);

// Customer Initiate Online Payment (Razorpay or Local Sandbox Simulator)
router.post(
  "/table/:tableToken/pay/create-intent",
  asyncHandler(async (req, res) => {
    const table = await resolveTableByQrToken(req.params.tableToken);
    if (!table.activeSessionId) {
      throw new AppError("No active session bill found for this table", 400, "NO_ACTIVE_SESSION");
    }

    let bill = await Bill.findOne({
      sessionId: table.activeSessionId,
      tenantId: table.tenantId
    });
    if (!bill) {
      const generated = await generateConsolidatedBillForTable({
        tableId: table._id,
        tenantId: table.tenantId,
        branchId: table.branchId
      });
      bill = generated.bill;
    }

    const intent = await createGatewayPaymentIntent(bill);
    res.json({ success: true, data: intent });
  })
);

const verifyCustomerPaymentSchema = z.object({
  providerOrderId: z.string().min(1),
  providerPaymentId: z.string().optional().default(""),
  signature: z.string().min(1)
});

router.post(
  "/table/:tableToken/pay/verify",
  validate({ body: verifyCustomerPaymentSchema }),
  asyncHandler(async (req, res) => {
    const table = await resolveTableByQrToken(req.params.tableToken);
    const bill = await Bill.findOne({
      tableId: table._id,
      tenantId: table.tenantId,
      status: { $in: ["unpaid", "partial"] }
    }).sort({ createdAt: -1 });

    if (!bill) {
      throw new AppError("Unpaid bill not found for this table", 404, "BILL_NOT_FOUND");
    }

    const result = await verifyGatewayPayment({
      bill,
      providerOrderId: req.body.providerOrderId,
      providerPaymentId: req.body.providerPaymentId,
      signature: req.body.signature
    });

    res.json({ success: true, data: result });
  })
);

// Standalone Branch Kitchen Display System (KDS) endpoints scoped strictly by branch.kdsToken
async function resolveBranchByKdsToken(kdsToken) {
  const branch = await Branch.findOne({ kdsToken: String(kdsToken), isActive: true }).lean();
  if (!branch) {
    throw new AppError("Invalid or rotated Kitchen Display link", 404, "INVALID_KDS_TOKEN");
  }
  return branch;
}

router.get(
  "/kds/:kdsToken",
  asyncHandler(async (req, res) => {
    const branch = await resolveBranchByKdsToken(req.params.kdsToken);
    const [restaurant, orders, menuItems] = await Promise.all([
      Restaurant.findOne({ _id: branch.restaurantId, tenantId: branch.tenantId })
        .select("name slug")
        .lean(),
      Order.find({
        tenantId: branch.tenantId,
        branchId: branch._id,
        status: { $in: ["Created", "Confirmed", "Preparing", "Ready"] }
      })
        .populate("tableId", "tableNumber zone")
        .populate("waiterId", "name")
        .sort({ createdAt: 1 })
        .lean(),
      MenuItem.find({ tenantId: branch.tenantId, branchId: branch._id })
        .select("name isAvailable")
        .sort({ name: 1 })
        .lean()
    ]);

    res.json({
      success: true,
      data: {
        restaurant,
        branch: { id: String(branch._id), name: branch.name, code: branch.code },
        orders,
        menuItems
      }
    });
  })
);

const kdsOrderStatusSchema = z.object({
  status: z.enum(["Preparing", "Ready"]),
  estimatedPrepMins: z.number().int().min(1).max(180).optional()
});

router.patch(
  "/kds/:kdsToken/orders/:orderId/status",
  validate({ body: kdsOrderStatusSchema }),
  asyncHandler(async (req, res) => {
    const branch = await resolveBranchByKdsToken(req.params.kdsToken);
    const updated = await transitionOrderStatus({
      orderId: req.params.orderId,
      nextStatus: req.body.status,
      estimatedPrepMins: req.body.estimatedPrepMins ?? null,
      tenantContext: {
        tenantId: String(branch.tenantId),
        branchId: String(branch._id),
        userId: "kds-display",
        role: "kitchen"
      }
    });
    res.json({ success: true, data: updated });
  })
);

const kdsItemStatusSchema = z.object({
  status: z.enum(["preparing", "ready"])
});

router.patch(
  "/kds/:kdsToken/orders/:orderId/items/:itemId",
  validate({ body: kdsItemStatusSchema }),
  asyncHandler(async (req, res) => {
    const branch = await resolveBranchByKdsToken(req.params.kdsToken);
    const updated = await transitionOrderItemStatus({
      orderId: req.params.orderId,
      itemId: req.params.itemId,
      nextItemStatus: req.body.status,
      tenantContext: {
        tenantId: String(branch.tenantId),
        branchId: String(branch._id),
        userId: "kds-display",
        role: "kitchen"
      }
    });
    res.json({ success: true, data: updated });
  })
);

router.patch(
  "/kds/:kdsToken/menu/:itemId/availability",
  asyncHandler(async (req, res) => {
    const branch = await resolveBranchByKdsToken(req.params.kdsToken);
    const item = await MenuItem.findOne({
      _id: req.params.itemId,
      tenantId: branch.tenantId,
      branchId: branch._id
    });
    if (!item) throw new AppError("Menu item not found", 404, "NOT_FOUND");

    item.isAvailable =
      typeof req.body.isAvailable === "boolean" ? req.body.isAvailable : !item.isAvailable;
    await item.save();

    emitToRooms(
      [
        rooms.branch(branch._id),
        rooms.kitchen(branch._id),
        rooms.publicBranch(branch._id)
      ],
      SOCKET_EVENTS.MENU_AVAILABILITY_UPDATED,
      { itemId: String(item._id), isAvailable: item.isAvailable, item: item.toObject() }
    );

    res.json({ success: true, data: item });
  })
);

export default router;
