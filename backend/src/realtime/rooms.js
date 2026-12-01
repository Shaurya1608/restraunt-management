function idOf(ref) {
  if (!ref) return "";
  return String(ref._id || ref);
}

export const rooms = {
  tenant: (tenantId) => `tenant:${idOf(tenantId)}`,
  branch: (branchId) => `branch:${idOf(branchId)}`,
  publicBranch: (branchId) => `public-branch:${idOf(branchId)}`,
  kitchen: (branchId) => `kitchen:${idOf(branchId)}`,
  waiter: (userId) => `waiter:${idOf(userId)}`,
  table: (tableId) => `table:${idOf(tableId)}`
};
