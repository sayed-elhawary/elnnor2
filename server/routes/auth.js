import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User, { ALL_PERMISSIONS } from "../models/User.js";
import { protect } from "../middleware/auth.js";

const router = express.Router();

/* ============ تسجيل أول أدمن — مرة واحدة فقط ============ */
router.post("/register", async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !username.trim())
      return res.status(400).json({ message: "اسم المستخدم مطلوب" });
    if (!password || password.length < 6)
      return res.status(400).json({ message: "كلمة المرور 6 أحرف على الأقل" });

    /* التحقق: هل هناك أدمن موجود بالفعل؟ */
    const adminExists = await User.findOne({ role: "admin" });
    if (adminExists) {
      return res.status(403).json({
        message: "يوجد أدمن بالفعل. استخدم /api/users لإضافة موظفين",
      });
    }

    const exists = await User.findOne({ username: username.trim() });
    if (exists) return res.status(400).json({ message: "اسم المستخدم موجود" });

    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      username: username.trim(),
      password: hash,
      role: "admin",
      permissions: [],
      isActive: true,
    });

    res.json({
      _id: user._id,
      username: user.username,
      role: user.role,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تسجيل الدخول ============ */
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password)
      return res.status(400).json({ message: "أدخل اسم المستخدم وكلمة المرور" });

    const user = await User.findOne({ username: username.trim() });
    if (!user) return res.status(400).json({ message: "بيانات غلط" });

    if (!user.isActive)
      return res.status(403).json({ message: "الحساب موقوف — تواصل مع الأدمن" });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ message: "بيانات غلط" });

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES || "7d" }
    );

    res.json({
      token,
      user: {
        _id: user._id,
        username: user.username,
        role: user.role,
        permissions: user.role === "admin" ? "all" : user.permissions,
      },
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ بيانات المستخدم الحالي ============ */
router.get("/me", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });

    res.json({
      ...user.toObject(),
      permissions: user.role === "admin" ? "all" : user.permissions,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ كل الصلاحيات المتاحة ============ */
router.get("/permissions", protect, async (req, res) => {
  res.json(ALL_PERMISSIONS);
});

/* ============ تغيير كلمة المرور (للمستخدم الحالي) ============ */
router.put("/me/password", protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword)
      return res.status(400).json({ message: "أدخل كلمة المرور الحالية والجديدة" });
    if (newPassword.length < 6)
      return res.status(400).json({ message: "كلمة المرور الجديدة 6 أحرف على الأقل" });

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });

    const ok = await bcrypt.compare(currentPassword, user.password);
    if (!ok) return res.status(400).json({ message: "كلمة المرور الحالية غلط" });

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ message: "تم تغيير كلمة المرور" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;