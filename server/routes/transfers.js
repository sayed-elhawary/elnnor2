import express from "express";
import mongoose from "mongoose";
import Transfer from "../models/Transfer.js";
import Box from "../models/Box.js";
import Product from "../models/Product.js";
import BoxStock from "../models/BoxStock.js";
import Donation from "../models/Donation.js";
import BatchDistribution from "../models/BatchDistribution.js";
import MedicalService from "../models/MedicalService.js";
import Visit from "../models/Visit.js";
import Expense from "../models/Expense.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============================================================
   helper: تحويل Date إلى "YYYY-MM-DD" بتوقيت القاهرة
   ============================================================ */
function toCairoDateString(date) {
  if (!date) return "";
  const d = new Date(date);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function toCairoDateTimeString(date) {
  if (!date) return "";
  const d = new Date(date);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/* ============================================================
   حساب رصيد الخزنة الشامل (بما فيه المصروفات)
   ============================================================ */
async function getBoxBalance(boxId) {
  const box = await Box.findById(boxId);
  if (!box) return null;

  const [
    donationsAgg,
    outAgg,
    inAgg,
    batchAgg,
    serviceAgg,
    prescriptionAgg,
    expenseAgg,
  ] = await Promise.all([
    Donation.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Transfer.aggregate([
      { $match: { fromBox: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Transfer.aggregate([
      { $match: { toBox: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    BatchDistribution.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, total: { $sum: "$totalValue" } } },
    ]),
    MedicalService.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, total: { $sum: "$cost" } } },
    ]),
    Visit.aggregate([
      {
        $match: {
          prescriptionBox: new mongoose.Types.ObjectId(boxId),
          prescriptionStatus: "dispensed",
        },
      },
      { $group: { _id: null, total: { $sum: "$prescriptionCost" } } },
    ]),
    Expense.aggregate([
      { $match: { box: new mongoose.Types.ObjectId(boxId) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);

  const donationsTotal = donationsAgg[0]?.total || 0;
  const transfersOut = outAgg[0]?.total || 0;
  const transfersIn = inAgg[0]?.total || 0;
  const batchesOut = batchAgg[0]?.total || 0;
  const medicalServicesOut = serviceAgg[0]?.total || 0;
  const prescriptionsOut = prescriptionAgg[0]?.total || 0;
  const expensesOut = expenseAgg[0]?.total || 0;

  return {
    openingBalance: box.openingBalance,
    donationsTotal,
    transfersOut,
    transfersIn,
    batchesOut,
    medicalServicesOut,
    prescriptionsOut,
    expensesOut,
    currentBalance:
      box.openingBalance +
      donationsTotal +
      transfersIn -
      transfersOut -
      batchesOut -
      medicalServicesOut -
      prescriptionsOut -
      expensesOut,
  };
}

/* ============================================================
   إنشاء تحويل (نقدي→نقدي أو نقدي→منتج)
   ============================================================ */
router.post("/", protect, requirePermission("boxes.transfer"), async (req, res) => {
  try {
    const {
      type = "cashToCash",
      fromBox,
      toBox,
      amount,
      product,
      productQty,
      productUnit,
      reason,
      date, // ← جديد: التاريخ اللي جاي من الفرونت (من الإنترنت)
    } = req.body;

    if (!fromBox) return res.status(400).json({ message: "اختر الخزنة المصدر" });
    if (!amount || Number(amount) <= 0)
      return res.status(400).json({ message: "المبلغ غير صحيح" });

    if (!["cashToCash", "cashToProduct"].includes(type))
      return res.status(400).json({ message: "نوع التحويل غير صحيح" });

    const balance = await getBoxBalance(fromBox);
    if (!balance)
      return res.status(404).json({ message: "الخزنة المصدر غير موجودة" });
    if (Number(amount) > balance.currentBalance)
      return res.status(400).json({
        message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance} ج`,
      });

    /* ✅ التاريخ: من الفرونت لو موجود، وإلا ساعة السيرفر */
    const transferDate = date ? new Date(date) : new Date();

    let transfer;

    /* ============================================================
       1) نقدي → نقدي
       ============================================================ */
    if (type === "cashToCash") {
      if (!toBox)
        return res.status(400).json({ message: "اختر الخزنة الهدف" });
      if (fromBox === toBox)
        return res
          .status(400)
          .json({ message: "لا يمكن التحويل لنفس الخزنة" });

      const toBoxExists = await Box.findById(toBox);
      if (!toBoxExists)
        return res.status(404).json({ message: "الخزنة الهدف غير موجودة" });

      transfer = await Transfer.create({
        type: "cashToCash",
        fromBox,
        toBox,
        amount: Number(amount),
        reason: reason?.trim() || "",
        date: transferDate, // ← جديد
        createdBy: req.user.id,
      });

      const populated = await transfer.populate([
        { path: "fromBox", select: "name" },
        { path: "toBox", select: "name" },
      ]);

      await logAction(req, {
        action: "create",
        entity: "Transfer",
        entityId: transfer._id,
        entityName: `تحويل نقدي ${transfer.amount.toLocaleString()} ج (${populated.fromBox?.name} → ${populated.toBox?.name})`,
        after: {
          type: "cashToCash",
          fromBox: populated.fromBox?.name,
          toBox: populated.toBox?.name,
          amount: transfer.amount,
          reason: transfer.reason,
          date: toCairoDateTimeString(transferDate),
        },
      });

      return res.json({
        ...populated.toObject(),
        dateCairo: toCairoDateString(transferDate),
        dateTimeCairo: toCairoDateTimeString(transferDate),
        newSourceBalance: balance.currentBalance - Number(amount),
      });
    }

    /* ============================================================
       2) نقدي → منتج
       ============================================================ */
    if (type === "cashToProduct") {
      if (!product)
        return res.status(400).json({ message: "اختر المنتج" });
      if (!productQty || Number(productQty) <= 0)
        return res.status(400).json({ message: "أدخل كمية المنتج" });

      const productDoc = await Product.findById(product);
      if (!productDoc)
        return res.status(404).json({ message: "المنتج غير موجود" });

      const qty = Number(productQty);

      transfer = await Transfer.create({
        type: "cashToProduct",
        fromBox,
        toBox: null,
        amount: Number(amount),
        product,
        productQty: qty,
        productUnit: productUnit || productDoc.unit || "",
        reason: reason?.trim() || "",
        date: transferDate, // ← جديد
        createdBy: req.user.id,
      });

      await BoxStock.findOneAndUpdate(
        { box: fromBox, product },
        { $inc: { quantity: qty } },
        { upsert: true, new: true }
      );

      const populated = await transfer.populate([
        { path: "fromBox", select: "name" },
        { path: "product", select: "name unit" },
      ]);

      await logAction(req, {
        action: "create",
        entity: "Transfer",
        entityId: transfer._id,
        entityName: `شراء منتج ${qty} ${transfer.productUnit} ${productDoc.name} بـ ${transfer.amount.toLocaleString()} ج من ${populated.fromBox?.name}`,
        after: {
          type: "cashToProduct",
          fromBox: populated.fromBox?.name,
          product: productDoc.name,
          qty,
          unit: transfer.productUnit,
          amount: transfer.amount,
          reason: transfer.reason,
          date: toCairoDateTimeString(transferDate),
        },
      });

      return res.json({
        ...populated.toObject(),
        dateCairo: toCairoDateString(transferDate),
        dateTimeCairo: toCairoDateTimeString(transferDate),
        newSourceBalance: balance.currentBalance - Number(amount),
        newProductStock: qty,
      });
    }

    return res.status(400).json({ message: "نوع التحويل غير صحيح" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   كل التحويلات
   ============================================================ */
router.get("/", protect, requirePermission("boxes.view"), async (req, res) => {
  try {
    const { type } = req.query;
    const filter = {};
    if (type === "cashToCash" || type === "cashToProduct") filter.type = type;

    const list = await Transfer.find(filter)
      .populate("fromBox", "name")
      .populate("toBox", "name")
      .populate("product", "name unit")
      .sort({ date: -1 })
      .limit(200)
      .lean();

    /* ✅ نضيف dateCairo و dateTimeCairo لكل سجل */
    const enriched = list.map((t) => ({
      ...t,
      dateCairo: toCairoDateString(t.date),
      dateTimeCairo: toCairoDateTimeString(t.date),
    }));

    res.json(enriched);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export { getBoxBalance };
export default router;