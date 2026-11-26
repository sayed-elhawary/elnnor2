import mongoose from "mongoose";

const UNIT_OPTIONS = ["kg", "g", "liter", "ml", "piece", "box", "bag", "other"];

/* مكوّن الوصفة */
const recipeItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    qty: { type: Number, required: true, min: 0.0001 },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    code: { type: String, trim: true, default: "" },
    unit: { type: String, enum: UNIT_OPTIONS, required: true, default: "piece" },
    category: { type: String, trim: true, default: "general" },

    /* نوع المنتج: خام أو نهائي */
    type: {
      type: String,
      enum: ["raw", "final"],
      default: "raw",
    },

    /* وصفة (لو final) — مكونات الوحدة الواحدة */
    recipe: { type: [recipeItemSchema], default: [] },

    description: { type: String, trim: true, default: "" },
    minStock: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

productSchema.index({ name: "text", code: "text" });
productSchema.index({ type: 1 });

export const PRODUCT_UNITS = UNIT_OPTIONS;
export default mongoose.model("Product", productSchema);