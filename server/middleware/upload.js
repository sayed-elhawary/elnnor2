import multer from "multer";
import fs from "fs";
import path from "path";
import Case from "../models/Case.js";
import Visit from "../models/Visit.js"; // 🆕 لجلب nationalId من الكشف

/* ============================================================
   ✅ حماية من path traversal
   ============================================================ */
function safeId(value) {
  if (!value) return "";
  return String(value)
    .trim()
    .replace(/[^\w\-]/g, "");
}

/* ============================================================
   إنشاء storage ديناميكي
   ============================================================ */
function makeDynamicStorage(folderBuilder) {
  const ROOT = path.join(process.cwd(), "uploads");

  return multer.diskStorage({
    destination: async (req, file, cb) => {
      try {
        console.log("\n=== 🔍 MULTER DESTINATION ===");
        console.log("URL:", req.originalUrl);
        console.log("Method:", req.method);
        console.log("req.params:", req.params);
        console.log("req.body:", req.body);
        console.log("file.fieldname:", file.fieldname);
        console.log("file.originalname:", file.originalname);
        console.log("file.mimetype:", file.mimetype);

        let { folder, id } = folderBuilder(req);
        console.log("folderBuilder → folder:", folder, "| id:", id);

        /* ============================================================
           💸 المصروفات + 📋 إذون الصرف:
           لو id هو _id بتاع حالة → نجيب nationalId
           عشان الفولدر يبقى باسم رقم البطاقة
           ============================================================ */
        if (
          (folder === "expenses" || folder === "batches") &&
          id &&
          id !== "general"
        ) {
          try {
            const c = await Case.findById(id).select("nationalId").lean();
            if (c?.nationalId) {
              id = safeId(c.nationalId);
              console.log(`✅ [${folder}] Got nationalId from DB:`, id);
            } else {
              console.log(
                `⚠️ [${folder}] Case found but nationalId empty — fallback to caseId`
              );
            }
          } catch (dbErr) {
            console.error(
              `❌ [${folder}] DB lookup failed:`,
              dbErr.message
            );
          }
        }

        /* ============================================================
           💊 صور الروشتة:
           لو id هو _id الكشف → نجيب nationalId بتاع المريض
           عشان الفولدر يبقى باسم رقم البطاقة (زي الحالات)
           ============================================================ */
        if (folder === "prescriptions" && id && id !== "general") {
          try {
            const visit = await Visit.findById(id)
              .populate("patient", "nationalId")
              .select("patient")
              .lean();

            if (visit?.patient?.nationalId) {
              id = safeId(visit.patient.nationalId);
              console.log(
                `✅ [prescriptions] Got patient nationalId:`,
                id
              );
            } else {
              console.log(
                `⚠️ [prescriptions] Visit found but patient.nationalId missing — fallback to visitId`
              );
            }
          } catch (dbErr) {
            console.error(
              `❌ [prescriptions] DB lookup failed:`,
              dbErr.message
            );
          }
        }

        /* 🔽 لو nationalId مش موجود، جرّب تجيبه من DB
           عن طريق req.params.id (لو موجود) — للحالات */
        if (!id && req.params?.id && folder === "cases") {
          try {
            const c = await Case.findById(req.params.id)
              .select("nationalId")
              .lean();
            if (c?.nationalId) {
              id = safeId(c.nationalId);
              console.log("✅ Got nationalId from DB:", id);
            } else {
              console.log("⚠️ Case found but nationalId empty");
            }
          } catch (dbErr) {
            console.error("❌ DB lookup failed:", dbErr.message);
          }
        }

        if (!id) {
          console.log("❌ id is empty → cannot build folder");
          return cb(new Error("معرف الحالة مطلوب لإنشاء المجلد"), "");
        }

        const dir = path.join(ROOT, folder, id);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
          console.log("📁 Created dir:", dir);
        }
        console.log("✅ Saving to:", dir);
        cb(null, dir);
      } catch (err) {
        console.error("❌ Destination error:", err);
        cb(err, "");
      }
    },

    filename: (req, file, cb) => {
      const timestamp = Date.now();
      const rand = Math.round(Math.random() * 1e6);
      const ext = path.extname(file.originalname).toLowerCase();
      const name = `${timestamp}_${rand}${ext}`;
      console.log("📄 Saving file as:", name);
      cb(null, name);
    },
  });
}

/* ============================================================
   fileFilter
   ============================================================ */
const imageOrPdfFilter = (req, file, cb) => {
  const allowed = /jpeg|jpg|png|webp|gif|pdf/i;
  const ok = allowed.test(file.mimetype);
  if (!ok) {
    console.log("❌ File rejected by filter:", file.mimetype);
  }
  cb(ok ? null : new Error("نوع الملف غير مدعوم — صور أو PDF فقط"), ok);
};

/* فلتر أوسع للمصروفات (صور + PDF + مستندات Office) */
const expenseFileFilter = (req, file, cb) => {
  const allowedMime =
    /jpeg|jpg|png|webp|gif|pdf|msword|vnd\.openxmlformats-officedocument|vnd\.ms-excel/i;
  const allowedExt = /\.(jpe?g|png|webp|gif|pdf|docx?|xlsx?)$/i;
  const ok =
    allowedMime.test(file.mimetype) &&
    allowedExt.test(file.originalname);
  if (!ok) console.log("❌ File rejected by expenseFilter:", file.mimetype);
  cb(ok ? null : new Error("نوع الملف غير مدعوم — صور/PDF/Word/Excel فقط"), ok);
};

