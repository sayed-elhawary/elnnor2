import express from "express";
import path from "path";
import fs from "fs";
import Case from "../models/Case.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { uploadCase } from "../middleware/upload.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============================================================
   helper: تحويل children من FormData (JSON string) → array
   ✅ النسخة المحسّنة: بترمي إيرور واضح بدل ما تشيل الصفوف بصمت
   ============================================================ */
function parseChildren(raw) {
  if (raw === undefined || raw === null || raw === "") return [];

  let arr;
  try {
    arr = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch (e) {
    throw new Error(`بيانات الأولاد غير صحيحة (JSON): ${e.message}`);
  }

  if (!Array.isArray(arr)) {
    throw new Error("بيانات الأولاد لازم تكون مصفوفة");
  }

  return arr.map((c, idx) => {
    if (!c || typeof c !== "object") {
      throw new Error(`الابن رقم ${idx + 1}: بيانات غير صحيحة`);
    }

    const name = String(c.name || "").trim();
    const nationalId = String(c.nationalId || "").replace(/\D/g, "");
    const birthRaw = c.birthDate;

    if (!name) throw new Error(`الابن رقم ${idx + 1}: الاسم مطلوب`);
    if (!nationalId) throw new Error(`الابن رقم ${idx + 1}: الرقم القومي مطلوب`);
    if (nationalId.length !== 14)
      throw new Error(`الابن رقم ${idx + 1}: الرقم القومي لازم 14 رقم`);
    if (!birthRaw) throw new Error(`الابن رقم ${idx + 1}: تاريخ الميلاد مطلوب`);

    const birthDate = new Date(birthRaw);
    if (isNaN(birthDate.getTime()))
      throw new Error(`الابن رقم ${idx + 1}: تاريخ الميلاد غير صحيح`);

    return {
      name,
      nationalId,
      birthDate,
      gender: c.gender === "female" ? "female" : "male",
    };
  });
}

/* helper: التحقق من تطابق childrenCount مع عدد children */
function validateChildren(childrenCount, children) {
  const count = Number(childrenCount) || 0;
  if (count > 0 && children.length !== count) {
    return `عدد الأولاد (${count}) لا يطابق عدد البيانات المدخلة (${children.length})`;
  }
  return "";
}

/* ============ إنشاء حالة ============ */
router.post("/", protect, requirePermission("cases.edit"), (req, res) => {
  uploadCase(req, res, async (err) => {
    if (err) return res.status(400).json({ message: err.message });

    try {
      const {
        name,
        address,
        phone,
        nationalId,
        area,
        gender,
        maritalStatus,
        spouseName,
        spouseNationalId,
        childrenCount,
        village,
        needLevel,
        inClinic,
        children: childrenRaw,
      } = req.body;

      /* 🆕 log للتشخيص */
      console.log("📥 [POST /cases] childrenRaw:", childrenRaw);
      console.log("📥 [POST /cases] childrenCount:", childrenCount);

      if (!name || !phone || !nationalId) {
        return res
          .status(400)
          .json({ message: "الاسم والتليفون ورقم البطاقة مطلوبين" });
      }

      /* الزوج/الزوجة: لو متزوج → الاسم والرقم القومي إجباري */
      if (maritalStatus === "married") {
        if (!spouseName || !String(spouseName).trim()) {
          return res.status(400).json({ message: "اسم الزوج/الزوجة مطلوب" });
        }
        const spouseNat = String(spouseNationalId || "").replace(/\D/g, "");
        if (!spouseNat) {
          return res
            .status(400)
            .json({ message: "الرقم القومي للزوج/الزوجة مطلوب" });
        }
        if (spouseNat.length !== 14) {
          return res
            .status(400)
            .json({ message: "الرقم القومي للزوج/الزوجة لازم 14 رقم" });
        }
      }

      const exists = await Case.findOne({ nationalId });
      if (exists)
        return res.status(400).json({ message: "رقم البطاقة مسجل بالفعل" });

      /* 🆕 معالجة بيانات الأولاد — بترمي إيرور واضح لو فيه مشكلة */
      let children = [];
      try {
        children = parseChildren(childrenRaw);
      } catch (parseErr) {
        return res.status(400).json({ message: parseErr.message });
      }

      const childrenErr = validateChildren(childrenCount, children);
      if (childrenErr) return res.status(400).json({ message: childrenErr });

      /* تأكد من عدم تكرار الرقم القومي للابن */
      const childNatIds = children.map((c) => c.nationalId);
      if (new Set(childNatIds).size !== childNatIds.length) {
        return res
          .status(400)
          .json({ message: "فيه تكرار في أرقام البطاقة للأولاد" });
      }

      const folderPath = path.join("uploads", "cases", nationalId);

      const idCardImage = req.files?.idCardImage?.[0]
        ? `/${folderPath}/${req.files.idCardImage[0].filename}`.replace(
            /\\/g,
            "/"
          )
        : "";

      const otherFiles = (req.files?.otherFiles || []).map(
        (f) => `/${folderPath}/${f.filename}`.replace(/\\/g, "/")
      );

      const isInClinic =
        inClinic === true ||
        inClinic === "true" ||
        inClinic === "1" ||
        inClinic === 1;

      const newCase = await Case.create({
        name,
        address,
        phone,
        nationalId,
        gender,
        maritalStatus,
        spouseName: spouseName || "",
        spouseNationalId:
          maritalStatus === "married"
            ? String(spouseNationalId || "").replace(/\D/g, "")
            : "",
        childrenCount: Number(childrenCount) || 0,
        children,
        village,
        needLevel: needLevel || "medium",
        area: area || null,
        inClinic: isInClinic,
        clinicRegisteredAt: isInClinic ? new Date() : null,
        idCardImage,
        otherFiles,
        folderPath,
        createdBy: req.user.id,
      });

      /* 🆕 log بعد الحفظ */
      console.log("💾 [POST /cases] saved children:", newCase.children);

      await logAction(req, {
        action: "create",
        entity: "Case",
        entityId: newCase._id,
        entityName: newCase.name,
        after: {
          name,
          phone,
          nationalId,
          address,
          spouseName: newCase.spouseName,
          spouseNationalId: newCase.spouseNationalId,
          maritalStatus: newCase.maritalStatus,
          childrenCount: newCase.childrenCount,
          children: newCase.children.map((c) => ({
            name: c.name,
            nationalId: c.nationalId,
            birthDate: c.birthDate,
            gender: c.gender,
          })),
          area: area || null,
          needLevel: newCase.needLevel,
          inClinic: newCase.inClinic,
        },
      });

      res.json(newCase);
    } catch (e) {
      if (e.code === 11000)
        return res.status(400).json({ message: "رقم البطاقة مسجل بالفعل" });
      res.status(400).json({ message: e.message });
    }
  });
});

/* ============================================================
   كل الحالات — مع بحث + فلاتر
   ============================================================ */
router.get("/", protect, requirePermission("cases.view"), async (req, res) => {
  try {
    const {
      area,
      needLevel,
      inClinic,
      q,
      village,
      maritalStatus,
      childrenCount,
      childrenMin,
      childrenMax,
    } = req.query;

    const filter = {};

    if (area) filter.area = area;
    if (needLevel) filter.needLevel = needLevel;
    if (village) filter.village = village;

    /* ---------- فلتر الحالة الاجتماعية (متعدد) ---------- */
    if (maritalStatus) {
      const statuses = String(maritalStatus)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (statuses.length === 1) {
        filter.maritalStatus = statuses[0];
      } else if (statuses.length > 1) {
        filter.maritalStatus = { $in: statuses };
      }
    }

    /* ---------- فلتر عدد الأبناء ---------- */
    if (childrenMin !== undefined || childrenMax !== undefined) {
      const range = {};
      if (childrenMin !== undefined && childrenMin !== "")
        range.$gte = Number(childrenMin);
      if (childrenMax !== undefined && childrenMax !== "")
        range.$lte = Number(childrenMax);
      if (Object.keys(range).length) {
        filter.childrenCount = range;
      }
    } else if (childrenCount !== undefined && childrenCount !== "") {
      const raw = String(childrenCount);
      const tokens = raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const exactValues = [];
      let plusThreshold = null;

      tokens.forEach((t) => {
        if (t.endsWith("+")) {
          const n = Number(t.replace("+", ""));
          if (!Number.isNaN(n)) {
            plusThreshold =
              plusThreshold === null ? n : Math.min(plusThreshold, n);
          }
        } else {
          const n = Number(t);
          if (!Number.isNaN(n)) exactValues.push(n);
        }
      });

      if (plusThreshold !== null && exactValues.length > 0) {
        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [
            { childrenCount: { $in: exactValues } },
            { childrenCount: { $gte: plusThreshold } },
          ],
        });
      } else if (plusThreshold !== null) {
        filter.childrenCount = { $gte: plusThreshold };
      } else if (exactValues.length === 1) {
        filter.childrenCount = exactValues[0];
      } else if (exactValues.length > 1) {
        filter.childrenCount = { $in: exactValues };
      }
    }

    /* ---------- فلتر العيادة ---------- */
    if (inClinic === "true" || inClinic === "1") {
      filter.inClinic = true;
    } else if (inClinic === "false" || inClinic === "0") {
      filter.inClinic = false;
    }

    /* ---------- البحث النصي ---------- */
    if (q && q.trim()) {
      const search = q.trim();
      const searchOr = [
        { name: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
        { nationalId: { $regex: search, $options: "i" } },
        { spouseName: { $regex: search, $options: "i" } },
        { spouseNationalId: { $regex: search, $options: "i" } },
        { "children.name": { $regex: search, $options: "i" } },
        { "children.nationalId": { $regex: search, $options: "i" } },
      ];
      if (filter.$and) {
        filter.$and.push({ $or: searchOr });
      } else {
        filter.$or = searchOr;
      }
    }

    const cases = await Case.find(filter)
      .populate("area", "name")
      .sort({ createdAt: -1 });

    /* 🆕 log للتشخيص */
    console.log(
      `📤 [GET /cases] رجعت ${cases.length} حالة — أول حالة children:`,
      cases[0]?.children?.length || 0
    );

    res.json(cases);
  } catch (e) {
    console.error("❌ [GET /cases] error:", e);
    res.status(400).json({ message: e.message });
  }
});

