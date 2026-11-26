/* ============================================================
   إنشاء حساب أدمن مباشرة في الداتابيز
   الاستخدام:
     node scripts/createAdmin.js hamada 123456
   أو:
     node scripts/createAdmin.js
   (هيستخدم admin / 123456 افتراضي)
   ============================================================ */
process.env.TZ = "Africa/Cairo";

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import User from "../models/User.js";

dotenv.config();

const username = process.argv[2] || "hamada";
const password = process.argv[3] || "123456";

async function main() {
  if (!process.env.MONGO_URI) {
    console.error("❌ MONGO_URI غير موجود في .env");
    process.exit(1);
  }

  if (!username || !username.trim()) {
    console.error("❌ اسم المستخدم مطلوب");
    process.exit(1);
  }

  if (!password || password.length < 6) {
    console.error("❌ كلمة المرور لازم 6 أحرف على الأقل");
    process.exit(1);
  }

  try {
    console.log(`🔌 الاتصال بقاعدة البيانات...`);
    await mongoose.connect(process.env.MONGO_URI);
    console.log(`✅ متصل: ${mongoose.connection.name}`);

    /* 1) شوف لو الاسم مستخدم */
    const exists = await User.findOne({ username: username.trim() });
    if (exists) {
      console.log(
        `⚠️ المستخدم "${username}" موجود بالفعل (role: ${exists.role})`
      );

      /* لو مش أدمن، رقّيه لأدمن + غيّر الباسورد */
      if (exists.role !== "admin") {
        exists.role = "admin";
        exists.isActive = true;
        exists.permissions = [];
        exists.password = await bcrypt.hash(password, 10);
        await exists.save();
        console.log(`✅ تمت ترقية "${username}" لأدمن وتحديث كلمة المرور`);
      } else {
        /* أدمن بالفعل — نحدّث الباسورد عشان تتأكد */
        exists.password = await bcrypt.hash(password, 10);
        exists.isActive = true;
        await exists.save();
        console.log(`✅ تم تحديث كلمة مرور الأدمن "${username}"`);
      }

      printResult(exists);
      await mongoose.disconnect();
      process.exit(0);
    }

    /* 2) إنشاء أدمن جديد */
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      username: username.trim(),
      password: hash,
      role: "admin",
      permissions: [],
      isActive: true,
    });

    console.log(`✅ تم إنشاء حساب أدمن جديد`);
    printResult(user);

    await mongoose.disconnect();
    process.exit(0);
  } catch (e) {
    console.error("❌ خطأ:", e.message);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  }
}

function printResult(user) {
  console.log("\n════════════════════════════════════════");
  console.log("  ✅ بيانات الدخول");
  console.log("════════════════════════════════════════");
  console.log(`  👤 اسم المستخدم : ${user.username}`);
  console.log(`  🔑 كلمة المرور  : (اللي حددتها)`);
  console.log(`  👑 الصلاحية    : ${user.role}`);
  console.log(`  🟢 الحالة      : ${user.isActive ? "نشط" : "موقوف"}`);
  console.log(`  📅 تاريخ الإنشاء: ${user.createdAt}`);
  console.log("════════════════════════════════════════\n");
}

main();