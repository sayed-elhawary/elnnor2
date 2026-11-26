import mongoose from "mongoose";

const donationSchema = new mongoose.Schema(
  {
    donor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Donor",
      required: true,
    },
    box: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Box",
      required: true,
    },
    amount: { type: Number, required: true, min: 1 },
    note: { type: String, trim: true, default: "" },
    date: { type: Date, default: Date.now },

    /* 👤 مين أنشأ التبرع */
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    /* ✏️ مين آخر واحد عدّل التبرع */
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

/* 📊 فهارس للتقارير والبحث */
donationSchema.index({ donor: 1, date: -1 });
donationSchema.index({ box: 1, date: -1 });

export default mongoose.model("Donation", donationSchema);