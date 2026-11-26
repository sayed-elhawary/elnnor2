import express from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import {
  createBackup,
  restoreBackup,
  clearAllData,
  listBackups,
  deleteBackup,
  BACKUP_DIR,
} from "../helpers/backup.js";
import { protect, adminOnly } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============================================================
   helper: توقيت مصر
   ============================================================ */
function getCairoTimestamp() {
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

/* ============================================================
   مجلد الرفع المؤقت
   - ملاحظة: الملفات الكبيرة بترفع هنا أولاً ثم تنقل/تُعالج
   - تأكد إن عندك مساحة كافية (المساحة المطلوبة = 3× حجم الملف)
   ============================================================ */
const UPLOAD_TEMP_DIR = path.join(process.cwd(), "backups", "_uploads");
if (!fs.existsSync(UPLOAD_TEMP_DIR)) {
  fs.mkdirSync(UPLOAD_TEMP_DIR, { recursive: true });
}

/* ============================================================
   إعداد multer لرفع ملف النسخة
   - fileSize: 50GB (يمكن تعديل حسب الحاجة)
   - multer بيستخدم busboy = streaming، مش بيحمّل الملف في RAM
   - يكتب مباشرة للديسك
   ============================================================ */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 * 1024; // 50GB

const upload = multer({
  dest: UPLOAD_TEMP_DIR,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 10, // حد بسيط للـ fields
  },
  fileFilter: (req, file, cb) => {
    const isZip =
      file.originalname.toLowerCase().endsWith(".zip") ||
      file.mimetype === "application/zip" ||
      file.mimetype === "application/x-zip-compressed" ||
      file.mimetype === "application/octet-stream"; // بعض المتصفحات

    if (isZip) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `الملف لازم يكون .zip — تم رفض "${file.originalname}"`
        ),
        false
      );
    }
  },
});

/* ============================================================
   GET / — قائمة النسخ
   ============================================================ */
router.get("/", protect, adminOnly, (req, res) => {
  try {
    const backups = listBackups();
    res.json(backups);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   POST /create — إنشاء نسخة يدوية
   - timeout على مستوى السيرفر: خلي Nginx/Express يسمح بـ > 10 دقايق
   ============================================================ */
router.post("/create", protect, adminOnly, async (req, res) => {
  try {
    const backup = await createBackup();

    await logAction(req, {
      action: "create",
      entity: "User",
      entityName: `نسخة احتياطية: ${backup.filename}`,
      after: {
        filename: backup.filename,
        sizeMB: backup.sizeMB,
        created_at: getCairoTimestamp(),
      },
    });

    res.json({
      ...backup,
      createdAtEgypt: getCairoTimestamp(),
    });
  } catch (e) {
    console.error("❌ BACKUP CREATE ERROR:", e);
    res.status(500).json({ message: e.message });
  }
});

/* ============================================================
   GET /download/:filename — تنزيل نسخة
   - res.download() بيعمل streaming للملف، مفيش تحميل في RAM
   ============================================================ */
router.get("/download/:filename", protect, adminOnly, (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const filepath = path.join(BACKUP_DIR, filename);

    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ message: "النسخة غير موجودة" });
    }

    res.download(filepath);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   DELETE /:filename — حذف نسخة
   ============================================================ */
router.delete("/:filename", protect, adminOnly, async (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const result = deleteBackup(filename);

    await logAction(req, {
      action: "delete",
      entity: "User",
      entityName: `حذف نسخة احتياطية: ${filename}`,
      after: { deleted_at: getCairoTimestamp() },
    });

    res.json(result);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   POST /restore/:filename — استعادة من نسخة محفوظة
   ============================================================ */
router.post("/restore/:filename", protect, adminOnly, async (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const filepath = path.join(BACKUP_DIR, filename);

    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ message: "النسخة غير موجودة" });
    }

    const result = await restoreBackup(filepath);

    await logAction(req, {
      action: "update",
      entity: "User",
      entityName: `استعادة نسخة: ${filename}`,
      after: { restored_at: getCairoTimestamp() },
    });

    res.json({
      ...result,
      restoredAtEgypt: getCairoTimestamp(),
    });
  } catch (e) {
    console.error("❌ RESTORE ERROR:", e);
    res.status(500).json({ message: e.message });
  }
});

