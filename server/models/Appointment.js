import mongoose from "mongoose";

const appointmentSchema = new mongoose.Schema({
  caseId: { type: mongoose.Schema.Types.ObjectId, ref: "Case", required: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true }, // ← إجباري الآن
  bookingNumber: { type: String, required: true, unique: true },
  patientName: { type: String, required: true },
  phone: { type: String, default: "" },
  type: { type: String, enum: ["new", "followup"], default: "new" },
  status: {
    type: String,
    enum: ["scheduled", "completed", "cancelled"], // ← شلنا pending
    default: "scheduled",
  },
  notes: { type: String, default: "" },
  scheduledAt: { type: Date, default: Date.now }, // وقت الحجز
  date: { type: String, required: true }, // ← YYYY-MM-DD للتحقق من "حجز واحد في اليوم"
}, { timestamps: true });

export default mongoose.model("Appointment", appointmentSchema);