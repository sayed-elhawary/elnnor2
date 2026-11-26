import express from "express";
import Appointment from "../models/Appointment.js";
import { protect, requirePermission } from "../middleware/auth.js";

const router = express.Router();

/* كل الحجوزات (مع فلترة بالتاريخ والحالة) */
router.get("/", protect, requirePermission("visits.view"), async (req, res) => {
  const { status, from, to } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (from || to) {
    filter.requestedAt = {};
    if (from) filter.requestedAt.$gte = new Date(from);
    if (to) filter.requestedAt.$lte = new Date(new Date(to).setHours(23, 59, 59));
  }

  const appointments = await Appointment.find(filter)
    .populate("caseId", "name phone nationalId")
    .populate("doctor", "name")
    .sort({ requestedAt: -1 });

  res.json(appointments);
});

/* قبول/جدولة حجز */
router.patch("/:id/schedule", protect, requirePermission("visits.create"), async (req, res) => {
  const { doctor, scheduledAt } = req.body;
  const a = await Appointment.findById(req.params.id);
  if (!a) return res.status(404).json({ message: "الحجز غير موجود" });

  a.status = "scheduled";
  a.doctor = doctor || null;
  a.scheduledAt = scheduledAt ? new Date(scheduledAt) : new Date();
  await a.save();
  res.json(a);
});

/* إلغاء حجز */
router.patch("/:id/cancel", protect, requirePermission("visits.create"), async (req, res) => {
  const a = await Appointment.findById(req.params.id);
  if (!a) return res.status(404).json({ message: "الحجز غير موجود" });
  a.status = "cancelled";
  await a.save();
  res.json(a);
});

/* حذف حجز */
router.delete("/:id", protect, requirePermission("visits.create"), async (req, res) => {
  await Appointment.findByIdAndDelete(req.params.id);
  res.json({ message: "تم الحذف" });
});

export default router;