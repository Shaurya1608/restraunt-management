import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { Tenant } from "../modules/tenants/tenant.model.js";
import { Restaurant } from "../modules/restaurants/restaurant.model.js";
import { Branch } from "../modules/branches/branch.model.js";
import { User } from "../modules/users/user.model.js";
import { RefreshSession } from "../modules/auth/session.model.js";
import { StaffAssignment } from "../modules/staff/staffAssignment.model.js";
import { Table } from "../modules/tables/table.model.js";
import { DiningSession } from "../modules/tables/diningSession.model.js";
import { MenuCategory, MenuItem } from "../modules/menu/menu.model.js";
import { Order } from "../modules/orders/order.model.js";
import { Bill } from "../modules/billing/bill.model.js";
import { Payment } from "../modules/payments/payment.model.js";
import { ServiceRequest } from "../modules/service-requests/serviceRequest.model.js";

async function cleanDatabase() {
  await connectDatabase();
  await Promise.all([
    Tenant.deleteMany({}),
    Restaurant.deleteMany({}),
    Branch.deleteMany({}),
    User.deleteMany({}),
    RefreshSession.deleteMany({}),
    StaffAssignment.deleteMany({}),
    Table.deleteMany({}),
    DiningSession.deleteMany({}),
    MenuCategory.deleteMany({}),
    MenuItem.deleteMany({}),
    Order.deleteMany({}),
    Bill.deleteMany({}),
    Payment.deleteMany({}),
    ServiceRequest.deleteMany({})
  ]);
  console.log("✅ Database cleaned — ready for production owner onboarding at /login.");
  await disconnectDatabase();
}

cleanDatabase()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Failed to clean database:", err);
    process.exit(1);
  });
