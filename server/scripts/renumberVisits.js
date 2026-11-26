import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import Visit from "../models/Visit.js";

/* 🔑 تحديد مسار .env بالنسبة لمكان السكريبت */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
if (!uri) {
  console.error("❌ لم يتم العثور على MONGO_URI أو MONGODB_URI في server/.env");
  process.exit(1);
}

console.log("🔌 الاتصال بقاعدة البيانات...");
await mongoose.connect(uri);
console.log("✅ متصل بـ DB:", mongoose.connection.name);

/* 🔑 خطوة أمان: شيل أي compound index قديم على (doctor, visitNumber)
   عشان نقدر نعيد الترقيم بدون تعارض مؤقت */
try {
  await mongoose.connection
    .collection("visits")
    .dropIndex("doctor_1_visitNumber_1");
  console.log("🗑️ تم حذف الـ compound index المؤقت doctor_1_visitNumber_1");
} catch (e) {
  if (e.codeName === "IndexNotFound" || /index not found/i.test(e.message)) {
    console.log("ℹ️ مفيش compound index قديم — تمام");
  } else {
    console.warn("⚠️ تحذير:", e.message);
  }
}

/* 🔑 إعادة ترقيم كل كشوف كل دكتور على حدة */
const doctorIds = await Visit.distinct("doctor");
console.log(`👨‍⚕️ عدد الدكاترة: ${doctorIds.length}`);

let totalUpdated = 0;

for (const doctorId of doctorIds) {
  if (!doctorId) continue;

  /* ترتيب الكشوف بالتاريخ ثم بـ _id لضمان ترتيب ثابت */
  const visits = await Visit.find({ doctor: doctorId })
    .sort({ date: 1, _id: 1 })
    .select("_id visitNumber");

  let n = 1;
  for (const v of visits) {
    const newNumber = String(n).padStart(3, "0");
    if (v.visitNumber !== newNumber) {
      await Visit.updateOne(
        { _id: v._id },
        { $set: { visitNumber: newNumber } }
      );
      totalUpdated++;
    }
    n++;
  }

  console.log(`✅ دكتور ${doctorId}: ${visits.length} كشف اترقموا من 001`);
}

console.log(`🎉 إجمالي الكشوف اللي اتعدلت: ${totalUpdated}`);

/* 🔑 إعادة إنشاء الـ compound unique index بعد الترقيم */
try {
  await mongoose.connection
    .collection("visits")
    .createIndex(
      { doctor: 1, visitNumber: 1 },
      { unique: true, name: "doctor_1_visitNumber_1" }
    );
  console.log("✅ تم إنشاء الـ compound unique index: doctor_1_visitNumber_1");
} catch (e) {
  console.error("❌ خطأ في إنشاء الـ index:", e.message);
}

await mongoose.disconnect();
console.log("✅ Done");