import { z } from "zod";
import { ORDER_STATUSES, ORDER_ITEM_STATUSES } from "./order.model.js";

export const createOrderItemsSchema = z
  .array(
    z.object({
      menuItemId: z.string().min(1),
      quantity: z.number().int().min(1).max(50),
      selectedAddonNames: z.array(z.string()).optional().default([]),
      notes: z.string().max(240).optional().default("")
    })
  )
  .min(1, "At least one item is required");

export const createStaffOrderSchema = z.object({
  tableId: z.string().min(1),
  customerName: z.string().max(80).optional(),
  specialInstructions: z.string().max(400).optional(),
  items: createOrderItemsSchema
});

export const createCustomerOrderSchema = z.object({
  customerName: z.string().max(80).optional(),
  guestCount: z.number().int().min(1).max(30).optional(),
  specialInstructions: z.string().max(400).optional(),
  items: createOrderItemsSchema
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  estimatedPrepMins: z.number().int().min(1).max(180).optional()
});

export const updateOrderItemStatusSchema = z.object({
  status: z.enum(ORDER_ITEM_STATUSES)
});
