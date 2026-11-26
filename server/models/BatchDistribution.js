import mongoose from "mongoose";

const itemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    unit: { type: String, default: "قطعة" },
  },
  { _id: false }
);

/* ============================================================
   🆕 مكونات الكرتونة (Bundles)
   ============================================================ */
const bundleItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    qty: { type: Number, required: true, min: 0.001 },
    unit: { type: String, default: "" },
  },
  { _id: false }
);

const batchSchema = new mongoose.Schema(
  {
    box: { type: mongoose.Schema.Types.ObjectId, ref: "Box", required: true },

    /* نوع الإذن
       - recipients: صرف لمستفيدين (متعدد)
       - internal: صرف داخلي (للمؤسسة)
       - single: 🆕 صرف لمستفيد واحد
    */
    type: {
      type: String,
      enum: ["recipients", "internal", "single"],
      default: "recipients",
    },

    /* النشاط (لو internal) */
    activity: { type: String, default: "" },

    category: {
      type: String,
      enum: ["meals", "general"],
      default: "general",
    },

    paymentType: {
      type: String,
      enum: ["cash", "inKind"],
      default: "cash",
    },

    /* نوع الصرف العيني (منتج واحد أو كرتونة) */
    inKindMode: {
      type: String,
      enum: ["single", "bundle", null],
      default: "single",
    },

    /* منتج واحد (زي الأول) */
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    unitQuantity: { type: Number, default: 0, min: 0 },
    useRecipe: { type: Boolean, default: false },

    /* 🆕 الكرتونة (لو inKindMode = bundle) */
    bundleName: { type: String, default: "" },
    bundleItems: { type: [bundleItemSchema], default: [] },

    /* سعر الوحدة الواحدة */
    unitPrice: { type: Number, default: 0, min: 0 },

    /* عدد الوحدات الإجمالي */
    totalUnits: { type: Number, default: 0, min: 0 },

    items: { type: [itemSchema], default: [] },
    totalValue: { type: Number, default: 0, min: 0 },
    targetCount: { type: Number, default: 0, min: 0 },

    /* 🆕 مرفقات الإذن (صور / فواتير) */
    attachments: [{ type: String }],

    date: { type: Date, default: Date.now },
    notes: { type: String, default: "" },
    status: {
      type: String,
      enum: ["planned", "completed"],
      default: "planned",
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

batchSchema.index({ category: 1, date: -1 });
batchSchema.index({ paymentType: 1 });
batchSchema.index({ type: 1, date: -1 });
batchSchema.index({ box: 1, date: -1 });

export default mongoose.model("BatchDistribution", batchSchema);