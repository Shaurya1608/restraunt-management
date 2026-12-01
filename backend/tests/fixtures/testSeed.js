import bcrypt from "bcryptjs";
import { Tenant } from "../../src/modules/tenants/tenant.model.js";
import { Restaurant } from "../../src/modules/restaurants/restaurant.model.js";
import { Branch } from "../../src/modules/branches/branch.model.js";
import { User } from "../../src/modules/users/user.model.js";
import { RefreshSession } from "../../src/modules/auth/session.model.js";
import { StaffAssignment } from "../../src/modules/staff/staffAssignment.model.js";
import { Table } from "../../src/modules/tables/table.model.js";
import { DiningSession } from "../../src/modules/tables/diningSession.model.js";
import { MenuCategory, MenuItem } from "../../src/modules/menu/menu.model.js";
import { Order } from "../../src/modules/orders/order.model.js";
import { Bill } from "../../src/modules/billing/bill.model.js";
import { Payment } from "../../src/modules/payments/payment.model.js";
import { ServiceRequest } from "../../src/modules/service-requests/serviceRequest.model.js";
import { ROLES } from "../../src/modules/roles/roles.constants.js";

export async function createTestFixture() {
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

  const passwordHash = await bcrypt.hash("TestPass123", 10);

  const tenantA = await Tenant.create({
    name: "Alpha Hospitality Group",
    slug: "alpha-group",
    plan: "pro"
  });
  const restaurantA = await Restaurant.create({
    tenantId: tenantA._id,
    name: "Alpha Bistro",
    slug: "alpha-bistro",
    currency: "INR",
    currencySymbol: "₹",
    taxConfig: { taxName: "GST", taxPercentage: 5, serviceChargePercentage: 5 }
  });
  const branchDowntown = await Branch.create({
    tenantId: tenantA._id,
    restaurantId: restaurantA._id,
    name: "Downtown",
    code: "DT-01"
  });

  const staffSpecs = [
    { key: "owner", name: "Owner A", email: "owner@alpha.test", role: ROLES.OWNER },
    { key: "admin", name: "Admin A", email: "admin@alpha.test", role: ROLES.ADMIN },
    { key: "manager", name: "Manager A", email: "manager@alpha.test", role: ROLES.MANAGER },
    { key: "reception", name: "Reception A", email: "reception@alpha.test", role: ROLES.RECEPTION },
    { key: "waiter1", name: "Waiter 1", email: "waiter1@alpha.test", role: ROLES.WAITER },
    { key: "waiter2", name: "Waiter 2", email: "waiter2@alpha.test", role: ROLES.WAITER },
    { key: "kitchen", name: "Kitchen A", email: "kitchen@alpha.test", role: ROLES.KITCHEN }
  ];

  const usersByKey = {};
  for (const spec of staffSpecs) {
    const user = await User.create({
      tenantId: tenantA._id,
      name: spec.name,
      email: spec.email,
      passwordHash
    });
    usersByKey[spec.key] = user;
    await StaffAssignment.create({
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      userId: user._id,
      role: spec.role,
      isPrimary: true
    });
  }

  const tables = await Table.insertMany([
    {
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      tableNumber: "T01",
      zone: "Main Hall",
      capacity: 4,
      qrToken: "tbl-test-01",
      assignedWaiterId: usersByKey.waiter1._id
    },
    {
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      tableNumber: "T02",
      zone: "Main Hall",
      capacity: 4,
      qrToken: "tbl-test-02",
      assignedWaiterId: usersByKey.waiter1._id
    },
    {
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      tableNumber: "T06",
      zone: "Patio",
      capacity: 4,
      qrToken: "tbl-test-06",
      assignedWaiterId: usersByKey.waiter2._id
    }
  ]);

  const cat = await MenuCategory.create({
    tenantId: tenantA._id,
    restaurantId: restaurantA._id,
    branchId: branchDowntown._id,
    name: "Mains"
  });

  const menuItems = await MenuItem.insertMany([
    {
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      categoryId: cat._id,
      name: "Truffle Burrata",
      price: 420,
      dietaryType: "veg",
      addons: [{ name: "Extra Sourdough Slice", price: 60 }]
    },
    {
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      categoryId: cat._id,
      name: "Yuzu Cooler",
      price: 240,
      dietaryType: "vegan"
    },
    {
      tenantId: tenantA._id,
      restaurantId: restaurantA._id,
      branchId: branchDowntown._id,
      categoryId: cat._id,
      name: "Burnt Cheesecake",
      price: 360,
      dietaryType: "egg"
    }
  ]);

  // Tenant B
  const tenantB = await Tenant.create({ name: "Beta Group", slug: "beta-group", plan: "growth" });
  const restaurantB = await Restaurant.create({
    tenantId: tenantB._id,
    name: "Beta Roastery",
    slug: "beta-roastery"
  });
  const branchB = await Branch.create({
    tenantId: tenantB._id,
    restaurantId: restaurantB._id,
    name: "Beta Main",
    code: "BT-01"
  });
  const ownerB = await User.create({
    tenantId: tenantB._id,
    name: "Owner B",
    email: "owner@beta.test",
    passwordHash
  });
  await StaffAssignment.create({
    tenantId: tenantB._id,
    restaurantId: restaurantB._id,
    branchId: branchB._id,
    userId: ownerB._id,
    role: ROLES.OWNER
  });
  await Table.create({
    tenantId: tenantB._id,
    restaurantId: restaurantB._id,
    branchId: branchB._id,
    tableNumber: "VB-01",
    qrToken: "tbl-beta-01"
  });

  return {
    tenantA,
    restaurantA,
    branchDowntown,
    usersByKey,
    tables,
    menuItems,
    tenantB,
    branchB,
    ownerB
  };
}
