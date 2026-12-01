import { v2 as cloudinary } from "cloudinary";
import { env } from "../../config/environment.js";
import { MenuCategory, MenuItem } from "./menu.model.js";

if (env.hasCloudinary) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret
  });
}

const SAMPLE_CATEGORIES = [
  { name: "Artisanal Starters", description: "Small plates & crisp shareables", sortOrder: 1 },
  { name: "Wood-Fired Mains", description: "Hearth-baked flatbreads, grills & entrees", sortOrder: 2 },
  { name: "Signature Bowls", description: "Wholesome curries, risottos & grain bowls", sortOrder: 3 },
  { name: "Handcrafted Desserts", description: "House-made patisserie & warm puddings", sortOrder: 4 },
  { name: "Specialty Beverages", description: "Cold-pressed elixirs, mocktails & pour-overs", sortOrder: 5 }
];

const SAMPLE_ITEMS = [
  {
    category: "Artisanal Starters",
    slug: "truffle-burrata-sourdough",
    name: "Truffle Burrata & Charred Sourdough",
    description: "Creamy fresh burrata, heirloom cherry tomatoes, basil oil, toasted country sourdough.",
    price: 420,
    dietaryType: "veg",
    prepTimeMins: 10,
    isFeatured: true,
    addons: [{ name: "Extra Sourdough Slice", price: 60 }, { name: "Chilli Oil Drizzle", price: 40 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1608897013039-887f21d8c804?w=800&q=80"
  },
  {
    category: "Artisanal Starters",
    slug: "crispy-lotus-stem",
    name: "Crispy Lotus Stem & Honey Chilli",
    description: "Wok-tossed crispy lotus root glazed with toasted sesame, scallions, and wildflower honey.",
    price: 340,
    dietaryType: "vegan",
    prepTimeMins: 12,
    isFeatured: true,
    addons: [{ name: "Roasted Peanuts", price: 40 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1541529086526-db283c563270?w=800&q=80"
  },
  {
    category: "Artisanal Starters",
    slug: "smoked-pepper-chicken-skewers",
    name: "Smoked Pepper Chicken Skewers",
    description: "Charcoal-grilled tender chicken skewers with Tellicherry black pepper & mint labneh.",
    price: 460,
    dietaryType: "non-veg",
    prepTimeMins: 15,
    addons: [{ name: "Extra Mint Labneh", price: 50 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=800&q=80"
  },
  {
    category: "Artisanal Starters",
    slug: "avocado-edamame-tartine",
    name: "Avocado & Edamame Tartine",
    description: "Smashed Hass avocado, sea-salted edamame, pickled radish, microgreens on multigrain.",
    price: 380,
    dietaryType: "vegan",
    prepTimeMins: 10,
    sourceImageUrl: "https://images.unsplash.com/photo-1525351484163-7529414344d8?w=800&q=80"
  },
  {
    category: "Wood-Fired Mains",
    slug: "wild-mushroom-pizza",
    name: "Wild Mushroom & Thyme Neapolitan Pizza",
    description: "48-hour fermented dough, cremini & shiitake mushrooms, fior di latte, roasted garlic.",
    price: 580,
    dietaryType: "veg",
    prepTimeMins: 18,
    isFeatured: true,
    addons: [{ name: "Truffle Oil", price: 90 }, { name: "Burrata Topping", price: 140 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=800&q=80"
  },
  {
    category: "Wood-Fired Mains",
    slug: "herb-crusted-salmon",
    name: "Herb-Crusted Norwegian Salmon",
    description: "Pan-seared salmon fillet, saffron lemon veloute, charred asparagus, crushed baby potatoes.",
    price: 890,
    dietaryType: "non-veg",
    prepTimeMins: 22,
    isFeatured: true,
    sourceImageUrl: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=800&q=80"
  },
  {
    category: "Wood-Fired Mains",
    slug: "chargrilled-peri-peri-chicken",
    name: "Chargrilled Peri-Peri Half Chicken",
    description: "Free-range half chicken marinated 24 hours in citrus-herb peri-peri with rosemary fries.",
    price: 690,
    dietaryType: "non-veg",
    prepTimeMins: 20,
    addons: [{ name: "Garlic Aioli Dip", price: 50 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?w=800&q=80"
  },
  {
    category: "Wood-Fired Mains",
    slug: "saffron-paneer-steak",
    name: "Saffron Paneer Steak & Ratatouille",
    description: "Cottage cheese steak infused with saffron over slow-braised Provencal vegetables.",
    price: 560,
    dietaryType: "veg",
    prepTimeMins: 18,
    sourceImageUrl: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=800&q=80"
  },
  {
    category: "Signature Bowls",
    slug: "thai-green-curry-bowl",
    name: "Thai Green Curry & Jasmine Rice Bowl",
    description: "Fragrant lemongrass-galangal coconut curry, baby corn, water chestnuts, jasmine rice.",
    price: 510,
    dietaryType: "vegan",
    prepTimeMins: 15,
    addons: [{ name: "Grilled Tofu", price: 80 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?w=800&q=80"
  },
  {
    category: "Signature Bowls",
    slug: "malabar-prawn-moilee",
    name: "Malabar Prawn Moilee & Appam",
    description: "Coastal tiger prawns simmered in spiced coconut milk, curry leaves, 2 lace hoppers.",
    price: 740,
    dietaryType: "non-veg",
    prepTimeMins: 18,
    addons: [{ name: "Extra Appam", price: 55 }],
    sourceImageUrl: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=800&q=80"
  },
  {
    category: "Signature Bowls",
    slug: "roasted-pumpkin-risotto",
    name: "Roasted Pumpkin & Sage Risotto",
    description: "Creamy Arborio rice slow-cooked with caramelized butternut squash, crispy sage & parmesan.",
    price: 540,
    dietaryType: "veg",
    prepTimeMins: 20,
    sourceImageUrl: "https://images.unsplash.com/photo-1476124369491-e7addf5db371?w=800&q=80"
  },
  {
    category: "Signature Bowls",
    slug: "mediterranean-harvest-bowl",
    name: "Mediterranean Quinoa & Falafel Bowl",
    description: "Herbed quinoa, crisp chickpea falafel, roasted peppers, hummus, pickled red onion.",
    price: 450,
    dietaryType: "vegan",
    prepTimeMins: 12,
    sourceImageUrl: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=80"
  },
  {
    category: "Handcrafted Desserts",
    slug: "basque-burnt-cheesecake",
    name: "Basque Burnt Cheesecake",
    description: "Caramelized San Sebastian style cheesecake served with tart berry compote.",
    price: 360,
    dietaryType: "egg",
    prepTimeMins: 8,
    isFeatured: true,
    sourceImageUrl: "https://images.unsplash.com/photo-1533134242443-d4fd215305ad?w=800&q=80"
  },
  {
    category: "Handcrafted Desserts",
    slug: "dark-chocolate-fondant",
    name: "Single-Origin Dark Chocolate Fondant",
    description: "70% dark chocolate molten cake with Madagascar vanilla bean gelato.",
    price: 390,
    dietaryType: "veg",
    prepTimeMins: 14,
    sourceImageUrl: "https://images.unsplash.com/photo-1624353365286-3f8d62daad51?w=800&q=80"
  },
  {
    category: "Specialty Beverages",
    slug: "yuzu-elderflower-cooler",
    name: "Yuzu & Elderflower Sparkling Cooler",
    description: "Japanese yuzu citrus, elderflower cordial, crushed mint, artisanal club soda.",
    price: 240,
    dietaryType: "vegan",
    prepTimeMins: 5,
    isFeatured: true,
    sourceImageUrl: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=800&q=80"
  },
  {
    category: "Specialty Beverages",
    slug: "saffron-pistachio-cold-brew",
    name: "Saffron Pistachio Cold Brew Latte",
    description: "18-hour arabica cold brew shaken with saffron milk & roasted pistachio cream.",
    price: 270,
    dietaryType: "veg",
    prepTimeMins: 5,
    sourceImageUrl: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=800&q=80"
  }
];

async function uploadDishImageToCloudinary(slug, sourceImageUrl) {
  if (!env.hasCloudinary || !sourceImageUrl) {
    return sourceImageUrl || "";
  }
  try {
    const result = await cloudinary.uploader.upload(sourceImageUrl, {
      folder: "restaurant-saas/menu",
      public_id: slug,
      overwrite: false,
      unique_filename: false,
      transformation: [{ width: 800, height: 600, crop: "fill", quality: "auto", fetch_format: "auto" }]
    });
    return result.secure_url;
  } catch (err) {
    console.warn(`[MenuSeed] Cloudinary upload fallback for ${slug}:`, err.message);
    return sourceImageUrl;
  }
}

export async function seedSampleMenuForBranch({ tenantId, restaurantId, branchId }) {
  const categoryMap = new Map();

  for (const catDef of SAMPLE_CATEGORIES) {
    let cat = await MenuCategory.findOne({ tenantId, branchId, name: catDef.name });
    if (!cat) {
      cat = await MenuCategory.create({
        tenantId,
        restaurantId,
        branchId,
        ...catDef
      });
    }
    categoryMap.set(catDef.name, cat._id);
  }

  // Upload images in small concurrent batches
  const uploadedUrls = new Map();
  const batchSize = 4;
  for (let i = 0; i < SAMPLE_ITEMS.length; i += batchSize) {
    const slice = SAMPLE_ITEMS.slice(i, i + batchSize);
    const urls = await Promise.all(
      slice.map((item) => uploadDishImageToCloudinary(item.slug, item.sourceImageUrl))
    );
    slice.forEach((item, idx) => uploadedUrls.set(item.slug, urls[idx]));
  }

  let createdCount = 0;
  let updatedCount = 0;

  for (const itemDef of SAMPLE_ITEMS) {
    const categoryId = categoryMap.get(itemDef.category);
    const imageUrl = uploadedUrls.get(itemDef.slug) || "";

    const existing = await MenuItem.findOne({ tenantId, branchId, name: itemDef.name });
    if (existing) {
      if (!existing.imageUrl && imageUrl) {
        existing.imageUrl = imageUrl;
        await existing.save();
        updatedCount += 1;
      }
      continue;
    }

    await MenuItem.create({
      tenantId,
      restaurantId,
      branchId,
      categoryId,
      name: itemDef.name,
      description: itemDef.description,
      price: itemDef.price,
      imageUrl,
      dietaryType: itemDef.dietaryType,
      prepTimeMins: itemDef.prepTimeMins,
      addons: itemDef.addons || [],
      isFeatured: Boolean(itemDef.isFeatured),
      isAvailable: true
    });
    createdCount += 1;
  }

  return {
    categoriesCount: SAMPLE_CATEGORIES.length,
    createdCount,
    updatedCount,
    totalSampleItems: SAMPLE_ITEMS.length
  };
}
