import express from "express";
import Donor from "../models/Donor.js";
import Donation from "../models/Donation.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============ بحث بالاسم أو التليفون ============ */
router.get("/", protect, requirePermission("donations.create"), async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    if (!q) return res.json([]);

    const donors = await Donor.find({
      $or: [
        { name: { $regex: q, $options: "i" } },
        { phone: { $regex: q, $options: "i" } },
      ],
    }).limit(20);

    res.json(donors);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ إضافة متبرع ============ */
router.post("/", protect, requirePermission("donations.create"), async (req, res) => {
  try {
    const { name, phone, address } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ message: "اسم المتبرع مطلوب" });
    if (!phone || !phone.trim()) return res.status(400).json({ message: "رقم التليفون مطلوب" });

    const donor = await Donor.create({
      name: name.trim(),
      phone: phone.trim(),
      address: address?.trim() || "",
    });

    /* تسجيل في سجل المراقبة */
    await logAction(req, {
      action: "create",
      entity: "Donor",
      entityId: donor._id,
      entityName: donor.name,
      after: { name: donor.name, phone: donor.phone, address: donor.address },
    });

    res.json(donor);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ كشف حساب متبرع ============ */
router.get("/:id/statement", protect, requirePermission("donors.view"), async (req, res) => {
  try {
    const { from, to } = req.query;
    const donor = await Donor.findById(req.params.id);
    if (!donor) return res.status(404).json({ message: "المتبرع غير موجود" });

    const filter = { donor: donor._id };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(new Date(to).setHours(23, 59, 59));
    }

    const donations = await Donation.find(filter)
      .populate("box", "name")
      .sort({ date: 1 });

    res.json({
      donor,
      total: donations.reduce((s, d) => s + d.amount, 0),
      count: donations.length,
      donations,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;