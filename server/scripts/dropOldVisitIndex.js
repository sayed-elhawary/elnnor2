import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

/* تحديد مسار .env بالنسبة لمكان السكريبت */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

if (!process.env.MONGO_URI) {
  console.error("❌ MONGO_URI غير موجود في .env — تأكد من اسم المتغير");
  process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI);

try {
  await mongoose.connection.collection("visits").dropIndex("visitNumber_1");
  console.log("✅ Old unique index (visitNumber_1) dropped");
} catch (e) {
  if (e.codeName === "IndexNotFound" || /index not found/i.test(e.message)) {
    console.log("ℹ️ Index visitNumber_1 مش موجود أصلاً — تمام");
  } else {
    console.error("❌ خطأ:", e.message);
  }
}

await mongoose.disconnect();
console.log("✅ Done");