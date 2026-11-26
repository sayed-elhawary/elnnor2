import mongoose from "mongoose";

const boxStockSchema = new mongoose.Schema(
  {
    box: { type: mongoose.Schema.Types.ObjectId, ref: "Box", required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

boxStockSchema.index({ box: 1, product: 1 }, { unique: true });

export default mongoose.model("BoxStock", boxStockSchema);