/* ============================================================
   🏥 مريض العيادة — صورة البطاقة فقط (اختياري)
   - يحفظ في: uploads/clinic/<nationalId>/
   - الحقل: idCardImage (ملف واحد)
   ============================================================ */
export const uploadClinicPatient = multer({
  storage: makeDynamicStorage((req) => ({
    folder: "clinic",
    id: safeId(req.body.nationalId || req.params.nationalId),
  })),
  fileFilter: imageOrPdfFilter,
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 1,
  },
}).single("idCardImage");

/* ============================================================
   👤 الحالة (Case)
   ============================================================ */
export const uploadCase = multer({
  storage: makeDynamicStorage((req) => ({
    folder: "cases",
    id: safeId(req.body.nationalId || req.params.nationalId),
  })),
  fileFilter: imageOrPdfFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 11,
  },
}).fields([
  { name: "idCardImage", maxCount: 1 },
  { name: "otherFiles", maxCount: 10 },
]);

/* ============================================================
   💸 المصروفات — مرفقات (صور/فواتير/ملفات)
   ============================================================ */
export const uploadExpense = multer({
  storage: makeDynamicStorage((req) => {
    const caseId = safeId(req.body?.case);
    return {
      folder: "expenses",
      id: caseId || "general",
    };
  }),
  fileFilter: expenseFileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10,
  },
}).array("attachments", 10);

/* ============================================================
   📋 مرفقات إذون الصرف
   ============================================================ */
export const uploadBatchAttachment = multer({
  storage: makeDynamicStorage((req) => {
    const caseId = safeId(
      req.body?.case || req.body?.beneficiary || req.body?.beneficiaryId
    );
    return {
      folder: "batches",
      id: caseId || "general",
    };
  }),
  fileFilter: expenseFileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10,
  },
}).array("attachments", 10);

/* ============================================================
   💊 صور الروشتة (متعدد — حتى 10 صور)
   - يحفظ في: uploads/prescriptions/<patient.nationalId>/
     🔑 الفولدر دلوقتي باسم رقم بطاقة المريض (مش _id الكشف)
   - الحقل: prescriptionImages (array) — لازم يكون جمع + s
   - الـ frontend يبعت `visitId` من req.params (id) أو من body
   ============================================================ */
export const uploadPrescriptionImages = multer({
  storage: makeDynamicStorage((req) => {
    const visitId = safeId(req.params?.id || req.body?.visitId);
    return {
      folder: "prescriptions",
      id: visitId || "general",
    };
  }),
  fileFilter: imageOrPdfFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB لكل صورة
    files: 10,                 // 10 صور كحد أقصى
  },
}).array("prescriptionImages", 10);

/* ============================================================
   📁 المسارات
   ============================================================ */
export const UPLOAD_ROOT = path.join(process.cwd(), "uploads");
export const CASES_ROOT = path.join(UPLOAD_ROOT, "cases");
export const CLINIC_ROOT = path.join(UPLOAD_ROOT, "clinic");
export const EXPENSES_ROOT = path.join(UPLOAD_ROOT, "expenses");
export const BATCHES_ROOT = path.join(UPLOAD_ROOT, "batches");
export const PRESCRIPTIONS_ROOT = path.join(UPLOAD_ROOT, "prescriptions");

[CASES_ROOT, CLINIC_ROOT, EXPENSES_ROOT, BATCHES_ROOT, PRESCRIPTIONS_ROOT].forEach(
  (dir) => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
);

/* ============================================================
   🧹 helpers للحذف
   ============================================================ */
export function deleteCaseFolder(nationalId) {
  const safe = safeId(nationalId);
  if (!safe) return;
  const dir = path.join(CASES_ROOT, safe);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function deleteClinicPatientFolder(nationalId) {
  const safe = safeId(nationalId);
  if (!safe) return;
  const dir = path.join(CLINIC_ROOT, safe);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function deleteExpenseFolder(folderKey) {
  const safe = safeId(folderKey);
  if (!safe) return;
  const dir = path.join(EXPENSES_ROOT, safe);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function deleteBatchFolder(folderKey) {
  const safe = safeId(folderKey);
  if (!safe) return;
  const dir = path.join(BATCHES_ROOT, safe);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

export function deletePrescriptionFolder(nationalId) {
  const safe = safeId(nationalId);
  if (!safe) return;
  const dir = path.join(PRESCRIPTIONS_ROOT, safe);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

/* حذف صورة واحدة من الديسك */
export function deletePrescriptionImage(imagePath) {
  if (!imagePath) return;
  try {
    // imagePath ممكن يكون "/uploads/prescriptions/<nationalId>/yyy.jpg"
    const relative = imagePath.replace(/^\/?uploads\//, "");
    const fullPath = path.join(UPLOAD_ROOT, relative);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      console.log("🗑️ Deleted image:", fullPath);
    }
  } catch (err) {
    console.error("❌ Failed to delete image:", err.message);
  }
}