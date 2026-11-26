import mongoose from "mongoose";

const auditLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    username: { type: String, default: "نظام تلقائي" },
    userRole: { type: String, default: "" },

    action: {
      type: String,
      enum: ["create", "update", "delete", "login", "logout"],
      required: true,
    },

    entity: {
      type: String,
      enum: [
        "Case",
        "Donation",
        "Donor",
        "Box",
        "Transfer",
        "Batch",
        "Visit",
        "Doctor",
        "Pharmacy",
        "User",
        "Appointment",
        "MedicalService",
        "Prescription",
        "Expense",
        /* ✅ جديد */
        "Area",
        "Product",
        "InKindDonation",
        "Conversion",
        "BoxStock",
        "Distribution",
      ],
      required: true,
    },

    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    entityName: { type: String, default: "" },

    /* تفاصيل التغيير */
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },

    /* مصدر الحركة */
    source: {
      type: String,
      enum: ["employee", "external", "system"],
      default: "employee",
    },

    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },

    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ entity: 1, timestamp: -1 });
auditLogSchema.index({ user: 1, timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });

export default mongoose.model("AuditLog", auditLogSchema);