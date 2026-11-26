import mongoose from "mongoose";

const consumedItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    qty: { type: Number, required: true },
    unit: { type: String, default: "" },
  },
  { _id: false }
);

const recipientSchema = new mongoose.Schema(
  {
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BatchDistribution",
      required: true,
    },
    beneficiary: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Case",
      required: true,
    },

    unitsCount: { type: Number, default: 1, min: 0 },
    shareAmount: { type: Number, default: 0 },

    /* منتج واحد (زي الأول) */
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    productQty: { type: Number, default: 0, min: 0 },
    productUnit: { type: String, default: "" },

    /* 🆕 لو كرتونة: المكونات اللي أخدها المستفيد */
    bundleProducts: { type: [consumedItemSchema], default: [] },

    /* مكونات مستهلكة (recipe) */
    consumedItems: { type: [consumedItemSchema], default: [] },

    received: { type: Boolean, default: false },
    receivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

recipientSchema.index({ batch: 1, beneficiary: 1 }, { unique: true });

export default mongoose.model("DistributionRecipient", recipientSchema);