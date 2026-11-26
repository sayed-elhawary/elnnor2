import mongoose from "mongoose";

const prescriptionSchema = new mongoose.Schema(
  {
    drugName: { type: String, required: true },
    dose: { type: String, default: "" },
    duration: { type: String, default: "" },
    notes: { type: String, default: "" },
  },
  { _id: false }
);

const visitSchema = new mongoose.Schema(
  {
    /* 🔑 رقم الكشف فريد لكل دكتور على حدة (مش على مستوى النظام) */
    visitNumber: { type: String, required: true },

    /* ✅ بقى بيشاور على ClinicPatient مش Case */
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClinicPatient",
      required: true,
    },

    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
    },

    type: { type: String, enum: ["new", "followup"], default: "new" },
    visitFee: { type: Number, default: 0 },
    complaint: { type: String, default: "" },
    diagnosis: { type: String, default: "" },
    prescription: { type: [prescriptionSchema], default: [] },

    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      default: null,
    },

    visitStatus: {
      type: String,
      enum: ["scheduled", "in_progress", "completed"],
      default: "scheduled",
    },

    isBooking: { type: Boolean, default: false },

    /* 🆕 حضور المريض (Checkbox "تم الكشف") */
    attended: { type: Boolean, default: false },
    attendedAt: { type: Date, default: null },
    attendedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    /* 🆕 المريض "مش موجود" (تأجيل للدور اللي بعده) */
    absent: { type: Boolean, default: false },
    absentAt: { type: Date, default: null },
    absentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    prescriptionStatus: {
      type: String,
      enum: ["pending", "dispensed"],
      default: "pending",
    },
    prescriptionCost: { type: Number, default: 0 },
    prescriptionBox: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      default: null,
    },
    prescriptionPharmacy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Pharmacy",
      default: null,
    },
    prescriptionNote: { type: String, default: "" },

    /* 🆕 صور الروشتة (متعدد) — مسارات الصور أو URLs */
    prescriptionImages: { type: [String], default: [] },

    /* ⚠️ حقل قديم للتوافق مع الكشوف اللي فيها صورة واحدة
       (بيتم دمجها تلقائيًا مع prescriptionImages في الـ API) */
    prescriptionImage: { type: String, default: "" },

    prescriptionDispensedAt: { type: Date, default: null },
    prescriptionDispensedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    date: { type: Date, default: Date.now },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

visitSchema.index({ patient: 1, date: -1 });
visitSchema.index({ prescriptionBox: 1, prescriptionStatus: 1 });
visitSchema.index({ appointment: 1 });
visitSchema.index({ visitStatus: 1, date: -1 });

/* 🔑 ترقيم الكشف فريد لكل دكتور على حدة */
visitSchema.index({ doctor: 1, visitNumber: 1 }, { unique: true });

/* 🆕 فهارس مفيدة للدور */
visitSchema.index({ doctor: 1, visitStatus: 1, attended: 1, absent: 1, date: 1 });

export default mongoose.model("Visit", visitSchema);