/* ============ حالة واحدة ============ */
router.get("/:id", protect, requirePermission("cases.view"), async (req, res) => {
  try {
    const c = await Case.findById(req.params.id).populate("area", "name");
    if (!c) return res.status(404).json({ message: "الحالة غير موجودة" });

    /* 🆕 log للتشخيص */
    console.log(
      `📤 [GET /cases/${req.params.id}] children في الحالة:`,
      c.children
    );

    res.json(c);
  } catch (e) {
    console.error("❌ [GET /cases/:id] error:", e);
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعديل البيانات الأساسية ============ */
router.put("/:id", protect, requirePermission("cases.edit"), (req, res) => {
  uploadCase(req, res, async (err) => {
    if (err) return res.status(400).json({ message: err.message });

    try {
      const {
        name,
        address,
        phone,
        nationalId,
        area,
        needLevel,
        inClinic,
        village,
        gender,
        maritalStatus,
        spouseName,
        spouseNationalId,
        childrenCount,
        children: childrenRaw,
      } = req.body;

      /* 🆕 log للتشخيص */
      console.log(`📥 [PUT /cases/${req.params.id}] childrenRaw:`, childrenRaw);

      const c = await Case.findById(req.params.id);
      if (!c) return res.status(404).json({ message: "الحالة غير موجودة" });

      const before = {
        name: c.name,
        phone: c.phone,
        address: c.address,
        nationalId: c.nationalId,
        area: c.area,
        needLevel: c.needLevel,
        inClinic: c.inClinic,
        village: c.village,
        gender: c.gender,
        maritalStatus: c.maritalStatus,
        spouseName: c.spouseName,
        spouseNationalId: c.spouseNationalId,
        childrenCount: c.childrenCount,
        children: c.children,
      };

      /* لو رقم البطاقة اتغير → ننقل المجلد */
      if (nationalId && nationalId !== c.nationalId) {
        const dup = await Case.findOne({ nationalId });
        if (dup)
          return res
            .status(400)
            .json({ message: "رقم البطاقة مستخدم لحالة أخرى" });

        const oldDir = path.join(process.cwd(), "uploads", "cases", c.nationalId);
        const newDir = path.join(process.cwd(), "uploads", "cases", nationalId);

        if (fs.existsSync(oldDir)) {
          if (!fs.existsSync(newDir)) fs.mkdirSync(newDir, { recursive: true });
          fs.readdirSync(oldDir).forEach((f) => {
            fs.renameSync(path.join(oldDir, f), path.join(newDir, f));
          });
          try {
            fs.rmdirSync(oldDir);
          } catch {}
        }

        const replacePath = (p) =>
          p ? p.replace(`/cases/${c.nationalId}/`, `/cases/${nationalId}/`) : p;
        c.idCardImage = replacePath(c.idCardImage);
        c.otherFiles = c.otherFiles.map(replacePath);
        c.folderPath = path.join("uploads", "cases", nationalId);
        c.nationalId = nationalId;
      }

      /* باقي الحقول */
      if (name !== undefined) c.name = name;
      if (address !== undefined) c.address = address;
      if (phone !== undefined) c.phone = phone;
      if (village !== undefined) c.village = village;
      if (gender !== undefined) c.gender = gender;
      if (maritalStatus !== undefined) c.maritalStatus = maritalStatus;
      if (area !== undefined) c.area = area || null;
      if (needLevel !== undefined) c.needLevel = needLevel;

      /* الزوج/الزوجة */
      if (spouseName !== undefined) c.spouseName = spouseName;
      if (spouseNationalId !== undefined)
        c.spouseNationalId = String(spouseNationalId || "").replace(/\D/g, "");

      /* تحقق: لو الحالة متزوج → الاسم والرقم القومي إجباري */
      if (c.maritalStatus === "married") {
        if (!c.spouseName || !c.spouseName.trim()) {
          return res.status(400).json({ message: "اسم الزوج/الزوجة مطلوب" });
        }
        if (!c.spouseNationalId) {
          return res
            .status(400)
            .json({ message: "الرقم القومي للزوج/الزوجة مطلوب" });
        }
        if (c.spouseNationalId.length !== 14) {
          return res
            .status(400)
            .json({ message: "الرقم القومي للزوج/الزوجة لازم 14 رقم" });
        }
      } else {
        c.spouseName = "";
        c.spouseNationalId = "";
      }

      /* 🆕 تعديل الأولاد */
      if (childrenRaw !== undefined) {
        let children = [];
        try {
          children = parseChildren(childrenRaw);
        } catch (parseErr) {
          return res.status(400).json({ message: parseErr.message });
        }

        const newCount =
          childrenCount !== undefined ? Number(childrenCount) : c.childrenCount;
        const childrenErr = validateChildren(newCount, children);
        if (childrenErr) return res.status(400).json({ message: childrenErr });

        const childNatIds = children.map((x) => x.nationalId);
        if (new Set(childNatIds).size !== childNatIds.length) {
          return res
            .status(400)
            .json({ message: "فيه تكرار في أرقام البطاقة للأولاد" });
        }

        c.children = children;
        c.childrenCount = Number(newCount) || 0;

        /* 🆕 log بعد التعديل */
        console.log(`💾 [PUT /cases/${req.params.id}] new children:`, c.children);
      } else if (childrenCount !== undefined) {
        c.childrenCount = Number(childrenCount) || 0;
        if (c.childrenCount === 0) c.children = [];
        else if (c.children.length !== c.childrenCount) {
          return res.status(400).json({
            message: `عدد الأولاد (${c.childrenCount}) لا يطابق عدد البيانات المسجلة (${c.children.length})`,
          });
        }
      }

      /* تعديل حالة العيادة */
      if (inClinic !== undefined) {
        const newValue =
          inClinic === true || inClinic === "true" || inClinic === "1";
        c.inClinic = newValue;
        if (newValue && !c.clinicRegisteredAt) {
          c.clinicRegisteredAt = new Date();
        }
      }

      /* تعديل الصورة والملفات */
      const folderPath = path
        .join("uploads", "cases", c.nationalId)
        .replace(/\\/g, "/");

      if (req.files?.idCardImage?.[0]) {
        if (c.idCardImage) {
          const old = path.join(process.cwd(), c.idCardImage);
          if (fs.existsSync(old)) fs.unlinkSync(old);
        }
        c.idCardImage = `/${folderPath}/${req.files.idCardImage[0].filename}`;
      }

      if (req.files?.otherFiles?.length) {
        const newFiles = req.files.otherFiles.map(
          (f) => `/${folderPath}/${f.filename}`
        );
        c.otherFiles.push(...newFiles);
      }

      await c.save();

      const populated = await c.populate("area", "name");

      await logAction(req, {
        action: "update",
        entity: "Case",
        entityId: c._id,
        entityName: c.name,
        before,
        after: {
          name: c.name,
          phone: c.phone,
          address: c.address,
          nationalId: c.nationalId,
          area: populated.area?.name || null,
          needLevel: c.needLevel,
          inClinic: c.inClinic,
          village: c.village,
          gender: c.gender,
          maritalStatus: c.maritalStatus,
          spouseName: c.spouseName,
          spouseNationalId: c.spouseNationalId,
          childrenCount: c.childrenCount,
          children: c.children.map((x) => ({
            name: x.name,
            nationalId: x.nationalId,
            birthDate: x.birthDate,
            gender: x.gender,
          })),
        },
      });

      res.json(populated);
    } catch (e) {
      if (e.code === 11000)
        return res.status(400).json({ message: "رقم البطاقة مسجل بالفعل" });
      res.status(400).json({ message: e.message });
    }
  });
});

/* ============ إضافة ملفات جديدة ============ */
router.post("/:id/files", protect, requirePermission("cases.edit"), (req, res) => {
  uploadCase(req, res, async (err) => {
    if (err) return res.status(400).json({ message: err.message });

    try {
      const c = await Case.findById(req.params.id);
      if (!c) return res.status(404).json({ message: "الحالة غير موجودة" });

      const folderPath = path
        .join("uploads", "cases", c.nationalId)
        .replace(/\\/g, "/");

      const addedFiles = [];

      if (req.files?.idCardImage?.[0]) {
        if (c.idCardImage) {
          const old = path.join(process.cwd(), c.idCardImage);
          if (fs.existsSync(old)) fs.unlinkSync(old);
        }
        c.idCardImage = `/${folderPath}/${req.files.idCardImage[0].filename}`;
        addedFiles.push("صورة بطاقة جديدة");
      }

      if (req.files?.otherFiles?.length) {
        const newFiles = req.files.otherFiles.map(
          (f) => `/${folderPath}/${f.filename}`
        );
        c.otherFiles.push(...newFiles);
        addedFiles.push(`${newFiles.length} ملف إضافي`);
      }

      await c.save();

      await logAction(req, {
        action: "update",
        entity: "Case",
        entityId: c._id,
        entityName: c.name,
        after: { addedFiles, totalFiles: c.otherFiles.length },
      });

      res.json(c);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  });
});

/* ============ حذف ملف معين ============ */
router.delete("/:id/files/:filename", protect, requirePermission("cases.edit"), async (req, res) => {
  try {
    const c = await Case.findById(req.params.id);
    if (!c) return res.status(404).json({ message: "الحالة غير موجودة" });

    const { filename } = req.params;
    const idx = c.otherFiles.findIndex((f) => f.endsWith(`/${filename}`));
    if (idx === -1) return res.status(404).json({ message: "الملف غير موجود" });

    const full = path.join(process.cwd(), c.otherFiles[idx]);
    if (fs.existsSync(full)) fs.unlinkSync(full);

    c.otherFiles.splice(idx, 1);
    await c.save();

    await logAction(req, {
      action: "delete",
      entity: "Case",
      entityId: c._id,
      entityName: c.name,
      before: { deletedFile: filename, remainingFiles: c.otherFiles.length },
    });

    res.json(c);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ حذف الحالة بالكامل ============ */
router.delete("/:id", protect, requirePermission("cases.delete"), async (req, res) => {
  try {
    const c = await Case.findById(req.params.id);
    if (!c) return res.status(404).json({ message: "الحالة غير موجودة" });

    const before = {
      name: c.name,
      phone: c.phone,
      nationalId: c.nationalId,
      address: c.address,
      area: c.area,
      needLevel: c.needLevel,
      inClinic: c.inClinic,
      spouseName: c.spouseName,
      spouseNationalId: c.spouseNationalId,
      maritalStatus: c.maritalStatus,
      childrenCount: c.childrenCount,
      children: c.children,
    };

    const dir = path.join(process.cwd(), "uploads", "cases", c.nationalId);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });

    await c.deleteOne();

    await logAction(req, {
      action: "delete",
      entity: "Case",
      entityId: c._id,
      entityName: before.name,
      before,
    });

    res.json({ message: "تم حذف الحالة" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;