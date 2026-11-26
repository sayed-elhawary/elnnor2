import AuditLog from "../models/AuditLog.js";

/**
 * تسجيل حركة في سجل المراقبة
 * @param {Object} req - الـ request (عشان user + ip + userAgent)
 * @param {Object} data - { action, entity, entityId, entityName, before, after, source }
 */
export async function logAction(req, data) {
  try {
    const user = req?.dbUser || req?.user || null;

    await AuditLog.create({
      user: user?._id || user?.id || null,
      username: user?.username || "نظام تلقائي",
      userRole: user?.role || "",
      action: data.action,
      entity: data.entity,
      entityId: data.entityId || null,
      entityName: data.entityName || "",
      before: data.before || null,
      after: data.after || null,
      source: data.source || "employee",
      ip: req?.ip || req?.headers?.["x-forwarded-for"] || "",
      userAgent: req?.headers?.["user-agent"] || "",
    });
  } catch (e) {
    console.error("Audit log error:", e.message);
  }
}

/**
 * تسجيل حركة خارجية (بدون req) — للحجوزات من صفحة اللوجين
 */
export async function logExternal(data) {
  try {
    await AuditLog.create({
      user: null,
      username: data.username || "زائر",
      userRole: "external",
      action: data.action,
      entity: data.entity,
      entityId: data.entityId || null,
      entityName: data.entityName || "",
      before: data.before || null,
      after: data.after || null,
      source: "external",
    });
  } catch (e) {
    console.error("Audit log error:", e.message);
  }
}