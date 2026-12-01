import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import { env } from "../../config/environment.js";
import { MenuCategory, MenuItem } from "./menu.model.js";
import { seedSampleMenuForBranch } from "./menuSeed.service.js";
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

const uploadDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || ".jpg";
      cb(null, `item-${Date.now()}${ext}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 }
});

if (env.hasCloudinary) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret
  });
}

router.use(authenticate, tenantContext);

const categorySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional()
});

const menuItemSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  price: z.number().min(0),
  imageUrl: z.string().optional(),
  dietaryType: z.enum(["veg", "non-veg", "vegan", "egg"]).default("veg"),
  prepTimeMins: z.number().int().min(1).max(180).default(15),
  tags: z.array(z.string()).optional(),
  addons: z
    .array(
      z.object({
        name: z.string().min(1),
        price: z.number().min(0)
      })
    )
    .optional(),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false)
});

function publishMenuChange(branchId, payload = {}) {
  emitToRooms(
    [rooms.branch(branchId), rooms.kitchen(branchId), rooms.publicBranch(branchId)],
    SOCKET_EVENTS.MENU_UPDATED,
    payload
  );
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const [categories, items] = await Promise.all([
      MenuCategory.find({ tenantId, branchId }).sort({ sortOrder: 1, name: 1 }).lean(),
      MenuItem.find({ tenantId, branchId }).sort({ isFeatured: -1, name: 1 }).lean()
    ]);

    res.json({ success: true, data: { categories, items } });
  })
);

router.post(
  "/categories",
  authorize("menu.manage"),
  validate({ body: categorySchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId } = req.tenantContext;
    const category = await MenuCategory.create({
      tenantId,
      restaurantId,
      branchId,
      ...req.body
    });
    publishMenuChange(branchId, { action: "category:created", category });
    res.status(201).json({ success: true, data: category });
  })
);

router.patch(
  "/categories/:categoryId",
  authorize("menu.manage"),
  validate({ body: categorySchema.partial() }),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const category = await MenuCategory.findOneAndUpdate(
      { _id: req.params.categoryId, tenantId, branchId },
      { $set: req.body },
      { new: true }
    ).lean();
    if (!category) throw new AppError("Category not found", 404, "NOT_FOUND");
    publishMenuChange(branchId, { action: "category:updated", category });
    res.json({ success: true, data: category });
  })
);

router.post(
  "/items",
  authorize("menu.manage"),
  validate({ body: menuItemSchema }),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId } = req.tenantContext;
    const category = await MenuCategory.findOne({
      _id: req.body.categoryId,
      tenantId,
      branchId
    }).lean();
    if (!category) {
      throw new AppError("Menu category not found in this branch", 404, "CATEGORY_NOT_FOUND");
    }

    const item = await MenuItem.create({
      tenantId,
      restaurantId,
      branchId,
      ...req.body
    });
    publishMenuChange(branchId, { action: "item:created", item });
    res.status(201).json({ success: true, data: item });
  })
);

router.patch(
  "/items/:itemId",
  authorize("menu.manage"),
  validate({ body: menuItemSchema.partial() }),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const item = await MenuItem.findOneAndUpdate(
      { _id: req.params.itemId, tenantId, branchId },
      { $set: req.body },
      { new: true }
    ).lean();
    if (!item) throw new AppError("Menu item not found", 404, "NOT_FOUND");

    if (typeof req.body.isAvailable === "boolean") {
      emitToRooms(
        [rooms.branch(branchId), rooms.kitchen(branchId), rooms.publicBranch(branchId)],
        SOCKET_EVENTS.MENU_AVAILABILITY_UPDATED,
        { itemId: String(item._id), isAvailable: item.isAvailable, item }
      );
    }
    publishMenuChange(branchId, { action: "item:updated", item });

    res.json({ success: true, data: item });
  })
);

router.patch(
  "/items/:itemId/availability",
  authorize("menu.manage", "kitchen.orders.update"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const item = await MenuItem.findOne({ _id: req.params.itemId, tenantId, branchId });
    if (!item) throw new AppError("Menu item not found", 404, "NOT_FOUND");

    item.isAvailable =
      typeof req.body.isAvailable === "boolean" ? req.body.isAvailable : !item.isAvailable;
    await item.save();

    emitToRooms(
      [rooms.branch(branchId), rooms.kitchen(branchId), rooms.publicBranch(branchId)],
      SOCKET_EVENTS.MENU_AVAILABILITY_UPDATED,
      { itemId: String(item._id), isAvailable: item.isAvailable, item: item.toObject() }
    );

    res.json({ success: true, data: item });
  })
);

router.delete(
  "/items/:itemId",
  authorize("menu.manage"),
  asyncHandler(async (req, res) => {
    const { tenantId, branchId } = req.tenantContext;
    const deleted = await MenuItem.findOneAndDelete({
      _id: req.params.itemId,
      tenantId,
      branchId
    }).lean();
    if (!deleted) throw new AppError("Menu item not found", 404, "NOT_FOUND");
    publishMenuChange(branchId, { action: "item:deleted", itemId: req.params.itemId });
    res.json({ success: true, data: { deletedId: req.params.itemId } });
  })
);

router.post(
  "/upload-image",
  authorize("menu.manage"),
  upload.single("image"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError("No image file uploaded", 400, "NO_FILE");
    }

    if (env.hasCloudinary) {
      const result = await cloudinary.uploader.upload(req.file.path, {
        folder: "restaurant-saas/menu"
      });
      fs.unlink(req.file.path, () => {});
      return res.json({ success: true, data: { imageUrl: result.secure_url, provider: "cloudinary" } });
    }

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    return res.json({
      success: true,
      data: { imageUrl: `${baseUrl}/uploads/${req.file.filename}`, provider: "local" }
    });
  })
);

router.post(
  "/seed-sample",
  authorize("menu.manage"),
  asyncHandler(async (req, res) => {
    const { tenantId, restaurantId, branchId } = req.tenantContext;
    const summary = await seedSampleMenuForBranch({ tenantId, restaurantId, branchId });
    publishMenuChange(branchId, { action: "menu:seeded", summary });
    res.status(201).json({ success: true, data: summary });
  })
);

export default router;
