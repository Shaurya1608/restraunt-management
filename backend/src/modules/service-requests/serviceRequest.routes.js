import express from "express";
import { z } from "zod";
import { ServiceRequest } from "./serviceRequest.model.js";
import { Table } from "../tables/table.model.js";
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

const updateServiceSchema = z.object({
  status: z.enum(["acknowledged", "resolved"])
});

router.get(
  "/",
  authorize("service.handle", "tables.view"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId, userId, role } = req.tenantContext;
    const filter = { tenantId, branchId };

    if (req.query.status) {
      filter.status = req.query.status;
    } else {
      filter.status = { $in: ["pending", "acknowledged"] };
    }

    if (role === ROLES.WAITER) {
      const myTables = await Table.find({ tenantId, branchId, assignedWaiterId: userId })
        .select("_id")
        .lean();
      filter.$or = [{ waiterId: userId }, { tableId: { $in: myTables.map((t) => t._id) } }];
    }

    const requests = await ServiceRequest.find(filter)
      .populate("tableId", "tableNumber zone")
      .populate("waiterId", "name")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ success: true, data: requests });
  })
);

router.patch(
  "/:requestId",
  authorize("service.handle"),
  validate({ body: updateServiceSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId, userId } = req.tenantContext;
    const update = {
      status: req.body.status,
      ...(req.body.status === "resolved" ? { resolvedBy: userId, resolvedAt: new Date() } : {})
    };

    const doc = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.requestId, tenantId, branchId },
      { $set: update },
      { new: true }
    )
      .populate("tableId", "tableNumber zone")
      .lean();

    if (!doc) {
      throw new AppError("Service request not found", 404, "NOT_FOUND");
    }

    emitToRooms(
      [
        rooms.branch(branchId),
        doc.waiterId ? rooms.waiter(doc.waiterId) : null,
        rooms.table(doc.tableId?._id || doc.tableId)
      ],
      SOCKET_EVENTS.SERVICE_UPDATED,
      { serviceRequest: doc }
    );

    res.json({ success: true, data: doc });
  })
);

export default router;
