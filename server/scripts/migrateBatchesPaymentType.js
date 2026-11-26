import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import BatchDistribution from "../models/BatchDistribution.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/* يقرأ .env من فولدر server (فولدر الأب) */
dotenv.config({ path: path.join(__dirname, "..", ".env") });

async function migrate() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error("❌ MONGO_URI مش موجود في .env");
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log("✅ Connected");

  const result = await BatchDistribution.updateMany(
    { paymentType: { $exists: false } },
    {
      $set: {
        paymentType: "cash",
        useRecipe: false,
        type: "recipients",
        category: "general",
      },
    }
  );

  console.log(`✅ Updated ${result.modifiedCount} batches`);

  await mongoose.disconnect();
  process.exit(0);
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});