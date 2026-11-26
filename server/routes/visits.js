import express from "express";
import mongoose from "mongoose";
import Visit from "../models/Visit.js";
import MedicalService from "../models/MedicalService.js";
import ClinicPatient from "../models/ClinicPatient.js";
import Box from "../models/Box.js";
import Donation from "../models/Donation.js";
import Transfer from "../models/Transfer.js";
import BatchDistribution from "../models/BatchDistribution.js";
import User from "../models/User.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";
import { uploadPrescriptionImages } from "../middleware/upload.js";

const router = express.Router();

/* ============================================================
   🆕 helpers
   ============================================================ */

/* تنظيف أي id عشان يبقى آمن في اسم الفولدر */
function cleanId(value) {
  if (!value) return "";
  return String(value)
    .trim()
    .replace(/[^\w\-]/g, "");
}

/* 🆕 بيرجع nationalId بتاع المريض من خلال كشف معين (أو fallback للـ visitId) */
async function getPatientNationalId(visitDoc) {
  try {
    if (visitDoc?.patient?.nationalId) {
      return cleanId(visitDoc.patient.nationalId);
    }
    if (visitDoc?.patient) {
      const p = await ClinicPatient.findById(visitDoc.patient)
        .select("nationalId")
        .lean();
      if (p?.nationalId) return cleanId(p.nationalId);
    }
    return cleanId(String(visitDoc?._id || ""));
  } catch (err) {
    console.error("❌ getPatientNationalId error:", err.message);
    return cleanId(String(visitDoc?._id || ""));
  }
}

/* 🆕 بيرجع كل صور الروشتة (بيدعم القديم والجديد) */
function getAllPrescriptionImages(visitDoc) {
  const v = visitDoc?.toObject ? visitDoc.toObject() : visitDoc || {};
  const arr = Array.isArray(v.prescriptionImages)
    ? [...v.prescriptionImages]
    : [];
  if (v.prescriptionImage && !arr.includes(v.prescriptionImage)) {
    arr.unshift(v.prescriptionImage);
  }
  return arr;
}

/* ============================================================
   توليد رقم كشف — لكل دكتور على حدة
   ============================================================ */
async function nextVisitNumber(doctorId) {
  if (!doctorId) throw new Error("doctorId مطلوب لتوليد رقم الكشف");

  const last = await Visit.findOne({ doctor: doctorId })
    .sort({ visitNumber: -1 })
    .select("visitNumber")
    .lean();

  let n = 1;
  if (last?.visitNumber) {
    n = parseInt(last.visitNumber, 10) + 1;
  }
  return String(n).padStart(3, "0");
}

/* حساب رصيد الخزنة */
async function getBoxBalance(boxId) {
  const box = await Box.findById(boxId);
  if (!box) return null;

  const [d, out, inn, batch, services, prescriptions] = await Promise.all([
    Donation.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, t: { $sum: "$amount" } } },
    ]),
    Transfer.aggregate([
      { $match: { fromBox: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, t: { $sum: "$amount" } } },
    ]),
    Transfer.aggregate([
      { $match: { toBox: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, t: { $sum: "$amount" } } },
    ]),
    BatchDistribution.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, t: { $sum: "$totalValue" } } },
    ]),
    MedicalService.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, t: { $sum: "$cost" } } },
    ]),
    Visit.aggregate([
      {
        $match: {
          prescriptionBox: new mongoose.Types.ObjectId(boxId),
          prescriptionStatus: "dispensed",
        },
      },
      { $group: { _id: null, t: { $sum: "$prescriptionCost" } } },
    ]),
  ]);

  const donations = d[0]?.t || 0;
  const transfersOut = out[0]?.t || 0;
  const transfersIn = inn[0]?.t || 0;
  const batchesOut = batch[0]?.t || 0;
  const servicesOut = services[0]?.t || 0;
  const prescriptionsOut = prescriptions[0]?.t || 0;

  return {
    currentBalance:
      box.openingBalance +
      donations +
      transfersIn -
      transfersOut -
      batchesOut -
      servicesOut -
      prescriptionsOut,
  };
}

/* ============ الخدمات - الصلاحيات ============ */
const SERVICE_PERMISSIONS = {
  treatment: "services.treatment",
  lab: "services.lab",
  radiology: "services.radiology",
  surgery: "services.surgery",
};

