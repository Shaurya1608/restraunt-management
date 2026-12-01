export const ROLES = {
  OWNER: "owner",
  ADMIN: "admin",
  MANAGER: "manager",
  RECEPTION: "reception",
  WAITER: "waiter",
  KITCHEN: "kitchen",
  CUSTOMER: "customer"
};

export const ROLE_PERMISSIONS = {
  owner: [
    "restaurant.manage",
    "branches.manage",
    "staff.manage",
    "staff.view",
    "tables.manage",
    "tables.view",
    "menu.manage",
    "orders.view",
    "orders.create",
    "orders.assign",
    "orders.update",
    "kitchen.orders.view",
    "kitchen.orders.update",
    "billing.manage",
    "billing.request",
    "payments.manage",
    "service.handle",
    "reports.view"
  ],
  admin: [
    "restaurant.manage",
    "branches.manage",
    "staff.manage",
    "staff.view",
    "tables.manage",
    "tables.view",
    "menu.manage",
    "orders.view",
    "orders.create",
    "orders.assign",
    "orders.update",
    "kitchen.orders.view",
    "billing.manage",
    "billing.request",
    "payments.manage",
    "service.handle",
    "reports.view"
  ],
  manager: [
    "tables.manage",
    "tables.view",
    "menu.manage",
    "orders.view",
    "orders.create",
    "orders.assign",
    "orders.update",
    "kitchen.orders.view",
    "kitchen.orders.update",
    "billing.manage",
    "billing.request",
    "payments.manage",
    "staff.view",
    "service.handle",
    "reports.view"
  ],
  reception: [
    "tables.manage",
    "tables.view",
    "orders.view",
    "orders.create",
    "orders.assign",
    "orders.update",
    "billing.manage",
    "billing.request",
    "payments.manage",
    "staff.view",
    "service.handle"
  ],
  waiter: [
    "tables.assigned.view",
    "orders.assigned.view",
    "orders.create",
    "orders.update",
    "service.handle",
    "billing.request"
  ],
  kitchen: [
    "kitchen.orders.view",
    "kitchen.orders.update"
  ]
};

export function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || [];
}
