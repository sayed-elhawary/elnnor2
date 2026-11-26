import mongoose from "mongoose";

/* ============================================================
   كل الصلاحيات المتاحة في النظام
   ============================================================ */
export const ALL_PERMISSIONS = [
  /* الحالات */
  "cases.view",
  "cases.edit",
  "cases.delete",

  /* المناطق */
  "areas.view",
  "areas.edit",

  /* التبرعات والمتبرعين */
  "donations.create",
  "donations.edit",      // 🆕 تعديل تبرع
  "donations.delete",    // 🆕 حذف تبرع
  "donations.inKind",
  "donors.view",

  /* المنتجات والمخزون */
  "products.view",
  "products.edit",
  "conversions.create",

  /* الخزائن */
  "boxes.view",
  "boxes.edit",
  "boxes.statement",
  "boxes.transfer",

  /* الحركات العامة */
  "movements.view",
  "movements.delete",    // 🆕 حذف حركة

  /* إذون الصرف */
  "batches.view",
  "batches.create",
  "batches.delete",

  /* المصروفات */
  "expenses.view",
  "expenses.create",
  "expenses.edit",
  "expenses.delete",

  /* العيادات */
  "visits.view",
  "visits.create",
  "visits.dispense",
  "visits.delete",
  "visits.reports",
  "visits.attendance",
  "visits.queue",
  "clinicPatients.view",
  "clinicPatients.edit",
  "doctors.edit",
  "pharmacies.edit",

  /* الخدمات الطبية */
  "services.treatment",
  "services.lab",
  "services.radiology",
  "services.surgery",

  /* الحجوزات */
  "appointments.view",
  "appointments.edit",

  /* الإدارة */
  "users.manage",
  "users.permissions",
  "audit.view",
  "backup.manage",
];

/* ============================================================
   مجموعات الصلاحيات (للعرض في الفرونت)
   ============================================================ */
export const PERMISSION_GROUPS = {
  "الحالات": ["cases.view", "cases.edit", "cases.delete"],
  "المناطق": ["areas.view", "areas.edit"],
  "التبرعات": [
    "donations.create",
    "donations.edit",
    "donations.delete",
    "donations.inKind",
    "donors.view",
  ],
  "المنتجات والمخزون": [
    "products.view",
    "products.edit",
    "conversions.create",
  ],
  "الخزائن": [
    "boxes.view",
    "boxes.edit",
    "boxes.statement",
    "boxes.transfer",
  ],
  "الحركات العامة": ["movements.view", "movements.delete"],
  "إذون الصرف": ["batches.view", "batches.create", "batches.delete"],
  "المصروفات": [
    "expenses.view",
    "expenses.create",
    "expenses.edit",
    "expenses.delete",
  ],
  "العيادات": [
    "visits.view",
    "visits.create",
    "visits.dispense",
    "visits.delete",
    "visits.reports",
    "visits.attendance",
    "visits.queue",
    "clinicPatients.view",
    "clinicPatients.edit",
    "doctors.edit",
    "pharmacies.edit",
  ],
  "الخدمات الطبية": [
    "services.treatment",
    "services.lab",
    "services.radiology",
    "services.surgery",
  ],
  "الحجوزات": ["appointments.view", "appointments.edit"],
  "الإدارة": [
    "users.manage",
    "users.permissions",
    "audit.view",
    "backup.manage",
  ],
};

/* ============================================================
   الموديل
   ============================================================ */
const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },

    role: {
      type: String,
      enum: ["admin", "staff"],
      default: "staff",
    },

    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => arr.every((p) => ALL_PERMISSIONS.includes(p)),
        message: "صلاحية غير معروفة",
      },
    },

    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.methods.hasPermission = function (perm) {
  if (this.role === "admin") return true;
  return this.permissions.includes(perm);
};

export default mongoose.model("User", userSchema);