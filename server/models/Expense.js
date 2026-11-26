import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    box: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      required: true,
    },

    amount: { type: Number, required: true, min: 1 },
    description: { type: String, required: true, trim: true },

    category: {
      type: String,
      enum: [
        "general",
        "food",
        "medicine",
        "clothes",
        "rent",
        "utilities",
        "education",
        "medical",
        "other",
      ],
      default: "general",
    },

    /* لو المصروف على حالة معينة */
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Case",
      default: null,
      index: true,
    },

    /* 🆕 لو المصروف ناتج عن إذن صرف (مستفيد واحد) */
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BatchDistribution",
      default: null,
      index: true,
    },

    /* مرفقات (صور / فواتير / ملفات) */
    attachments: [{ type: String }],

    /* ملاحظات */
    notes: { type: String, default: "" },

    date: { type: Date, default: Date.now, index: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

/* Indexes */
expenseSchema.index({ box: 1, date: -1 });
expenseSchema.index({ case: 1, date: -1 });
expenseSchema.index({ batch: 1, date: -1 });
expenseSchema.index({ category: 1 });

export default mongoose.model("Expense", expenseSchema);