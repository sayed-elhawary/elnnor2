import express from "express";
import Doctor from "../models/Doctor.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============ كل الدكاترة ============ */
/* متاح لأي مستخدم مسجل — عشان dropdown في AddVisit */
router.get("/", protect, async (req, res) => {
  try {
    const docs = await Doctor.find().sort({ name: 1 });
    res.json(docs);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ إضافة دكتور ============ */
router.post("/", protect, requirePermission("doctors.edit"), async (req, res) => {
  try {
    const { name, phone, address, specialty } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ message: "اسم الدكتور مطلوب" });
    if (!phone || !phone.trim()) return res.status(400).json({ message: "رقم التليفون مطلوب" });

    const d = await Doctor.create({
      name: name.trim(),
      phone: phone.trim(),
      address: address?.trim() || "",
      specialty: specialty?.trim() || "",
    });

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "create",
      entity: "Doctor",
      entityId: d._id,
      entityName: d.name,
      after: { name: d.name, phone: d.phone, specialty: d.specialty, address: d.address },
    });

    res.json(d);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعديل دكتور ============ */
router.put("/:id", protect, requirePermission("doctors.edit"), async (req, res) => {
  try {
    const { name, phone, address, specialty } = req.body;

    if (name !== undefined && !name.trim())
      return res.status(400).json({ message: "اسم الدكتور مطلوب" });
    if (phone !== undefined && !phone.trim())
      return res.status(400).json({ message: "رقم التليفون مطلوب" });

    /* جلب قبل التعديل */
    const old = await Doctor.findById(req.params.id);
    if (!old) return res.status(404).json({ message: "الدكتور غير موجود" });

    const before = {
      name: old.name,
      phone: old.phone,
      specialty: old.specialty,
      address: old.address,
    };

    const d = await Doctor.findByIdAndUpdate(
      req.params.id,
      {
        ...(name !== undefined && { name: name.trim() }),
        ...(phone !== undefined && { phone: phone.trim() }),
        ...(address !== undefined && { address: address.trim() }),
        ...(specialty !== undefined && { specialty: specialty.trim() }),
      },
      { new: true }
    );

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "update",
      entity: "Doctor",
      entityId: d._id,
      entityName: d.name,
      before,
      after: { name: d.name, phone: d.phone, specialty: d.specialty, address: d.address },
    });

    res.json(d);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ حذف دكتور ============ */
router.delete("/:id", protect, requirePermission("doctors.edit"), async (req, res) => {
  try {
    const d = await Doctor.findByIdAndDelete(req.params.id);
    if (!d) return res.status(404).json({ message: "الدكتور غير موجود" });

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "delete",
      entity: "Doctor",
      entityId: d._id,
      entityName: d.name,
      before: { name: d.name, phone: d.phone, specialty: d.specialty },
    });

    res.json({ message: "تم الحذف" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;