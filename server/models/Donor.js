import mongoose from "mongoose";

const donorSchema = new mongoose.Schema({
  name:    { type: String, required: true },
  phone:   { type: String, required: true },
  address: { type: String },
}, { timestamps: true });

donorSchema.index({ name: "text", phone: "text" });

export default mongoose.model("Donor", donorSchema);