/* ============================================================
   POST /restore-upload — استعادة من ملف مرفوع
   - يدعم ملفات حتى 50GB
   - تنظيف الملف المؤقت في كل الحالات (نجاح/فشل)
   - timeout طويل جدًا (12 ساعة) — للرفع البطيء
   ============================================================ */
router.post(
  "/restore-upload",
  protect,
  adminOnly,
  /* -------- 1) رفع الملف -------- */
  (req, res, next) => {
    /* نزود timeout الطلب */
    req.setTimeout(12 * 60 * 60 * 1000); // 12 ساعة
    res.setTimeout(12 * 60 * 60 * 1000);

    upload.single("file")(req, res, (err) => {
      if (err) {
        console.error("❌ MULTER ERROR:", err.message);

        /* رسالة أوضح لو الحد اتعدّى */
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            message: `حجم الملف أكبر من الحد المسموح (${(
              MAX_UPLOAD_BYTES /
              1024 /
              1024 /
              1024
            ).toFixed(0)} GB)`,
          });
        }

        return res.status(400).json({ message: err.message });
      }
      next();
    });
  },
  /* -------- 2) معالجة الاستعادة -------- */
  async (req, res) => {
    let uploadedPath = req.file?.path;

    try {
      if (!req.file) {
        return res.status(400).json({ message: "ارفع ملف أولاً" });
      }

      console.log(
        `📂 [${getCairoTimestamp()}] استعادة من ملف مرفوع: ${
          req.file.originalname
        } (${(req.file.size / 1024 / 1024 / 1024).toFixed(2)} GB)`
      );

      const result = await restoreBackup(uploadedPath);

      /* حذف الملف المرفوع بعد النجاح */
      if (fs.existsSync(uploadedPath)) {
        try {
          await fs.promises.unlink(uploadedPath);
        } catch {}
      }

      await logAction(req, {
        action: "update",
        entity: "User",
        entityName: `استعادة من ملف مرفوع: ${req.file.originalname}`,
        after: {
          sizeMB: (req.file.size / 1024 / 1024).toFixed(2),
          restored_at: getCairoTimestamp(),
        },
      });

      res.json({
        success: true,
        message: "تم الاستعادة بنجاح",
        filename: req.file.originalname,
        restoredAtEgypt: getCairoTimestamp(),
        ...result,
      });
    } catch (e) {
      /* تنظيف في حالة الفشل */
      if (uploadedPath && fs.existsSync(uploadedPath)) {
        try {
          await fs.promises.unlink(uploadedPath);
        } catch {}
      }
      console.error("❌ RESTORE UPLOAD ERROR:", e);
      res.status(500).json({ message: e.message });
    }
  }
);

/* ============================================================
   POST /clear-all — حذف جميع البيانات
   ============================================================ */
router.post("/clear-all", protect, adminOnly, async (req, res) => {
  try {
    const { confirm } = req.body;
    if (confirm !== "DELETE_ALL_DATA") {
      return res.status(400).json({ message: "أرسل تأكيد: DELETE_ALL_DATA" });
    }

    const result = await clearAllData();

    await logAction(req, {
      action: "delete",
      entity: "User",
      entityName: "🗑️ حذف جميع البيانات",
      after: {
        safetyBackup: result.safetyBackup,
        cleared_at: getCairoTimestamp(),
      },
    });

    res.json({
      ...result,
      clearedAtEgypt: getCairoTimestamp(),
    });
  } catch (e) {
    console.error("❌ CLEAR ALL ERROR:", e);
    res.status(500).json({ message: e.message });
  }
});

export default router;