import mongoose from "mongoose";

const inKindDonationSchema = new mongoose.Schema(
  {
    donor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Donor",
      required: true,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    box: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      required: true,
    },
    quantity: { type: Number, required: true, min: 0.001 },
    unit: { type: String, default: "" },
    note: { type: String, trim: true, default: "" },
    date: { type: Date, default: Date.now },

    /* 👤 مين أنشأ التبرع */
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    /* ✏️ مين آخر واحد عدّل التبرع + امتى */
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

inKindDonationSchema.index({ donor: 1, date: -1 });
inKindDonationSchema.index({ product: 1, box: 1 });

export default mongoose.model("InKindDonation", inKindDonationSchema);