import jwt from "jsonwebtoken";
import User from "../models/User.js";

/* 1) التحقق من التوكن */
export const protect = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: "Invalid token" });
  }
};

/* 2) حماية بالصلاحية */
export const requirePermission = (perm) => async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || !user.isActive) {
      return res.status(401).json({ message: "الحساب غير نشط أو غير موجود" });
    }
    if (!user.hasPermission(perm)) {
      return res.status(403).json({ message: `ليس لديك صلاحية: ${perm}` });
    }
    req.dbUser = user; // تحميل بيانات المستخدم للـ request
    next();
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
};

/* 3) أدمن فقط */
export const adminOnly = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || user.role !== "admin") {
      return res.status(403).json({ message: "هذه العملية للأدمن فقط" });
    }
    req.dbUser = user;
    next();
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
};