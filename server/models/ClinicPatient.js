import mongoose from "mongoose";

const clinicPatientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },

    /* ⚠️ شيلنا unique عشان تقدر تسجّل نفس المريض
       أكتر من مرة (حالات مختلفة) — التحقق يتم في الـ route */
    nationalId: {
      type: String,
      required: true,
      trim: true,
    },

    /* ✅ التليفون مسموح يتكرر على أكتر من حالة (أب/ابن، الخ) */
    phone: { type: String, required: true, trim: true },

    address: { type: String, trim: true, default: "" },

    /* 🆕 صورة البطاقة (اختياري) */
    idCardImage: { type: String, default: "" },

    /* فولدر التخزين (uploads/clinic/{nationalId}) */
    folderPath: { type: String, default: "" },

    /* 🆕 نشط / معطل — الـ AddVisit بيستخدم isActive
       فخلّيناها بنفس الاسم عشان الفرونت يشتغل */
    isActive: { type: Boolean, default: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

/* 🔍 فهارس البحث النصي — مش unique فمش بتمنع التكرار */
clinicPatientSchema.index({ name: "text", phone: "text", nationalId: "text" });

/* 📇 فهارس عادية لتسريع البحث بالهاتف/الرقم القومي */
clinicPatientSchema.index({ phone: 1 });
clinicPatientSchema.index({ nationalId: 1 });

export default mongoose.model("ClinicPatient", clinicPatientSchema);