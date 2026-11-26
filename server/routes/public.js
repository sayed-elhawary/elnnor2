import express from "express";
import Case from "../models/Case.js";
import Doctor from "../models/Doctor.js";
import Visit from "../models/Visit.js";
import { logExternal } from "../helpers/audit.js";

const router = express.Router();

/* توليد رقم كشف تسلسلي */
async function nextVisitNumber() {
  const last = await Visit.findOne().sort({ createdAt: -1 });
  let n = 1;
  if (last?.visitNumber) n = parseInt(last.visitNumber, 10) + 1;
  return String(n).padStart(3, "0");
}

/* جلب قائمة الدكاترة للحجز */
router.get("/doctors", async (req, res) => {
  try {
    const doctors = await Doctor.find().select("name specialty").sort({ name: 1 });
    res.json(doctors);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* التحقق من الرقم القومي */
router.get("/check-national-id/:id", async (req, res) => {
  try {
    const c = await Case.findOne({ nationalId: req.params.id }).select("name phone nationalId");
    if (c) return res.json({ exists: true, case: c });
    res.json({ exists: false });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* حجز كشف أو إعادة — ينشئ Visit مباشرة (بدون بوكينج) */
router.post("/appointments", async (req, res) => {
  try {
    const { nationalId, type, notes, doctor } = req.body;

    if (!nationalId) return res.status(400).json({ message: "أدخل الرقم القومي" });
    if (!doctor) return res.status(400).json({ message: "اختر الدكتور" });

    const c = await Case.findOne({ nationalId });
    if (!c) return res.status(404).json({ message: "الرقم القومي غير مسجل في النظام" });

    /* تاريخ اليوم */
    const todayStr = new Date().toISOString().split("T")[0];

    /* التحقق: كشف واحد في اليوم */
    const existingToday = await Visit.findOne({
      patient: c._id,
      date: {
        $gte: new Date(todayStr + "T00:00:00"),
        $lte: new Date(todayStr + "T23:59:59"),
      },
      visitStatus: { $ne: "completed" },
    });
    if (existingToday) {
      return res.status(400).json({
        message: `لقد حجزت بالفعل اليوم (كشف #${existingToday.visitNumber}). لا يمكن حجز أكثر من كشف في نفس اليوم.`,
      });
    }

    /* إنشاء Visit مباشرة */
    const visitNumber = await nextVisitNumber();
    const visit = await Visit.create({
      visitNumber,
      patient: c._id,
      doctor,
      type: type === "followup" ? "followup" : "new",
      visitFee: 0,
      complaint: notes || "",
      visitStatus: "scheduled",
      isBooking: true,
    });

    /* جلب اسم الدكتور للـ log */
    const doctorInfo = await Doctor.findById(doctor).select("name");

    /* تسجيل في سجل المراقبة (حركة خارجية — بدون تسجيل دخول) */
    await logExternal({
      username: `زائر (${c.name})`,
      action: "create",
      entity: "Visit",
      entityId: visit._id,
      entityName: `حجز كشف #${visit.visitNumber}`,
      after: {
        visitNumber: visit.visitNumber,
        patientName: c.name,
        patientNationalId: c.nationalId,
        doctor: doctorInfo?.name || "—",
        type: visit.type,
        source: "booking",
      },
    });

    /* الرد بدون رقم بوكينج — بس رقم الكشف */
    res.json({
      visitId: visit._id,
      visitNumber: visit.visitNumber,
      patientName: c.name,
      phone: c.phone,
      type: visit.type,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;