/* ================== ضبط توقيت مصر قبل أي استيراد ================== */
process.env.TZ = "Africa/Cairo";

import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
dotenv.config();

import authRoutes from "./routes/auth.js";
import boxRoutes from "./routes/boxes.js";
import donorRoutes from "./routes/donors.js";
import donationRoutes from "./routes/donations.js";
import transferRoutes from "./routes/transfers.js";
import caseRoutes from "./routes/cases.js";
import batchRoutes from "./routes/batches.js";
import doctorRoutes from "./routes/doctors.js";
import visitRoutes from "./routes/visits.js";
import pharmacyRoutes from "./routes/pharmacies.js";
import userRoutes from "./routes/users.js";
import publicRoutes from "./routes/public.js";
import auditRoutes from "./routes/audit.js";
import backupRoutes from "./routes/backup.js";
import areaRoutes from "./routes/areas.js";
import { startBackupCron } from "./cron/backupJob.js";
import expenseRoutes from "./routes/expenses.js";
import productRoutes from "./routes/products.js";
import movementsRoutes from "./routes/movements.js";
import clinicPatientsRoutes from "./routes/clinicPatients.js";

const app = express();

/* ============================================================
   CORS
   - تم تعديل هذا الجزء للسماح بالاتصال من تطبيق الموبايل (APK)
   - والويب معاً لتجنب مشاكل الاتصال
   ============================================================ */
app.use(cors()); 
// ملاحظة: إذا كنت تريد تخصيص المصادر لاحقاً، يمكنك استبدال السطر أعلاه بهذا:
// app.use(cors({ origin: "*" }));

/* ============================================================
   Body parsers
   - لاحظ: الـ 50MB هنا لـ JSON العادي (مش لرفع الملفات)
   - رفع الملفات بيمشي على multer في route /backup/restore-upload
   ============================================================ */
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

/* ============================================================
   ملفات الرفع
   ============================================================ */
app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

/* ============================================================
   Routes
   ============================================================ */
app.use("/api/auth", authRoutes);
app.use("/api/boxes", boxRoutes);
app.use("/api/donors", donorRoutes);
app.use("/api/donations", donationRoutes);
app.use("/api/transfers", transferRoutes);
app.use("/api/cases", caseRoutes);
app.use("/api/areas", areaRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/visits", visitRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/pharmacies", pharmacyRoutes);
app.use("/api/users", userRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/backup", backupRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/products", productRoutes);
app.use("/api/movements", movementsRoutes);
app.use("/api/clinic-patients", clinicPatientsRoutes);

/* 404 handler */
app.use((req, res) => {
  res.status(404).json({ message: "المسار غير موجود" });
});

/* Error handler عام */
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: err.message || "خطأ في السيرفر" });
});

/* ============================================================
   الاتصال بقاعدة البيانات وتشغيل السيرفر
   ============================================================ */
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    const server = app.listen(process.env.PORT, () => {
      console.log("✅ Server on", process.env.PORT);
      console.log("🕒 Timezone:", process.env.TZ);
      console.log(
        "📍 Current time:",
        new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })
      );
    });

    /* ============================================================
       🆕 إعدادات timeout للسيرفر
       ============================================================ */
    server.timeout = 12 * 60 * 60 * 1000; // 12 ساعة
    server.requestTimeout = 12 * 60 * 60 * 1000; // 12 ساعة
    server.headersTimeout = 13 * 60 * 60 * 1000; // 13 ساعة (أكبر من requestTimeout)
    server.keepAliveTimeout = 5 * 1000; // 5 ثواني
    server.maxHeadersCount = 2000; // حد أعلى للـ headers

    /* بدء النسخ الاحتياطي التلقائي */
    startBackupCron();
  })
  .catch((err) => console.error("❌ MongoDB error:", err));