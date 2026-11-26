import mongoose from "mongoose";

const transferSchema = new mongoose.Schema(
  {
    /* نوع التحويل: نقدي→نقدي أو نقدي→منتج عيني */
    type: {
      type: String,
      enum: ["cashToCash", "cashToProduct"],
      default: "cashToCash",
      required: true,
    },

    /* الخزنة المصدر (في الحالتين) */
    fromBox: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      required: true,
    },

    /* الخزنة الهدف (نقدي→نقدي فقط) */
    toBox: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      default: null,
    },

    /* المبلغ النقدي (في الحالتين) */
    amount: {
      type: Number,
      required: true,
      min: 1,
    },

    /* المنتج (نقدي→منتج فقط) */
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },

    /* كمية المنتج (نقدي→منتج فقط) */
    productQty: {
      type: Number,
      default: 0,
      min: 0,
    },

    /* وحدة المنتج (نقدي→منتج فقط) */
    productUnit: {
      type: String,
      default: "",
    },

    /* سبب التحويل / ملاحظات الشراء */
    reason: {
      type: String,
      default: "",
    },

    /* تاريخ العملية (بيتبعت من الفرونت بتوقيت القاهرة، أو ساعة السيرفر كـ fallback) */
    date: {
      type: Date,
      default: Date.now,
    },

    /* المستخدم اللي عمل العملية */
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

/* ============================================================
   Indexes لتحسين الأداء
   ============================================================ */

/* فلترة سريعة بحسب الخزنة المصدر */
transferSchema.index({ fromBox: 1, date: -1 });

/* فلترة سريعة بحسب الخزنة الهدف */
transferSchema.index({ toBox: 1, date: -1 });

/* فلترة سريعة بحسب النوع */
transferSchema.index({ type: 1, date: -1 });

export default mongoose.model("Transfer", transferSchema);