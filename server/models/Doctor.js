import mongoose from "mongoose";

const doctorSchema = new mongoose.Schema({
  name:    { type: String, required: true },
  phone:   { type: String, required: true },
  address: { type: String, default: "" },
  specialty: { type: String, default: "" },
}, { timestamps: true });

export default mongoose.model("Doctor", doctorSchema);