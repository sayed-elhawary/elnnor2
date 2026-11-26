import express from "express";
import bcrypt from "bcryptjs";
import User, { ALL_PERMISSIONS } from "../models/User.js";
import { protect, adminOnly } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============================================================
   helper: تصفية الصلاحيات
   - بيشيل المكرر + بيرفض أي صلاحية مش موجودة في ALL_PERMISSIONS
   - بيقبل الصلاحيات الجديدة تلقائيًا (donations.edit, donations.delete,
     movements.delete) لأنها بقت جزء من ALL_PERMISSIONS
   ============================================================ */
function sanitizePermissions(permissions) {
  if (!Array.isArray(permissions)) return [];
  return [...new Set(permissions)].filter((p) =>
    ALL_PERMISSIONS.includes(p)
  );
}

/* ============================================================
   تعديل بيانات المستخدم الحالي (الأدمن أو الموظف)
   PUT /users/me
   ============================================================ */
router.put("/me", protect, async (req, res) => {
  try {
    const { username, currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });

    /* تعديل الاسم */
    if (username && username.trim() !== user.username) {
      if (!username.trim())
        return res.status(400).json({ message: "اسم المستخدم مطلوب" });

      const exists = await User.findOne({ username: username.trim() });
      if (exists && exists._id.toString() !== user._id.toString())
        return res.status(400).json({ message: "اسم المستخدم موجود" });

      user.username = username.trim();
    }

    /* تعديل كلمة المرور */
    if (newPassword) {
      if (!currentPassword)
        return res.status(400).json({ message: "أدخل كلمة المرور الحالية" });
      if (newPassword.length < 6)
        return res
          .status(400)
          .json({ message: "كلمة المرور الجديدة 6 أحرف على الأقل" });

      const ok = await bcrypt.compare(currentPassword, user.password);
      if (!ok)
        return res.status(400).json({ message: "كلمة المرور الحالية غلط" });

      user.password = await bcrypt.hash(newPassword, 10);
    }

    await user.save();

    await logAction(req, {
      action: "update",
      entity: "User",
      entityId: user._id,
      entityName: `تعديل بياناتي: ${user.username}`,
      after: {
        username: user.username,
        passwordChanged: !!newPassword,
      },
    });

    res.json({
      _id: user._id,
      username: user.username,
      role: user.role,
      permissions: user.permissions,
      isActive: user.isActive,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   كل المستخدمين (أدمن فقط)
   GET /users
   ============================================================ */
router.get("/", protect, adminOnly, async (req, res) => {
  try {
    const users = await User.find().select("-password").sort({ createdAt: -1 });
    res.json(users);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   كل الصلاحيات المتاحة (للفرونت)
   GET /users/permissions
   - بيرجع ALL_PERMISSIONS كاملة (بما فيها:
     donations.edit، donations.delete، movements.delete)
   ============================================================ */
router.get("/permissions", protect, adminOnly, async (req, res) => {
  res.json(ALL_PERMISSIONS);
});

/* ============================================================
   إضافة موظف
   POST /users
   - بيقبل أي صلاحية في ALL_PERMISSIONS تلقائيًا
   ============================================================ */
router.post("/", protect, adminOnly, async (req, res) => {
  try {
    const { username, password, permissions = [] } = req.body;

    if (!username || !password)
      return res.status(400).json({ message: "الاسم وكلمة المرور مطلوبين" });
    if (password.length < 6)
      return res.status(400).json({ message: "كلمة المرور 6 أحرف على الأقل" });

    const exists = await User.findOne({ username: username.trim() });
    if (exists) return res.status(400).json({ message: "اسم المستخدم موجود" });

    /* تصفية الصلاحيات — بيقبل الجديدة تلقائيًا */
    const validPerms = sanitizePermissions(permissions);

    const hash = await bcrypt.hash(password, 10);

    const user = await User.create({
      username: username.trim(),
      password: hash,
      role: "staff",
      permissions: validPerms,
    });

    await logAction(req, {
      action: "create",
      entity: "User",
      entityId: user._id,
      entityName: user.username,
      after: {
        username: user.username,
        role: user.role,
        permissions: user.permissions,
      },
    });

    res.json({
      _id: user._id,
      username: user.username,
      role: user.role,
      permissions: user.permissions,
      isActive: user.isActive,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   تعديل موظف (الصلاحيات / الاسم / الحالة)
   PUT /users/:id
   ============================================================ */
router.put("/:id", protect, adminOnly, async (req, res) => {
  try {
    const { username, permissions, isActive } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });
    if (user.role === "admin")
      return res.status(400).json({ message: "لا يمكن تعديل الأدمن" });

    const before = {
      username: user.username,
      permissions: user.permissions,
      isActive: user.isActive,
    };

    if (username && username.trim() !== user.username) {
      const exists = await User.findOne({ username: username.trim() });
      if (exists && exists._id.toString() !== user._id.toString())
        return res.status(400).json({ message: "اسم المستخدم موجود" });
      user.username = username.trim();
    }

    if (Array.isArray(permissions)) {
      user.permissions = sanitizePermissions(permissions);
    }

    if (typeof isActive === "boolean") user.isActive = isActive;

    await user.save();

    await logAction(req, {
      action: "update",
      entity: "User",
      entityId: user._id,
      entityName: user.username,
      before,
      after: {
        username: user.username,
        permissions: user.permissions,
        isActive: user.isActive,
      },
    });

    res.json({
      _id: user._id,
      username: user.username,
      role: user.role,
      permissions: user.permissions,
      isActive: user.isActive,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   تغيير كلمة مرور موظف
   PUT /users/:id/password
   ============================================================ */
router.put("/:id/password", protect, adminOnly, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password || password.length < 6)
      return res.status(400).json({ message: "كلمة المرور 6 أحرف على الأقل" });

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });
    if (user.role === "admin")
      return res
        .status(400)
        .json({ message: "لا يمكن تعديل كلمة مرور الأدمن من هنا" });

    user.password = await bcrypt.hash(password, 10);
    await user.save();

    await logAction(req, {
      action: "update",
      entity: "User",
      entityId: user._id,
      entityName: `تغيير كلمة مرور: ${user.username}`,
    });

    res.json({ message: "تم تغيير كلمة المرور" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   حذف موظف
   DELETE /users/:id
   ============================================================ */
router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });
    if (user.role === "admin")
      return res.status(400).json({ message: "لا يمكن حذف الأدمن" });

    if (user._id.toString() === req.user.id)
      return res.status(400).json({ message: "لا يمكنك حذف حسابك" });

    const before = {
      username: user.username,
      role: user.role,
      permissions: user.permissions,
    };

    await user.deleteOne();

    await logAction(req, {
      action: "delete",
      entity: "User",
      entityId: user._id,
      entityName: before.username,
      before,
    });

    res.json({ message: "تم الحذف" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;