import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema({
  visit: { type: mongoose.Schema.Types.ObjectId, ref: "Visit", required: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: "Case", required: true },
  type: { type: String, enum: ["treatment", "lab", "radiology", "surgery"], required: true },
  description: { type: String, default: "" },
  cost: { type: Number, required: true, min: 0 },
  box: { type: mongoose.Schema.Types.ObjectId, ref: "Box", required: true },
  date: { type: Date, default: Date.now },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

serviceSchema.index({ visit: 1, type: 1 });

export default mongoose.model("MedicalService", serviceSchema);