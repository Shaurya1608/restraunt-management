import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { Branch } from "../modules/branches/branch.model.js";
import { seedSampleMenuForBranch } from "../modules/menu/menuSeed.service.js";

async function runMenuSeed() {
  await connectDatabase();

  const branches = await Branch.find({ isActive: true }).lean();
  if (!branches.length) {
    console.log("⚠️  No active restaurant branches found in MongoDB.");
    console.log("   Register your restaurant first at http://localhost:3000/login?mode=register,");
    console.log("   then run `npm run seed:menu` or click 'Import Sample Menu' inside /admin.");
    await disconnectDatabase();
    process.exit(0);
  }

  for (const branch of branches) {
    const result = await seedSampleMenuForBranch({
      tenantId: branch.tenantId,
      restaurantId: branch.restaurantId,
      branchId: branch._id
    });
    console.log(
      `✅ Seeded menu for "${branch.name}" (${branch.code}): ${result.createdCount} added, ${result.updatedCount} updated (${result.categoriesCount} categories).`
    );
  }

  await disconnectDatabase();
}

runMenuSeed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Menu seed failed:", err);
    process.exit(1);
  });
