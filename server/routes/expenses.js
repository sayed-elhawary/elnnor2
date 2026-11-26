import express from "express";
import mongoose from "mongoose";
import path from "path";
import fs from "fs";
import Expense from "../models/Expense.js";
import Case from "../models/Case.js";
import Box from "../models/Box.js";
import Donation from "../models/Donation.js";
import Transfer from "../models/Transfer.js";
import BatchDistribution from "../models/BatchDistribution.js";
import MedicalService from "../models/MedicalService.js";
import Visit from "../models/Visit.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { uploadExpense } from "../middleware/upload.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============================================================
   حساب رصيد الخزنة الشامل
   ============================================================ */
async function getBoxBalance(boxId) {
  const box = await Box.findById(boxId);
  if (!box) return null;

  const [d, out, inn, batch, services, prescriptions, expenses] =
    await Promise.all([
      Donation.aggregate([
        { $match: { box: new mongoose.Types.ObjectId(boxId) } },
        { $group: { _id: null, t: { $sum: "$amount" } } },
      ]),
      Transfer.aggregate([
        { $match: { fromBox: new mongoose.Types.ObjectId(boxId) } },
        { $group: { _id: null, t: { $sum: "$amount" } } },
      ]),
      Transfer.aggregate([
        { $match: { toBox: new mongoose.Types.ObjectId(boxId) } },
        { $group: { _id: null, t: { $sum: "$amount" } } },
      ]),
      BatchDistribution.aggregate([
        { $match: { box: new mongoose.Types.ObjectId(boxId) } },
        { $group: { _id: null, t: { $sum: "$totalValue" } } },
      ]),
      MedicalService.aggregate([
        { $match: { box: new mongoose.Types.ObjectId(boxId) } },
        { $group: { _id: null, t: { $sum: "$cost" } } },
      ]),
      Visit.aggregate([
        {
          $match: {
            prescriptionBox: new mongoose.Types.ObjectId(boxId),
            prescriptionStatus: "dispensed",
          },
        },
        { $group: { _id: null, t: { $sum: "$prescriptionCost" } } },
      ]),
      Expense.aggregate([
        { $match: { box: new mongoose.Types.ObjectId(boxId) } },
        { $group: { _id: null, t: { $sum: "$amount" } } },
      ]),
    ]);

  const donations = d[0]?.t || 0;
  const transfersOut = out[0]?.t || 0;
  const transfersIn = inn[0]?.t || 0;
  const batchesOut = batch[0]?.t || 0;
  const medicalServicesOut = services[0]?.t || 0;
  const prescriptionsOut = prescriptions[0]?.t || 0;
  const expensesOut = expenses[0]?.t || 0;

  return {
    currentBalance:
      box.openingBalance +
      donations +
      transfersIn -
      transfersOut -
      batchesOut -
      medicalServicesOut -
      prescriptionsOut -
      expensesOut,
    expensesOut,
  };
}

/* ============================================================
   إضافة مصروف
   ============================================================ */
router.post(
  "/",
  protect,
  requirePermission("boxes.edit"),
  (req, res) => {
    uploadExpense(req, res, async (err) => {
      if (err) return res.status(400).json({ message: err.message });

      try {
        const {
          box,
          amount,
          description,
          category,
          case: caseId,
          date,
          notes,
        } = req.body;

        if (!box) return res.status(400).json({ message: "اختر الخزنة" });
        if (!amount || Number(amount) <= 0)
          return res.status(400).json({ message: "المبلغ غير صحيح" });
        if (!description || !description.trim())
          return res.status(400).json({ message: "الوصف مطلوب" });

        /* لو مربوط بحالة — نتأكد إنها موجودة */
        let caseDoc = null;
        if (caseId) {
          caseDoc = await Case.findById(caseId).select(
            "name nationalId phone village"
          );
          if (!caseDoc)
            return res.status(404).json({ message: "الحالة غير موجودة" });
        }

        /* التأكد من كفاية رصيد الخزنة */
        const balance = await getBoxBalance(box);
        if (!balance)
          return res.status(404).json({ message: "الخزنة غير موجودة" });
        if (Number(amount) > balance.currentBalance)
          return res.status(400).json({
            message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance.toLocaleString()} ج`,
          });

        /* تجهيز مسار المرفقات — فولدر باسم رقم البطاقة */
        const folderKey = caseDoc
          ? String(caseDoc.nationalId || caseId)
          : "general";
        const folderPath = path
          .join("uploads", "expenses", folderKey)
          .replace(/\\/g, "/");

        const attachments = (req.files || []).map(
          (f) => `/${folderPath}/${f.filename}`
        );

        const expense = await Expense.create({
          box,
          amount: Number(amount),
          description: description.trim(),
          category: category || "general",
          case: caseId || null,
          date: date ? new Date(date) : new Date(),
          notes: notes || "",
          attachments,
          createdBy: req.user.id,
        });

        /* ✅ الإصلاح: نستخدم findById عشان نقدر نعمل populate متسلسل */
        const populated = await Expense.findById(expense._id)
          .populate("box", "name")
          .populate("case", "name phone nationalId village");

        await logAction(req, {
          action: "create",
          entity: "Expense",
          entityId: expense._id,
          entityName: caseDoc
            ? `صرف على حالة ${caseDoc.name} — ${expense.amount.toLocaleString()} ج`
            : `مصروف ${expense.amount.toLocaleString()} ج — ${expense.description}`,
          after: {
            box: populated?.box?.name,
            case: caseDoc?.name || null,
            amount: expense.amount,
            description: expense.description,
            category: expense.category,
            attachmentsCount: attachments.length,
            folderKey,
          },
        });

        res.json(populated);
      } catch (e) {
        console.error("❌ EXPENSE ERROR:", e);
        res.status(400).json({ message: e.message });
      }
    });
  }
);

/* ============================================================
   كل المصروفات (مع فلترة)
   ============================================================ */
router.get("/", protect, requirePermission("boxes.view"), async (req, res) => {
  try {
    const { from, to, box, category, case: caseId, type } = req.query;

    const filter = {};
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(new Date(to).setHours(23, 59, 59));
    }
    if (box) filter.box = box;
    if (category) filter.category = category;
    if (caseId) filter.case = caseId;

    if (type === "general") filter.case = null;
    else if (type === "case") filter.case = { $ne: null };

    const list = await Expense.find(filter)
      .populate("box", "name")
      .populate("case", "name phone nationalId village")
      .populate("createdBy", "username")
      .sort({ date: -1 })
      .limit(300);

    const total = list.reduce((s, e) => s + e.amount, 0);

    res.json({ expenses: list, total, count: list.length });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   حذف مصروف
   ============================================================ */
router.delete(
  "/:id",
  protect,
  requirePermission("boxes.edit"),
  async (req, res) => {
    try {
      const e = await Expense.findById(req.params.id)
        .populate("box", "name")
        .populate("case", "name");

      if (!e) return res.status(404).json({ message: "المصروف غير موجود" });

      for (const rel of e.attachments || []) {
        const full = path.join(process.cwd(), rel);
        if (fs.existsSync(full)) {
          try {
            fs.unlinkSync(full);
          } catch {}
        }
      }

      const before = {
        amount: e.amount,
        description: e.description,
        box: e.box?.name,
        case: e.case?.name || null,
      };

      await e.deleteOne();

      await logAction(req, {
        action: "delete",
        entity: "Expense",
        entityId: e._id,
        entityName: e.case
          ? `حذف صرف على حالة: ${before.case} — ${before.description}`
          : `حذف مصروف: ${before.description}`,
        before,
      });

      res.json({ success: true });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;