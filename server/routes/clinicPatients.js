import express from "express";
import path from "path";
import fs from "fs";
import ClinicPatient from "../models/ClinicPatient.js";
import Visit from "../models/Visit.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { uploadClinicPatient } from "../middleware/upload.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* helper: تحويل string إلى boolean من FormData */
const toBool = (v, fallback = undefined) => {
  if (v === undefined || v === null || v === "") return fallback;
  if (typeof v === "boolean") return v;
  const s = String(v).toLowerCase();
  if (["true", "1", "yes", "on"].includes(s)) return true;
  if (["false", "0", "no", "off"].includes(s)) return false;
  return fallback;
};

/* helper: حذف ملف بأمان */
const safeUnlink = (filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
};

/* helper: قراءة قيمة isActive من الدوكيومنت (تدعم القديم active) */
const getIsActive = (p) =>
  p?.isActive !== undefined ? p.isActive : p?.active !== false;

/* ============================================================
   كل مرضى العيادة — clinicPatients.view
   Query: q, active
   ============================================================ */
router.get(
  "/",
  protect,
  requirePermission("clinicPatients.view"),
  async (req, res) => {
    try {
      const { q = "", active } = req.query;

      const filter = {};
      const activeBool = toBool(active);
      if (activeBool !== undefined) {
        /* ✅ نفلتر على isActive مع دعم الحقل القديم active */
        filter.$and = [
          {
            $or: [
              { isActive: activeBool },
              {
                isActive: { $exists: false },
                active: activeBool,
              },
            ],
          },
        ];
      }

      if (q && q.trim()) {
        const s = q.trim();
        const searchOr = [
          { name: { $regex: s, $options: "i" } },
          { phone: { $regex: s, $options: "i" } },
          { nationalId: { $regex: s, $options: "i" } },
        ];
        if (filter.$and) filter.$and.push({ $or: searchOr });
        else filter.$or = searchOr;
      }

      const patients = await ClinicPatient.find(filter)
        .sort({ name: 1 })
        .limit(500);

      res.json(patients);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   إضافة مريض جديد — clinicPatients.edit
   FormData: name, nationalId, phone, address, idCardImage?
   ✅ مسموح بتكرار nationalId و phone على أكتر من حالة
   ============================================================ */
router.post(
  "/",
  protect,
  requirePermission("clinicPatients.edit"),
  (req, res) => {
    uploadClinicPatient(req, res, async (err) => {
      if (err) return res.status(400).json({ message: err.message });

      try {
        const { name, nationalId, phone, address } = req.body;

        if (!name || !name.trim())
          return res.status(400).json({ message: "الاسم مطلوب" });
        if (!nationalId || !nationalId.trim())
          return res.status(400).json({ message: "الرقم القومي مطلوب" });
        if (!phone || !phone.trim())
          return res.status(400).json({ message: "التليفون مطلوب" });

        /* ✅ شيلنا منع التكرار — مسموح بنفس الرقم القومي/الهاتف */

        const folderPath = path
          .join("uploads", "clinic", nationalId.trim())
          .replace(/\\/g, "/");

        const idCardImage = req.file
          ? `/${folderPath}/${req.file.filename}`.replace(/\\/g, "/")
          : "";

        const patient = await ClinicPatient.create({
          name: name.trim(),
          nationalId: nationalId.trim(),
          phone: phone.trim(),
          address: address?.trim() || "",
          idCardImage,
          folderPath,
          isActive: true, // ✅ isActive بدل active
          createdBy: req.user.id,
        });

        await logAction(req, {
          action: "create",
          entity: "ClinicPatient",
          entityId: patient._id,
          entityName: `مريض عيادة: ${patient.name}`,
          after: {
            name: patient.name,
            nationalId: patient.nationalId,
            phone: patient.phone,
            address: patient.address,
            hasIdCardImage: !!idCardImage,
          },
        });

        res.json(patient);
      } catch (e) {
        /* لو فشل الحفظ → امسح الصورة المرفوعة */
        safeUnlink(req.file?.path);

        if (e.code === 11000)
          return res.status(400).json({
            message:
              "تعارض في البيانات — تأكد من إعدادات الفهارس (indexes) في قاعدة البيانات",
          });
        res.status(400).json({ message: e.message });
      }
    });
  }
);

/* ============================================================
   مريض واحد — clinicPatients.view
   ============================================================ */
router.get(
  "/:id",
  protect,
  requirePermission("clinicPatients.view"),
  async (req, res) => {
    try {
      const p = await ClinicPatient.findById(req.params.id);
      if (!p) return res.status(404).json({ message: "المريض غير موجود" });
      res.json(p);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   ✅ تعديل بيانات المريض — clinicPatients.edit
   يقبل: name, phone, address, nationalId, isActive/active
   + يقدر يرفع صورة بطاقة جديدة مباشرة (multipart)
   ✅ مسموح بتغيير الرقم القومي حتى لو موجود عند مريض آخر
   ============================================================ */
router.put(
  "/:id",
  protect,
  requirePermission("clinicPatients.edit"),
  (req, res) => {
    /* نستخدم multer لو الفرونت بعت ملف، وإلا نكمل على طول */
    uploadClinicPatient(req, res, async (err) => {
      if (err) return res.status(400).json({ message: err.message });

      try {
        const { name, phone, address, nationalId, isActive, active } =
          req.body;

        const p = await ClinicPatient.findById(req.params.id);
        if (!p) {
          safeUnlink(req.file?.path);
          return res.status(404).json({ message: "المريض غير موجود" });
        }

        const before = {
          name: p.name,
          nationalId: p.nationalId,
          phone: p.phone,
          address: p.address,
          isActive: getIsActive(p),
          idCardImage: p.idCardImage,
        };

        /* ✅ تعديل الرقم القومي — بدون منع تكرار */
        if (nationalId !== undefined) {
          const newNat = String(nationalId).trim();
          if (!newNat) {
            safeUnlink(req.file?.path);
            return res.status(400).json({ message: "الرقم القومي مطلوب" });
          }
          if (newNat !== p.nationalId) {
            p.nationalId = newNat;

            /* نحدّث folderPath لو اتغير الرقم القومي */
            p.folderPath = path
              .join("uploads", "clinic", newNat)
              .replace(/\\/g, "/");
          }
        }

        if (name !== undefined) {
          if (!name.trim()) {
            safeUnlink(req.file?.path);
            return res.status(400).json({ message: "الاسم مطلوب" });
          }
          p.name = name.trim();
        }

        if (phone !== undefined) {
          if (!phone.trim()) {
            safeUnlink(req.file?.path);
            return res.status(400).json({ message: "التليفون مطلوب" });
          }
          p.phone = phone.trim();
        }

        if (address !== undefined) p.address = String(address).trim();

        /* ✅ نقبل isActive (من الفرونت) أو active (توافق خلفي) */
        const activeVal = toBool(isActive ?? active);
        if (activeVal !== undefined) p.isActive = activeVal;

        /* ✅ صورة بطاقة جديدة */
        if (req.file) {
          /* امسح القديمة */
          if (p.idCardImage) {
            safeUnlink(path.join(process.cwd(), p.idCardImage));
          }

          const folderPath = p.folderPath
            ? p.folderPath
            : path
                .join("uploads", "clinic", p.nationalId || "general")
                .replace(/\\/g, "/");

          p.folderPath = folderPath;
          p.idCardImage = `/${folderPath}/${req.file.filename}`.replace(
            /\\/g,
            "/"
          );
        }

        await p.save();

        await logAction(req, {
          action: "update",
          entity: "ClinicPatient",
          entityId: p._id,
          entityName: `مريض عيادة: ${p.name}`,
          before,
          after: {
            name: p.name,
            nationalId: p.nationalId,
            phone: p.phone,
            address: p.address,
            isActive: getIsActive(p),
            idCardImage: p.idCardImage,
          },
        });

        res.json(p);
      } catch (e) {
        safeUnlink(req.file?.path);
        if (e.code === 11000)
          return res.status(400).json({
            message:
              "تعارض في البيانات — تأكد من إعدادات الفهارس (indexes) في قاعدة البيانات",
          });
        res.status(400).json({ message: e.message });
      }
    });
  }
);

/* ============================================================
   تحديث صورة البطاقة فقط — clinicPatients.edit
   (endpoint بديل لو حبيت تفصله)
   ============================================================ */
router.post(
  "/:id/id-card",
  protect,
  requirePermission("clinicPatients.edit"),
  async (req, res) => {
    try {
      const p = await ClinicPatient.findById(req.params.id);
      if (!p) return res.status(404).json({ message: "المريض غير موجود" });

      /* نمرر nationalId للـ multer عشان يستخدمه في اسم الفولدر */
      req.body.nationalId = p.nationalId;

      uploadClinicPatient(req, res, async (err) => {
        if (err) return res.status(400).json({ message: err.message });

        try {
          if (!req.file)
            return res.status(400).json({ message: "ارفع صورة أولاً" });

          /* امسح القديمة */
          if (p.idCardImage) {
            safeUnlink(path.join(process.cwd(), p.idCardImage));
          }

          const folderPath = path
            .join("uploads", "clinic", p.nationalId)
            .replace(/\\/g, "/");

          p.idCardImage = `/${folderPath}/${req.file.filename}`.replace(
            /\\/g,
            "/"
          );
          if (!p.folderPath) p.folderPath = folderPath;
          await p.save();

          await logAction(req, {
            action: "update",
            entity: "ClinicPatient",
            entityId: p._id,
            entityName: `مريض عيادة: ${p.name} — تحديث صورة البطاقة`,
            after: { idCardImage: p.idCardImage },
          });

          res.json(p);
        } catch (e) {
          safeUnlink(req.file?.path);
          res.status(400).json({ message: e.message });
        }
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   ✅ حذف/تعطيل مريض — clinicPatients.edit
   - لو المريض له كشوف → نعطّله فقط
   - لو مفيش كشوف → نحذفه فعليًا (مع مسح الصورة)
   - Query: hard=true لجبر الحذف النهائي (اختياري)
   ============================================================ */
router.delete(
  "/:id",
  protect,
  requirePermission("clinicPatients.edit"),
  async (req, res) => {
    try {
      const p = await ClinicPatient.findById(req.params.id);
      if (!p) return res.status(404).json({ message: "المريض غير موجود" });

      const visitsCount = await Visit.countDocuments({ patient: p._id });
      const forceHard = req.query.hard === "true";

      /* لو له كشوف → تعطيل فقط */
      if (visitsCount > 0 && !forceHard) {
        p.isActive = false; // ✅ isActive بدل active
        await p.save();

        await logAction(req, {
          action: "delete",
          entity: "ClinicPatient",
          entityId: p._id,
          entityName: `تعطيل مريض عيادة: ${p.name} (له ${visitsCount} كشف)`,
          before: { name: p.name, phone: p.phone, visitsCount },
        });

        return res.json({
          message: `تم تعطيل المريض (له ${visitsCount} كشف — لا يمكن حذفه نهائيًا)`,
          deactivated: true,
          visitsCount,
        });
      }

      /* حذف نهائي */
      const before = {
        name: p.name,
        nationalId: p.nationalId,
        phone: p.phone,
        address: p.address,
      };

      /* امسح صورة البطاقة */
      if (p.idCardImage) {
        safeUnlink(path.join(process.cwd(), p.idCardImage));
      }

      await p.deleteOne();

      await logAction(req, {
        action: "delete",
        entity: "ClinicPatient",
        entityId: p._id,
        entityName: `حذف مريض عيادة: ${before.name}`,
        before,
      });

      res.json({ message: "تم حذف المريض", deactivated: false });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;