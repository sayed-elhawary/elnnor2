import express from "express";
import AuditLog from "../models/AuditLog.js";
import { protect, adminOnly } from "../middleware/auth.js";

const router = express.Router();

/* كل الحركات — مع فلترة */
router.get("/", protect, adminOnly, async (req, res) => {
  try {
    const { from, to, action, entity, source, user, search } = req.query;

    const filter = {};

    /* فلترة التاريخ */
    if (from || to) {
      filter.timestamp = {};
      if (from) filter.timestamp.$gte = new Date(from);
      if (to) filter.timestamp.$lte = new Date(new Date(to).setHours(23, 59, 59));
    }

    if (action) filter.action = action;
    if (entity) filter.entity = entity;
    if (source) filter.source = source;
    if (user) filter.user = user;

    /* بحث بالاسم */
    if (search) {
      filter.$or = [
        { username: { $regex: search, $options: "i" } },
        { entityName: { $regex: search, $options: "i" } },
      ];
    }

    const logs = await AuditLog.find(filter)
      .populate("user", "username role")
      .sort({ timestamp: -1 })
      .limit(500);

    /* إحصائيات */
    const stats = {
      total: await AuditLog.countDocuments(filter),
      byAction: await AuditLog.aggregate([
        { $match: filter },
        { $group: { _id: "$action", count: { $sum: 1 } } },
      ]),
      byEntity: await AuditLog.aggregate([
        { $match: filter },
        { $group: { _id: "$entity", count: { $sum: 1 } } },
      ]),
    };

    res.json({ logs, stats });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* إحصائيات سريعة */
router.get("/summary", protect, adminOnly, async (req, res) => {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [todayCount, weekCount, monthCount] = await Promise.all([
      AuditLog.countDocuments({ timestamp: { $gte: todayStart } }),
      AuditLog.countDocuments({
        timestamp: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      }),
      AuditLog.countDocuments({
        timestamp: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      }),
    ]);

    res.json({ todayCount, weekCount, monthCount });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;