import mongoose from "mongoose";

/* ============================================================
   Schema الخزنة الأساسي (زي ما هو)
   ============================================================ */
const boxSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true }, // تجهيز عرايس / اطعام ...
    openingBalance: { type: Number, default: 0 },         // المبلغ الافتتاحي
    description: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

/* ============================================================
   🆕 Schema التسويات (داخل نفس الملف — collection منفصل)
   ============================================================ */
const boxSettlementSchema = new mongoose.Schema(
  {
    // الخزنة اللي التسوية تخصها
    box: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      required: true,
      index: true,
    },

    // تاريخ التسوية
    date: { type: Date, default: Date.now, index: true },

    // لقطة الرصيد الدفتري وقت التسوية (قبل التعديل)
    systemBalance: { type: Number, required: true },

    // الرصيد الفعلي اللي المستخدم عدّه في الخزنة
    actualBalance: { type: Number, required: true },

    // الفرق = actualBalance - systemBalance
    // موجب = زيادة / سالب = عجز
    difference: { type: Number, required: true },

    // سبب التسوية (اختياري للتوثيق)
    reason: { type: String, default: "" },

    // ملاحظات إضافية
    note: { type: String, default: "" },

    // مرفقات (مستقبلاً لو حبيت ترفع صور إيصالات)
    attachments: [{ type: String }],

    // مين عمل التسوية
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// فهرس مركّب لسرعة الاستعلام بسجل تسويات كل خزنة
boxSettlementSchema.index({ box: 1, date: -1 });

/* ============================================================
   إنشاء/إعادة استخدام الموديلات (حماية من OverwriteModelError)
   ============================================================ */
const Box =
  mongoose.models.Box || mongoose.model("Box", boxSchema);

const BoxSettlement =
  mongoose.models.BoxSettlement ||
  mongoose.model("BoxSettlement", boxSettlementSchema);

/* ============================================================
   التصدير
   - default  → Box            (زي ما كان)
   - named    → BoxSettlement  (جديد)
   ============================================================ */
export { BoxSettlement };
export default Box;