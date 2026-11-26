import express from "express";
import Area from "../models/Area.js";
import Case from "../models/Case.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============ كل المناطق مع إحصائيات ============ */
router.get("/", protect, requirePermission("areas.view"), async (req, res) => {
  try {
    const areas = await Area.find()
      .populate("manager", "username")
      .sort({ name: 1 });

    /* إحصائيات لكل منطقة */
    const result = await Promise.all(
      areas.map(async (area) => {
        const casesCount = await Case.countDocuments({ area: area._id });
        return {
          ...area.toObject(),
          casesCount,
        };
      })
    );

    res.json(result);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ إضافة منطقة ============ */
router.post("/", protect, requirePermission("areas.edit"), async (req, res) => {
  try {
    const { name, description, manager } = req.body;

    if (!name || !name.trim())
      return res.status(400).json({ message: "اسم المنطقة مطلوب" });

    const exists = await Area.findOne({ name: name.trim() });
    if (exists)
      return res.status(400).json({ message: "اسم المنطقة موجود بالفعل" });

    const area = await Area.create({
      name: name.trim(),
      description: description?.trim() || "",
      manager: manager || null,
      createdBy: req.user.id,
    });

    const populated = await area.populate("manager", "username");

    await logAction(req, {
      action: "create",
      entity: "Area",
      entityId: area._id,
      entityName: area.name,
      after: {
        name: area.name,
        description: area.description,
        manager: populated.manager?.username,
      },
    });

    res.json(populated);
  } catch (e) {
    if (e.code === 11000)
      return res.status(400).json({ message: "اسم المنطقة موجود بالفعل" });
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعديل منطقة ============ */
router.put("/:id", protect, requirePermission("areas.edit"), async (req, res) => {
  try {
    const { name, description, manager } = req.body;
    const area = await Area.findById(req.params.id);
    if (!area) return res.status(404).json({ message: "المنطقة غير موجودة" });

    const before = {
      name: area.name,
      description: area.description,
      manager: area.manager,
    };

    if (name && name.trim() !== area.name) {
      const exists = await Area.findOne({ name: name.trim() });
      if (exists && exists._id.toString() !== area._id.toString())
        return res.status(400).json({ message: "اسم المنطقة موجود بالفعل" });
      area.name = name.trim();
    }

    if (description !== undefined) area.description = description?.trim() || "";
    if (manager !== undefined) area.manager = manager || null;

    await area.save();
    const populated = await area.populate("manager", "username");

    await logAction(req, {
      action: "update",
      entity: "Area",
      entityId: area._id,
      entityName: area.name,
      before,
      after: {
        name: area.name,
        description: area.description,
        manager: populated.manager?.username,
      },
    });

    res.json(populated);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ حذف منطقة ============ */
router.delete("/:id", protect, requirePermission("areas.edit"), async (req, res) => {
  try {
    const area = await Area.findById(req.params.id);
    if (!area) return res.status(404).json({ message: "المنطقة غير موجودة" });

    /* منع الحذف لو فيها حالات */
    const casesCount = await Case.countDocuments({ area: area._id });
    if (casesCount > 0)
      return res.status(400).json({
        message: `لا يمكن حذف المنطقة — فيها ${casesCount} حالة. انقل الحالات أولًا.`,
      });

    const before = { name: area.name, description: area.description };
    await area.deleteOne();

    await logAction(req, {
      action: "delete",
      entity: "Area",
      entityId: area._id,
      entityName: before.name,
      before,
    });

    res.json({ message: "تم حذف المنطقة" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تفاصيل منطقة + حالاتها ============ */
router.get("/:id", protect, requirePermission("areas.view"), async (req, res) => {
  try {
    const area = await Area.findById(req.params.id).populate("manager", "username");
    if (!area) return res.status(404).json({ message: "المنطقة غير موجودة" });

    const cases = await Case.find({ area: area._id })
      .select("name phone nationalId")
      .sort({ createdAt: -1 });

    res.json({
      area,
      cases,
      casesCount: cases.length,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;