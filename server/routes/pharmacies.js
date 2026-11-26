import express from "express";
import Pharmacy from "../models/Pharmacy.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============ كل الصيدليات ============ */
/* متاح لأي مستخدم مسجل — عشان يملأ dropdown في صرف الروشتة */
router.get("/", protect, async (req, res) => {
  try {
    const list = await Pharmacy.find().sort({ name: 1 });
    res.json(list);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ إضافة صيدلية ============ */
router.post("/", protect, requirePermission("pharmacies.edit"), async (req, res) => {
  try {
    const { name, phone, address } = req.body;
    if (!name || !name.trim())
      return res.status(400).json({ message: "اسم الصيدلية مطلوب" });

    const p = await Pharmacy.create({ name: name.trim(), phone, address });

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "create",
      entity: "Pharmacy",
      entityId: p._id,
      entityName: p.name,
      after: { name: p.name, phone: p.phone, address: p.address },
    });

    res.json(p);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعديل صيدلية ============ */
router.put("/:id", protect, requirePermission("pharmacies.edit"), async (req, res) => {
  try {
    const { name, phone, address } = req.body;
    if (name !== undefined && !name.trim())
      return res.status(400).json({ message: "اسم الصيدلية مطلوب" });

    /* جلب قبل التعديل */
    const old = await Pharmacy.findById(req.params.id);
    if (!old) return res.status(404).json({ message: "الصيدلية غير موجودة" });

    const before = { name: old.name, phone: old.phone, address: old.address };

    const p = await Pharmacy.findByIdAndUpdate(
      req.params.id,
      {
        ...(name !== undefined && { name: name.trim() }),
        ...(phone !== undefined && { phone }),
        ...(address !== undefined && { address }),
      },
      { new: true }
    );

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "update",
      entity: "Pharmacy",
      entityId: p._id,
      entityName: p.name,
      before,
      after: { name: p.name, phone: p.phone, address: p.address },
    });

    res.json(p);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ حذف صيدلية ============ */
router.delete("/:id", protect, requirePermission("pharmacies.edit"), async (req, res) => {
  try {
    const p = await Pharmacy.findByIdAndDelete(req.params.id);
    if (!p) return res.status(404).json({ message: "الصيدلية غير موجودة" });

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "delete",
      entity: "Pharmacy",
      entityId: p._id,
      entityName: p.name,
      before: { name: p.name, phone: p.phone, address: p.address },
    });

    res.json({ message: "تم الحذف" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;