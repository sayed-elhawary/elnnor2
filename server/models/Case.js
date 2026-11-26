import mongoose from "mongoose";

/* ============================================================
   مخطط الابن/الابنة
   ============================================================ */
const childSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nationalId: { type: String, required: true, trim: true },
    birthDate: { type: Date, required: true },
    gender: {
      type: String,
      enum: ["male", "female"],
      default: "male",
    },
  },
  { _id: true }
);

const caseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    nationalId: { type: String, required: true, unique: true },

    /* الجنس */
    gender: {
      type: String,
      enum: ["male", "female"],
      required: true,
    },

    /* الحالة الاجتماعية */
    maritalStatus: {
      type: String,
      enum: ["single", "married", "divorced", "widowed"],
      required: true,
    },

    /* اسم الزوج/الزوجة (لو متزوج) */
    spouseName: { type: String, default: "" },

    /* 🆕 الرقم القومي للزوج/الزوجة (لو متزوج) */
    spouseNationalId: { type: String, default: "", trim: true },

    /* عدد الأولاد */
    childrenCount: { type: Number, default: 0, min: 0 },

    /* 🆕 بيانات الأولاد — إجباري لو childrenCount > 0 */
    children: { type: [childSchema], default: [] },

    /* درجة الاحتياج */
    needLevel: {
      type: String,
      enum: ["high", "medium", "low"],
      default: "medium",
    },

    /* 🆕 هل الحالة مسجلة في العيادة؟ */
    inClinic: { type: Boolean, default: false },

    /* 🆕 تاريخ أول تسجيل في العيادة */
    clinicRegisteredAt: { type: Date, default: null },

    /* المنطقة (من المناطق المسجلة) */
    area: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Area",
      default: null,
    },

    /* العنوان الثابت — جصفا أو ميت أبو خالد */
    village: {
      type: String,
      enum: ["جصفا", "ميت أبو خالد"],
      required: true,
    },

    idCardImage: { type: String, default: "" },
    otherFiles: [{ type: String }],
    folderPath: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

/* Indexes للفلترة السريعة */
caseSchema.index({ area: 1 });
caseSchema.index({ village: 1 });
caseSchema.index({ needLevel: 1 });
caseSchema.index({ inClinic: 1 });
caseSchema.index({ inClinic: 1, name: 1 });
caseSchema.index({ "children.nationalId": 1 });
caseSchema.index({ spouseNationalId: 1 });

export default mongoose.model("Case", caseSchema);