const SERVICE_LABELS = {
  treatment: "علاج",
  lab: "تحليل",
  radiology: "أشعة",
  surgery: "عملية",
};

async function checkServicePermission(req, type) {
  const requiredPermission = SERVICE_PERMISSIONS[type];
  if (!requiredPermission)
    return { allowed: false, message: "نوع الخدمة غير صحيح" };

  const user = await User.findById(req.user.id);
  if (!user) return { allowed: false, message: "المستخدم غير موجود" };

  if (!user.hasPermission(requiredPermission))
    return {
      allowed: false,
      message: `ليس لديك صلاحية لإضافة ${
        SERVICE_LABELS[type] || "هذه الخدمة"
      }`,
    };

  return { allowed: true };
}

/* ============ إنشاء كشف ============ */
router.post("/", protect, requirePermission("visits.create"), async (req, res) => {
  try {
    const { patient, doctor, type, visitFee, complaint, appointmentId } = req.body;

    if (!patient || !doctor)
      return res.status(400).json({ message: "اختر المريض والدكتور" });

    const patientDoc = await ClinicPatient.findById(patient);
    if (!patientDoc)
      return res.status(404).json({ message: "المريض غير موجود" });

    const visitNumber = await nextVisitNumber(doctor);

    const visit = await Visit.create({
      visitNumber,
      patient,
      doctor,
      type: type || "new",
      visitFee: Number(visitFee) || 0,
      complaint,
      appointment: appointmentId || null,
      isBooking: !!appointmentId,
      createdBy: req.user.id,
    });

    const populated = await visit.populate([
      { path: "patient", select: "name phone nationalId" },
      { path: "doctor", select: "name specialty" },
    ]);

    await logAction(req, {
      action: "create",
      entity: "Visit",
      entityId: visit._id,
      entityName: `كشف #${visit.visitNumber} — ${populated.patient?.name || ""}`,
      after: {
        visitNumber: visit.visitNumber,
        patient: populated.patient?.name,
        doctor: populated.doctor?.name,
        type: visit.type,
        visitFee: visit.visitFee,
      },
    });

    res.json(populated);
  } catch (e) {
    if (e.code === 11000) {
      return res.status(409).json({
        message: "تعارض في ترقيم الكشف، أعد المحاولة",
      });
    }
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   📊 تقرير تجميعي
   ============================================================ */
router.get(
  "/reports",
  protect,
  requirePermission("visits.reports"),
  async (req, res) => {
    try {
      const { from, to, doctor, q } = req.query;

      const buildDate = (str, endOfDay = false) => {
        if (!str) return null;
        const d = new Date(str);
        if (isNaN(d.getTime())) return null;
        if (endOfDay) d.setHours(23, 59, 59, 999);
        else d.setHours(0, 0, 0, 0);
        return d;
      };

      const fromDate = buildDate(from, false);
      const toDate = buildDate(to, true);

      const match = {};
      if (fromDate || toDate) {
        match.date = {};
        if (fromDate) match.date.$gte = fromDate;
        if (toDate) match.date.$lte = toDate;
      }

      if (doctor && mongoose.Types.ObjectId.isValid(doctor)) {
        match.doctor = new mongoose.Types.ObjectId(doctor);
      }

      if (q && q.trim()) {
        const search = q.trim();
        const matched = await ClinicPatient.find({
          $or: [
            { name: { $regex: search, $options: "i" } },
            { phone: { $regex: search, $options: "i" } },
            { nationalId: { $regex: search, $options: "i" } },
          ],
        }).select("_id");

        if (matched.length === 0) {
          return res.json({
            rows: [],
            totals: {
              patientsCount: 0,
              visitsCount: 0,
              newCount: 0,
              followupCount: 0,
              totalFees: 0,
              dispensedCount: 0,
              pendingCount: 0,
            },
          });
        }
        match.patient = { $in: matched.map((p) => p._id) };
      }

      const agg = await Visit.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$patient",
            visitsCount: { $sum: 1 },
            newCount: {
              $sum: { $cond: [{ $eq: ["$type", "new"] }, 1, 0] },
            },
            followupCount: {
              $sum: { $cond: [{ $eq: ["$type", "followup"] }, 1, 0] },
            },
            totalFees: { $sum: "$visitFee" },
            dispensedCount: {
              $sum: {
                $cond: [{ $eq: ["$prescriptionStatus", "dispensed"] }, 1, 0],
              },
            },
            pendingCount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      {
                        $gt: [
                          { $size: { $ifNull: ["$prescription", []] } },
                          0,
                        ],
                      },
                      { $eq: ["$prescriptionStatus", "pending"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            lastVisit: { $max: "$date" },
            firstVisit: { $min: "$date" },
          },
        },
        { $sort: { visitsCount: -1 } },
      ]);

      const patientIds = agg.map((r) => r._id).filter(Boolean);
      const patients = await ClinicPatient.find({
        _id: { $in: patientIds },
      }).select("name phone nationalId");

      const patientMap = new Map(
        patients.map((p) => [p._id.toString(), p])
      );

      const rows = agg
        .map((r) => {
          const p = patientMap.get(r._id?.toString());
          if (!p) return null;
          return {
            patient: {
              _id: p._id,
              name: p.name,
              phone: p.phone,
              nationalId: p.nationalId,
            },
            visitsCount: r.visitsCount,
            newCount: r.newCount,
            followupCount: r.followupCount,
            totalFees: r.totalFees,
            dispensedCount: r.dispensedCount,
            pendingCount: r.pendingCount,
            firstVisit: r.firstVisit,
            lastVisit: r.lastVisit,
          };
        })
        .filter(Boolean);

      const totals = rows.reduce(
        (acc, r) => {
          acc.patientsCount += 1;
          acc.visitsCount += r.visitsCount;
          acc.newCount += r.newCount;
          acc.followupCount += r.followupCount;
          acc.totalFees += r.totalFees;
          acc.dispensedCount += r.dispensedCount;
          acc.pendingCount += r.pendingCount;
          return acc;
        },
        {
          patientsCount: 0,
          visitsCount: 0,
          newCount: 0,
          followupCount: 0,
          totalFees: 0,
          dispensedCount: 0,
          pendingCount: 0,
        }
      );

      res.json({ rows, totals });
    } catch (e) {
      console.error("❌ [visits/reports] error:", e);
      res.status(400).json({ message: e.message || "خطأ في إنشاء التقرير" });
    }
  }
);

/* ============================================================
   كل الكشوف + بحث بالمريض + patientSummary
   ============================================================ */
router.get("/", protect, requirePermission("visits.view"), async (req, res) => {
  try {
    const { from, to, doctor, pharmacy, status, patient, q } = req.query;

    let matchedPatientIds = null;
    if (q && q.trim()) {
      const search = q.trim();
      const matched = await ClinicPatient.find({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { nationalId: { $regex: search, $options: "i" } },
        ],
      }).select("_id");

      matchedPatientIds = matched.map((p) => p._id);

      if (matchedPatientIds.length === 0) {
        return res.json({
          visits: [],
          totals: {
            count: 0,
            dispensedCount: 0,
            pendingCount: 0,
            scheduledCount: 0,
            totalCost: 0,
            totalFees: 0,
          },
          patientSummary: [],
        });
      }
    }

    const visitFilter = {};
    if (from || to) {
      visitFilter.date = {};
      if (from) visitFilter.date.$gte = new Date(from);
      if (to) visitFilter.date.$lte = new Date(new Date(to).setHours(23, 59, 59));
    }
    if (doctor) visitFilter.doctor = doctor;
    if (patient) visitFilter.patient = patient;
    if (matchedPatientIds) visitFilter.patient = { $in: matchedPatientIds };
    if (status === "pending" || status === "dispensed") {
      visitFilter.prescriptionStatus = status;
      visitFilter["prescription.0"] = { $exists: true };
    }
    if (pharmacy) {
      visitFilter.prescriptionPharmacy = pharmacy;
      visitFilter.prescriptionStatus = "dispensed";
    }

    const visits = await Visit.find(visitFilter)
      .populate("patient", "name phone nationalId")
      .populate("doctor", "name specialty")
      .populate("prescriptionBox", "name")
      .populate("prescriptionPharmacy", "name phone")
      .sort({ date: -1 })
      .limit(500);

    const totalCost = visits.reduce((s, v) => s + (v.prescriptionCost || 0), 0);
    const totalFees = visits.reduce((s, v) => s + (v.visitFee || 0), 0);
    const dispensedCount = visits.filter(
      (v) => v.prescriptionStatus === "dispensed"
    ).length;
    const pendingCount = visits.filter(
      (v) => v.prescription?.length > 0 && v.prescriptionStatus === "pending"
    ).length;
    const scheduledCount = visits.filter(
      (v) => v.visitStatus === "scheduled"
    ).length;

    let patientSummary = null;
    if (q && q.trim() && matchedPatientIds) {
      const agg = await Visit.aggregate([
        { $match: { patient: { $in: matchedPatientIds } } },
        { $group: { _id: "$patient", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]);

      const patients = await ClinicPatient.find({
        _id: { $in: agg.map((p) => p._id) },
      }).select("name phone nationalId");

      const patientMap = new Map(
        patients.map((p) => [p._id.toString(), p])
      );

      patientSummary = agg
        .map((p) => {
          const pat = patientMap.get(p._id.toString());
          if (!pat) return null;
          return {
            patient: {
              _id: pat._id,
              name: pat.name,
              phone: pat.phone,
              nationalId: pat.nationalId,
            },
            visitsCount: p.count,
          };
        })
        .filter(Boolean);
    }

    res.json({
      visits,
      totals: {
        count: visits.length,
        dispensedCount,
        pendingCount,
        scheduledCount,
        totalCost,
        totalFees,
      },
      patientSummary,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ كشوف حالة معينة ============ */
router.get("/by-patient/:caseId", protect, requirePermission("visits.view"), async (req, res) => {
  try {
    const visits = await Visit.find({ patient: req.params.caseId })
      .populate("doctor", "name specialty")
      .populate("prescriptionBox", "name")
      .populate("prescriptionPharmacy", "name phone")
      .sort({ date: -1 });

    const ids = visits.map((v) => v._id);
    const services = await MedicalService.find({ visit: { $in: ids } })
      .populate("box", "name")
      .sort({ date: 1 });

    res.json({ visits, services });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ كشف واحد ============ */
router.get("/:id", protect, requirePermission("visits.view"), async (req, res) => {
  try {
    const visit = await Visit.findById(req.params.id)
      .populate("patient", "name phone nationalId address idCardImage")
      .populate("doctor", "name specialty phone")
      .populate("prescriptionBox", "name")
      .populate("prescriptionPharmacy", "name phone");
    if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

    const services = await MedicalService.find({ visit: visit._id })
      .populate("box", "name")
      .sort({ date: 1 });

    const visitObj = visit.toObject();
    visitObj.prescriptionImages = getAllPrescriptionImages(visitObj);

    res.json({ visit: visitObj, services });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعديل التشخيص والروشتة ============ */
router.put("/:id", protect, requirePermission("visits.create"), async (req, res) => {
  try {
    const { diagnosis, prescription, complaint } = req.body;
    const v = await Visit.findById(req.params.id);
    if (!v) return res.status(404).json({ message: "الكشف غير موجود" });

    const before = {
      diagnosis: v.diagnosis,
      complaint: v.complaint,
      prescription: v.prescription,
    };

    if (diagnosis !== undefined) v.diagnosis = diagnosis;
    if (complaint !== undefined) v.complaint = complaint;
    if (Array.isArray(prescription)) v.prescription = prescription;

    await v.save();

    await logAction(req, {
      action: "update",
      entity: "Visit",
      entityId: v._id,
      entityName: `كشف #${v.visitNumber} — تعديل روشتة/تشخيص`,
      before,
      after: {
        diagnosis: v.diagnosis,
        complaint: v.complaint,
        prescriptionCount: v.prescription?.length || 0,
      },
    });

    res.json(v);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعديل بيانات الكشف ============ */
router.put(
  "/:id/info",
  protect,
  requirePermission("visits.create"),
  async (req, res) => {
    try {
      const { doctor, complaint, visitFee, type } = req.body;
      const v = await Visit.findById(req.params.id);
      if (!v) return res.status(404).json({ message: "الكشف غير موجود" });

      const before = {
        doctor: v.doctor,
        complaint: v.complaint,
        visitFee: v.visitFee,
        type: v.type,
        visitNumber: v.visitNumber,
      };

      if (doctor !== undefined) {
        const newDoctorId = doctor || null;
        const oldDoctorId = v.doctor ? String(v.doctor) : null;

        if (String(newDoctorId) !== String(oldDoctorId)) {
          v.doctor = newDoctorId;
          if (v.doctor) {
            v.visitNumber = await nextVisitNumber(v.doctor);
          }
        }
      }

      if (complaint !== undefined) v.complaint = complaint;
      if (visitFee !== undefined) v.visitFee = Number(visitFee) || 0;
      if (type === "new" || type === "followup") v.type = type;

      await v.save();

      const populated = await v.populate([
        { path: "patient", select: "name phone nationalId" },
        { path: "doctor", select: "name specialty" },
        { path: "prescriptionBox", select: "name" },
        { path: "prescriptionPharmacy", select: "name phone" },
      ]);

      await logAction(req, {
        action: "update",
        entity: "Visit",
        entityId: v._id,
        entityName: `كشف #${v.visitNumber} — تعديل بيانات الكشف`,
        before,
        after: {
          doctor: populated.doctor?.name || null,
          complaint: v.complaint,
          visitFee: v.visitFee,
          type: v.type,
          visitNumber: v.visitNumber,
        },
      });

      res.json(populated);
    } catch (e) {
      if (e.code === 11000) {
        return res.status(409).json({
          message: "تعارض في ترقيم الكشف، أعد المحاولة",
        });
      }
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   حذف كشف — visits.delete
   ============================================================ */
router.delete("/:id", protect, requirePermission("visits.delete"), async (req, res) => {
  try {
    const visit = await Visit.findById(req.params.id).populate(
      "patient",
      "name phone"
    );
    if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

    if (visit.prescriptionStatus === "dispensed") {
      visit.prescriptionStatus = "pending";
      visit.prescriptionCost = 0;
      visit.prescriptionBox = null;
      visit.prescriptionPharmacy = null;
      visit.prescriptionNote = "";
      visit.prescriptionImage = "";
      visit.prescriptionImages = [];
      visit.prescriptionDispensedAt = null;
      visit.prescriptionDispensedBy = null;
      await visit.save();
    }

    const before = {
      visitNumber: visit.visitNumber,
      patient: visit.patient?.name,
      patientPhone: visit.patient?.phone,
      date: visit.date,
      visitFee: visit.visitFee,
      prescriptionCount: visit.prescription?.length || 0,
      servicesCount: await MedicalService.countDocuments({ visit: visit._id }),
    };

    await MedicalService.deleteMany({ visit: visit._id });
    await Visit.findByIdAndDelete(req.params.id);

    await logAction(req, {
      action: "delete",
      entity: "Visit",
      entityId: req.params.id,
      entityName: `حذف كشف #${before.visitNumber} — ${before.patient || ""}`,
      before,
    });

    res.json({ message: "تم حذف الكشف" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ خدمات — إضافة ============ */
router.post("/:id/services", protect, async (req, res) => {
  try {
    const { type, description, cost, box } = req.body;

    if (!type || !["treatment", "lab", "radiology", "surgery"].includes(type))
      return res.status(400).json({ message: "نوع الخدمة غير صحيح" });

    const permCheck = await checkServicePermission(req, type);
    if (!permCheck.allowed)
      return res.status(403).json({ message: permCheck.message });

    if (!cost || Number(cost) <= 0)
      return res.status(400).json({ message: "التكلفة غير صحيحة" });
    if (!box) return res.status(400).json({ message: "اختر الخزنة" });

    const visit = await Visit.findById(req.params.id);
    if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

    const balance = await getBoxBalance(box);
    if (!balance) return res.status(404).json({ message: "الخزنة غير موجودة" });
    if (Number(cost) > balance.currentBalance)
      return res.status(400).json({
        message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance} ج`,
      });

    const service = await MedicalService.create({
      visit: visit._id,
      patient: visit.patient,
      type,
      description,
      cost: Number(cost),
      box,
      createdBy: req.user.id,
    });

    const populated = await service.populate("box", "name");

    await logAction(req, {
      action: "create",
      entity: "MedicalService",
      entityId: service._id,
      entityName: `${SERVICE_LABELS[type]} — ${Number(cost).toLocaleString()} ج`,
      after: {
        visitNumber: visit.visitNumber,
        type: SERVICE_LABELS[type],
        description,
        cost: Number(cost),
        box: populated.box?.name,
      },
    });

    res.json(populated);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ خدمات — حذف ============ */
router.delete("/:id/services/:sid", protect, async (req, res) => {
  try {
    const s = await MedicalService.findById(req.params.sid);
    if (!s) return res.status(404).json({ message: "الخدمة غير موجودة" });

    const permCheck = await checkServicePermission(req, s.type);
    if (!permCheck.allowed)
      return res.status(403).json({
        message: `ليس لديك صلاحية لحذف ${
          SERVICE_LABELS[s.type] || "هذه الخدمة"
        }`,
      });

    const before = { type: s.type, cost: s.cost, description: s.description };
    await s.deleteOne();

    await logAction(req, {
      action: "delete",
      entity: "MedicalService",
      entityId: s._id,
      entityName: `${SERVICE_LABELS[s.type] || "خدمة"} — ${s.cost} ج`,
      before,
    });

    res.json({ message: "تم الحذف" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ⏸️ وقف هنا — الجزء التاني يبدأ من prescription-images */

/* ⏸️ وقف هنا — الجزء التاني يبدأ من prescription-images */

/* ============================================================
   📷 رفع صور الروشتة — مستقل عن الصرف
   - يشتغل سواء الروشتة معلقة أو مصروفة
   - يسمح برفع صور بدون أدوية
   - POST /:id/prescription-images
   ============================================================ */
router.post(
  "/:id/prescription-images",
  protect,
  requirePermission("visits.view"),
  uploadPrescriptionImages,
  async (req, res) => {
    try {
      const visit = await Visit.findById(req.params.id).populate(
        "patient",
        "nationalId"
      );
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

      if (!req.files || req.files.length === 0)
        return res.status(400).json({ message: "لم يتم رفع أي صورة" });

      /* بناء المسار حسب nationalId المريض */
      const patientNationalId = await getPatientNationalId(visit);
      const newPaths = req.files.map(
        (f) => `/uploads/prescriptions/${patientNationalId}/${f.filename}`
      );

      /* نضيف للصور الحالية (مش نستبدل) */
      const existing = getAllPrescriptionImages(visit);
      visit.prescriptionImages = [...existing, ...newPaths];
      visit.prescriptionImage = ""; // نظّف الحقل القديم

      await visit.save();

      await logAction(req, {
        action: "update",
        entity: "Prescription",
        entityId: visit._id,
        entityName: `إضافة ${newPaths.length} صورة روشتة — كشف #${visit.visitNumber}`,
        after: { imagesCount: visit.prescriptionImages.length },
      });

      res.json({
        success: true,
        message: "تم رفع الصور",
        prescriptionImages: visit.prescriptionImages,
      });
    } catch (e) {
      console.error("❌ [prescription-images POST] error:", e);
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   🗑️ حذف صورة روشتة واحدة
   - DELETE /:id/prescription-images
   - body: { imagePath: "/uploads/prescriptions/xxx/yyy.jpg" }
   ============================================================ */
router.delete(
  "/:id/prescription-images",
  protect,
  requirePermission("visits.view"),
  async (req, res) => {
    try {
      const { imagePath } = req.body;
      if (!imagePath)
        return res.status(400).json({ message: "لم يتم تحديد الصورة" });

      const visit = await Visit.findById(req.params.id);
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

      const existing = getAllPrescriptionImages(visit);

      if (!existing.includes(imagePath))
        return res.status(404).json({ message: "الصورة غير موجودة" });

      /* نشيلها من الـ array */
      visit.prescriptionImages = existing.filter((p) => p !== imagePath);
      /* لو كانت في الحقل القديم، نظّفه */
      if (visit.prescriptionImage === imagePath) {
        visit.prescriptionImage = "";
      }

      await visit.save();

      await logAction(req, {
        action: "update",
        entity: "Prescription",
        entityId: visit._id,
        entityName: `حذف صورة روشتة — كشف #${visit.visitNumber}`,
        after: { imagesCount: visit.prescriptionImages.length },
      });

      res.json({
        success: true,
        message: "تم حذف الصورة",
        prescriptionImages: visit.prescriptionImages,
      });
    } catch (e) {
      console.error("❌ [prescription-images DELETE] error:", e);
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   💊 صرف الروشتة — إنشاء
   - بيستقبل مبلغ + خزنة + صيدلية + ملاحظة
   - الصور بترفع مستقلًا عبر /prescription-images
   - ✅ مش إجباري وجود أدوية (تقدر تصرف حتى لو الروشتة فاضية)
   ============================================================ */
router.post(
  "/:id/dispense-prescription",
  protect,
  requirePermission("visits.dispense"),
  async (req, res) => {
    try {
      const { cost, box, pharmacy, note } = req.body;

      if (!cost || Number(cost) <= 0)
        return res.status(400).json({ message: "أدخل مبلغ الصرف" });
      if (!box) return res.status(400).json({ message: "اختر الخزنة" });
      if (!pharmacy) return res.status(400).json({ message: "اختر الصيدلية" });

      const visit = await Visit.findById(req.params.id).populate(
        "patient",
        "nationalId"
      );
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });
      if (visit.prescriptionStatus === "dispensed")
        return res.status(400).json({ message: "الروشتة مصروفة بالفعل" });

      /* ⚠️ شيلنا شرط الأدوية عشان تقدر تصرف بدونها */

      const balance = await getBoxBalance(box);
      if (!balance)
        return res.status(404).json({ message: "الخزنة غير موجودة" });
      if (Number(cost) > balance.currentBalance)
        return res.status(400).json({
          message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance} ج`,
        });

      visit.prescriptionStatus = "dispensed";
      visit.prescriptionCost = Number(cost);
      visit.prescriptionBox = box;
      visit.prescriptionPharmacy = pharmacy;
      visit.prescriptionNote = note || "";
      visit.prescriptionDispensedAt = new Date();
      visit.prescriptionDispensedBy = req.user.id;

      await visit.save();

      const populated = await visit.populate([
        { path: "patient", select: "name phone nationalId" },
        { path: "doctor", select: "name specialty" },
        { path: "prescriptionBox", select: "name" },
        { path: "prescriptionPharmacy", select: "name phone" },
      ]);

      await logAction(req, {
        action: "update",
        entity: "Prescription",
        entityId: visit._id,
        entityName: `صرف روشتة كشف #${visit.visitNumber} — ${Number(
          cost
        ).toLocaleString()} ج`,
        after: {
          visitNumber: visit.visitNumber,
          patient: populated.patient?.name,
          cost: Number(cost),
          box: populated.prescriptionBox?.name,
          pharmacy: populated.prescriptionPharmacy?.name,
          note: note || "",
          imagesCount: visit.prescriptionImages?.length || 0,
        },
      });

      res.json(populated);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   🆕 تعديل صرف الروشتة — PUT
   - يسمح بتغيير المبلغ / الخزنة / الصيدلية / الملاحظة
   - الصور بترفع مستقلًا عبر /prescription-images
   - 🔑 يحدّث prescriptionDispensedAt عشان الفلترة بالتاريخ تشتغل صح
   ============================================================ */
router.put(
  "/:id/dispense-prescription",
  protect,
  requirePermission("visits.dispense"),
  async (req, res) => {
    try {
      const { cost, box, pharmacy, note } = req.body;

      if (!cost || Number(cost) <= 0)
        return res.status(400).json({ message: "أدخل مبلغ الصرف" });
      if (!box) return res.status(400).json({ message: "اختر الخزنة" });
      if (!pharmacy) return res.status(400).json({ message: "اختر الصيدلية" });

      const visit = await Visit.findById(req.params.id).populate(
        "patient",
        "nationalId"
      );
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });
      if (visit.prescriptionStatus !== "dispensed")
        return res
          .status(400)
          .json({ message: "الروشتة لم تُصرف بعد — استخدم تأكيد الصرف" });

      const before = {
        cost: visit.prescriptionCost,
        box: visit.prescriptionBox,
        pharmacy: visit.prescriptionPharmacy,
        note: visit.prescriptionNote,
      };

      /* لو المبلغ أو الخزنة اتغيروا → نتحقق من الرصيد */
      const oldCost = visit.prescriptionCost || 0;
      const oldBox = String(visit.prescriptionBox || "");
      const newBox = String(box);

      if (Number(cost) !== oldCost || newBox !== oldBox) {
        const balance = await getBoxBalance(box);
        if (!balance)
          return res.status(404).json({ message: "الخزنة غير موجودة" });

        let availableNow = balance.currentBalance;
        if (newBox === oldBox) availableNow += oldCost;

        if (Number(cost) > availableNow)
          return res.status(400).json({
            message: `رصيد الخزنة غير كافٍ. المتاح: ${availableNow.toLocaleString()} ج`,
          });
      }

      visit.prescriptionCost = Number(cost);
      visit.prescriptionBox = box;
      visit.prescriptionPharmacy = pharmacy;
      visit.prescriptionNote = note || "";

      /* 🔑 تحديث تاريخ الصرف */
      visit.prescriptionDispensedAt = new Date();
      visit.prescriptionDispensedBy = req.user.id;

      await visit.save();

      const populated = await visit.populate([
        { path: "patient", select: "name phone nationalId" },
        { path: "doctor", select: "name specialty" },
        { path: "prescriptionBox", select: "name" },
        { path: "prescriptionPharmacy", select: "name phone" },
      ]);

      await logAction(req, {
        action: "update",
        entity: "Prescription",
        entityId: visit._id,
        entityName: `تعديل صرف روشتة كشف #${visit.visitNumber}`,
        before,
        after: {
          cost: visit.prescriptionCost,
          box: populated.prescriptionBox?.name,
          pharmacy: populated.prescriptionPharmacy?.name,
          note: visit.prescriptionNote,
        },
      });

      res.json(populated);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   ❌ إلغاء صرف الروشتة
   - 🔑 بيصفّر بيانات الصرف (مبلغ/خزنة/صيدلية/ملاحظة)
   - ⚠️ الصور بتفضل موجودة (مستقلة)
   ============================================================ */
router.post(
  "/:id/cancel-prescription",
  protect,
  requirePermission("visits.dispense"),
  async (req, res) => {
    try {
      const visit = await Visit.findById(req.params.id);
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });
      if (visit.prescriptionStatus !== "dispensed")
        return res.status(400).json({ message: "الروشتة لم تُصرف بعد" });

      const before = {
        cost: visit.prescriptionCost,
        pharmacy: visit.prescriptionPharmacy,
        box: visit.prescriptionBox,
        dispensedAt: visit.prescriptionDispensedAt,
      };

      visit.prescriptionStatus = "pending";
      visit.prescriptionCost = 0;
      visit.prescriptionBox = null;
      visit.prescriptionPharmacy = null;
      visit.prescriptionNote = "";
      visit.prescriptionDispensedAt = null;
      visit.prescriptionDispensedBy = null;
      /* ⚠️ الصور مش بتتصفّر — تفضل موجودة */

      await visit.save();

      await logAction(req, {
        action: "update",
        entity: "Prescription",
        entityId: visit._id,
        entityName: `إلغاء صرف روشتة كشف #${visit.visitNumber}`,
        before,
        after: { status: "pending", cost: 0 },
      });

      res.json({
        success: true,
        message: "تم إلغاء الصرف بنجاح",
        visit,
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   🆕 الحضور / الغياب
   ============================================================ */
router.put(
  "/:id/attendance",
  protect,
  requirePermission("visits.view"),
  async (req, res) => {
    try {
      const { attended } = req.body;

      const visit = await Visit.findById(req.params.id);
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

      visit.attended = !!attended;
      visit.attendedAt = attended ? new Date() : null;
      visit.attendedBy = attended ? req.user.id : null;

      if (attended && visit.absent) {
        visit.absent = false;
        visit.absentAt = null;
        visit.absentBy = null;
      }

      await visit.save();

      await logAction(req, {
        action: "update",
        entity: "Visit",
        entityId: visit._id,
        entityName: `كشف #${visit.visitNumber} — ${
          attended ? "تأكيد حضور" : "إلغاء حضور"
        }`,
        after: { attended: visit.attended },
      });

      res.json(visit);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

router.put(
  "/:id/absence",
  protect,
  requirePermission("visits.view"),
  async (req, res) => {
    try {
      const { absent } = req.body;

      const visit = await Visit.findById(req.params.id);
      if (!visit) return res.status(404).json({ message: "الكشف غير موجود" });

      visit.absent = !!absent;
      visit.absentAt = absent ? new Date() : null;
      visit.absentBy = absent ? req.user.id : null;

      if (absent && visit.attended) {
        visit.attended = false;
        visit.attendedAt = null;
        visit.attendedBy = null;
      }

      await visit.save();

      await logAction(req, {
        action: "update",
        entity: "Visit",
        entityId: visit._id,
        entityName: `كشف #${visit.visitNumber} — ${
          absent ? "تسجيل غياب" : "إلغاء غياب"
        }`,
        after: { absent: visit.absent },
      });

      res.json(visit);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;