import express from "express";
import mongoose from "mongoose";
import path from "path";
import fs from "fs";
import BatchDistribution from "../models/BatchDistribution.js";
import DistributionRecipient from "../models/DistributionRecipient.js";
import Box from "../models/Box.js";
import BoxStock from "../models/BoxStock.js";
import Product from "../models/Product.js";
import Case from "../models/Case.js";
import Transfer from "../models/Transfer.js";
import Donation from "../models/Donation.js";
import MedicalService from "../models/MedicalService.js";
import Visit from "../models/Visit.js";
import Expense from "../models/Expense.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { uploadBatchAttachment } from "../middleware/upload.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============ رصيد خزنة شامل ============ */
async function getBoxBalance(boxId) {
  const box = await Box.findById(boxId);
  if (!box) return null;

  const [d, out, inn, batchOut, services, prescriptions, expenses] =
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
        {
          $match: {
            box: new mongoose.Types.ObjectId(boxId),
            /* 🆕 استثني "single" عشان مايتخصمش مرتين (Expense بيخصمه) */
            type: { $ne: "single" },
            $or: [
              { paymentType: "cash" },
              { paymentType: { $exists: false } },
              { paymentType: null },
            ],
          },
        },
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
  const batchesOut = batchOut[0]?.t || 0;
  const servicesOut = services[0]?.t || 0;
  const prescriptionsOut = prescriptions[0]?.t || 0;
  const expensesOut = expenses[0]?.t || 0;

  return {
    currentBalance:
      box.openingBalance +
      donations +
      transfersIn -
      transfersOut -
      batchesOut -
      servicesOut -
      prescriptionsOut -
      expensesOut,
    batchesOut,
  };
}

/* ============ تحديث حالة الإذن ============ */
async function updateBatchStatus(batchId) {
  const total = await DistributionRecipient.countDocuments({ batch: batchId });
  const received = await DistributionRecipient.countDocuments({
    batch: batchId,
    received: true,
  });

  const status = total > 0 && received === total ? "completed" : "planned";
  await BatchDistribution.findByIdAndUpdate(batchId, { status });

  return { total, received, status };
}

/* ============ computeUnitsCount ============ */
export function computeUnitsCount(caseDoc, category = "general") {
  if (category !== "meals") return 1;

  const kids = Math.max(0, Number(caseDoc.childrenCount) || 0);
  const status = caseDoc.maritalStatus;

  if (status === "single") return 1;
  if (status === "married") return 2 + kids;
  if (status === "divorced" || status === "widowed") return 1 + kids;
  return 1;
}

function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  return String(val)
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

/* ============ suggest-count ============ */
router.get(
  "/suggest-count/:caseId",
  protect,
  requirePermission("batches.view"),
  async (req, res) => {
    try {
      const { category = "meals" } = req.query;
      const c = await Case.findById(req.params.caseId);
      if (!c) return res.status(404).json({ message: "الحالة غير موجودة" });

      const unitsCount = computeUnitsCount(c, category);
      res.json({
        case: {
          _id: c._id,
          name: c.name,
          maritalStatus: c.maritalStatus,
          childrenCount: c.childrenCount,
        },
        unitsCount,
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   🆕 preview — مع فلتر الحالة الاجتماعية + عدد الأبناء + آخر صرف لكل مستفيد
   ============================================================ */
router.get(
  "/preview",
  protect,
  requirePermission("batches.view"),
  async (req, res) => {
    try {
      const { category = "general" } = req.query;

      const areaArr = toArray(req.query.area);
      const villageArr = toArray(req.query.village);
      const needLevelArr = toArray(req.query.needLevel);
      const maritalArr = toArray(req.query.maritalStatus); // 🆕
      const childrenArr = toArray(req.query.childrenCount); // 🆕

      const filter = {};
      if (areaArr.length > 0) filter.area = { $in: areaArr };
      if (villageArr.length > 0) filter.village = { $in: villageArr };
      if (needLevelArr.length > 0) filter.needLevel = { $in: needLevelArr };

      // 🆕 فلتر الحالة الاجتماعية
      if (maritalArr.length > 0) {
        filter.maritalStatus = { $in: maritalArr };
      }

      // 🆕 فلتر عدد الأبناء (يدعم "10+" مع الأرقام العادية)
      if (childrenArr.length > 0) {
        const exactValues = [];
        let plusThreshold = null;

        childrenArr.forEach((t) => {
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

      const cases = await Case.find(filter)
        .populate("area", "name")
        .sort({ needLevel: -1, createdAt: -1 })
        .lean();

      /* ============================================================
         🆕 جلب آخر صرف لكل مستفيد من DistributionRecipient
         ============================================================ */
      const caseIds = cases.map((c) => c._id);

      let lastDispensesMap = {};

      if (caseIds.length > 0) {
        const lastDispenses = await DistributionRecipient.aggregate([
          {
            $match: {
              beneficiary: { $in: caseIds },
            },
          },
          { $sort: { createdAt: -1 } },
          {
            $group: {
              _id: "$beneficiary",
              lastDate: { $first: "$createdAt" },
              lastShareAmount: { $first: "$shareAmount" },
              lastUnitsCount: { $first: "$unitsCount" },
              lastBatchId: { $first: "$batch" },
            },
          },
        ]);

        // جلب تفاصيل الباتشات
        const batchIds = lastDispenses
          .map((d) => d.lastBatchId)
          .filter(Boolean);

        const batchDetails = await BatchDistribution.find({
          _id: { $in: batchIds },
        })
          .select("category paymentType type date activity")
          .lean();

        const batchMap = {};
        batchDetails.forEach((b) => {
          batchMap[b._id.toString()] = b;
        });

        lastDispenses.forEach((d) => {
          const batch = batchMap[d.lastBatchId?.toString()];
          lastDispensesMap[d._id.toString()] = {
            date: d.lastDate,
            shareAmount: d.lastShareAmount || 0,
            unitsCount: d.lastUnitsCount || 0,
            paymentType: batch?.paymentType || "cash",
            category: batch?.category || "general",
            type: batch?.type || "recipients",
            activity: batch?.activity || "",
          };
        });
      }

      /* ============================================================
         بناء الصفوف
         ============================================================ */
      const rows = cases.map((c) => {
        const lastDispense = lastDispensesMap[c._id.toString()] || null;

        return {
          _id: c._id,
          name: c.name,
          phone: c.phone,
          nationalId: c.nationalId,
          village: c.village,
          area: c.area?.name || null,
          areaId: c.area?._id || null,
          needLevel: c.needLevel,
          maritalStatus: c.maritalStatus,
          childrenCount: c.childrenCount,
          unitsCount: computeUnitsCount(c, category),
          lastDispense, // 🆕
        };
      });

      const totalUnits = rows.reduce((s, r) => s + r.unitsCount, 0);

      res.json({
        category,
        filters: {
          area: areaArr,
          village: villageArr,
          needLevel: needLevelArr,
          maritalStatus: maritalArr, // 🆕
          childrenCount: childrenArr, // 🆕
        },
        totalBeneficiaries: rows.length,
        totalUnits,
        beneficiaries: rows,
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============ رصيد المنتجات في خزنة ============ */
router.get(
  "/box-stocks/:boxId",
  protect,
  requirePermission("batches.view"),
  async (req, res) => {
    try {
      const box = await Box.findById(req.params.boxId);
      if (!box) return res.status(404).json({ message: "الخزنة غير موجودة" });

      const stocks = await BoxStock.find({ box: box._id })
        .populate("product", "name unit category type")
        .sort({ quantity: -1 });

      res.json({
        box: { _id: box._id, name: box.name },
        stocks: stocks.filter((s) => s.product && s.quantity > 0),
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   إنشاء إذن صرف
   - type: recipients | internal | single
   - paymentType: cash | inKind
   - inKindMode: single | bundle
   ============================================================ */
router.post("/", protect, requirePermission("batches.create"), (req, res) => {
  uploadBatchAttachment(req, res, async (err) => {
    if (err) return res.status(400).json({ message: err.message });

    try {
      const {
        box,
        type = "recipients",
        activity = "",
        category = "general",
        paymentType = "cash",
        inKindMode = "single",
        product,
        unitQuantity,
        bundleName,
        bundleItems,
        items,
        totalValue,
        targetCount,
        notes,
        beneficiaryIds,
        beneficiaryId,
        date,
        useRecipe = false,
      } = req.body;

      if (!box) return res.status(400).json({ message: "اختر الخزنة" });

      /* ============================================================
         🆕 صرف لمستفيد واحد
         ============================================================ */
      if (type === "single") {
        const caseId =
          beneficiaryId ||
          (Array.isArray(beneficiaryIds)
            ? beneficiaryIds[0]
            : beneficiaryIds);

        if (!caseId) return res.status(400).json({ message: "اختر المستفيد" });

        const caseDoc = await Case.findById(caseId);
        if (!caseDoc)
          return res.status(404).json({ message: "الحالة غير موجودة" });

        if (!totalValue || Number(totalValue) <= 0)
          return res.status(400).json({ message: "أدخل المبلغ" });

        /* التحقق من كفاية رصيد الخزنة */
        const balance = await getBoxBalance(box);
        if (!balance)
          return res.status(404).json({ message: "الخزنة غير موجودة" });
        if (Number(totalValue) > balance.currentBalance)
          return res.status(400).json({
            message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance.toLocaleString()} ج`,
          });

        /* المرفقات */
        const folderKey = String(caseDoc.nationalId || caseId);
        const folderPath = path
          .join("uploads", "batches", folderKey)
          .replace(/\\/g, "/");

        const attachments = (req.files || []).map(
          (f) => `/${folderPath}/${f.filename}`
        );

        /* 1) إنشاء الإذن */
        const batch = await BatchDistribution.create({
          box,
          type: "single",
          category,
          paymentType: "cash",
          inKindMode: null,
          items: items || [],
          targetCount: 1,
          totalUnits: 1,
          totalValue: Number(totalValue),
          unitPrice: Number(totalValue),
          notes: notes?.trim() || "",
          date: date || new Date(),
          createdBy: req.user.id,
          attachments,
        });

        /* 2) المستفيد */
        await DistributionRecipient.create({
          batch: batch._id,
          beneficiary: caseId,
          unitsCount: 1,
          shareAmount: Number(totalValue),
          received: false,
        });

        /* 3) 🆕 تسجيل مصروف مرتبط بالحالة (يظهر في صفحة المصروفات) */
        await Expense.create({
          box,
          amount: Number(totalValue),
          description: `صرف على حالة — ${caseDoc.name}${
            notes ? " / " + notes : ""
          }`,
          category: "general",
          case: caseId,
          batch: batch._id,
          attachments,
          notes: notes?.trim() || "",
          date: date || new Date(),
          createdBy: req.user.id,
        });

        await logAction(req, {
          action: "create",
          entity: "Batch",
          entityId: batch._id,
          entityName: `صرف على حالة ${caseDoc.name} — ${Number(
            totalValue
          ).toLocaleString()} ج`,
          after: {
            type: "single",
            box,
            case: caseDoc.name,
            amount: Number(totalValue),
            attachmentsCount: attachments.length,
          },
        });

        return res.json({
          batch,
          recipientCount: 1,
          totalUnits: 1,
          shareAmount: Number(totalValue),
        });
      }

      /* ============ 🏢 صرف داخلي ============ */
      if (type === "internal") {
        if (!activity || !activity.trim())
          return res.status(400).json({ message: "اكتب النشاط / الغرض" });
        if (!notes || !notes.trim())
          return res
            .status(400)
            .json({ message: "الملاحظات إجبارية للصرف الداخلي" });

        let productDoc = null;
        let totalProductQty = 0;
        let recipeToConsume = [];
        let bundleDocs = [];

        if (paymentType === "cash") {
          if (!totalValue || Number(totalValue) <= 0)
            return res.status(400).json({ message: "القيمة غير صحيحة" });

          const balance = await getBoxBalance(box);
          if (!balance)
            return res.status(404).json({ message: "الخزنة غير موجودة" });
          if (Number(totalValue) > balance.currentBalance)
            return res.status(400).json({
              message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance} ج`,
            });
        } else if (inKindMode === "single") {
          if (!product)
            return res
              .status(400)
              .json({ message: "اختر المنتج للصرف العيني" });
          if (!unitQuantity || Number(unitQuantity) <= 0)
            return res.status(400).json({ message: "أدخل الكمية المطلوبة" });

          productDoc = await Product.findById(product).populate(
            "recipe.product",
            "name unit type"
          );
          if (!productDoc)
            return res.status(404).json({ message: "المنتج غير موجود" });

          totalProductQty = Number(unitQuantity);

          if (
            useRecipe &&
            productDoc.type === "final" &&
            productDoc.recipe &&
            productDoc.recipe.length > 0
          ) {
            for (const r of productDoc.recipe) {
              const needed = Number((r.qty * totalProductQty).toFixed(4));
              const stock = await BoxStock.findOne({
                box,
                product: r.product._id,
              });
              const available = stock?.quantity || 0;
              if (available < needed)
                return res.status(400).json({
                  message: `المكون "${r.product.name}" غير كافٍ. المتاح: ${available}، المطلوب: ${needed}`,
                });
              recipeToConsume.push({ product: r.product._id, qty: needed });
            }
          } else {
            const stock = await BoxStock.findOne({ box, product });
            const available = stock?.quantity || 0;
            if (totalProductQty > available)
              return res.status(400).json({
                message: `رصيد المنتج غير كافٍ. المتاح: ${available} ${productDoc.unit}، المطلوب: ${totalProductQty} ${productDoc.unit}`,
              });
          }
        } else {
          /* bundle داخلي */
          if (!Array.isArray(bundleItems) || bundleItems.length === 0)
            return res.status(400).json({ message: "أضف مكونات الكرتونة" });

          for (const bi of bundleItems) {
            if (!bi.product || Number(bi.qty) <= 0)
              return res
                .status(400)
                .json({ message: "بيانات كرتونة غير صحيحة" });

            const p = await Product.findById(bi.product);
            if (!p) return res.status(404).json({ message: "منتج غير موجود" });

            const stock = await BoxStock.findOne({ box, product: bi.product });
            const available = stock?.quantity || 0;
            if (available < Number(bi.qty))
              return res.status(400).json({
                message: `رصيد "${p.name}" غير كافٍ. المتاح: ${available}، المطلوب: ${bi.qty}`,
              });

            bundleDocs.push({
              product: bi.product,
              qty: Number(bi.qty),
              unit: bi.unit || p.unit || "",
            });
          }
        }

        const batchData = {
          box,
          type: "internal",
          activity: activity.trim(),
          category,
          paymentType,
          inKindMode,
          items: items || [],
          notes: notes.trim(),
          date: date || new Date(),
          createdBy: req.user.id,
          targetCount: 0,
        };

        if (paymentType === "cash") {
          batchData.totalValue = Number(totalValue);
          batchData.totalUnits = 1;
          batchData.unitPrice = Number(totalValue);
        } else if (inKindMode === "single") {
          batchData.product = product;
          batchData.unitQuantity = totalProductQty;
          batchData.totalValue = 0;
          batchData.totalUnits = totalProductQty;
          batchData.useRecipe = recipeToConsume.length > 0;
        } else {
          batchData.bundleName = bundleName || "كرتونة";
          batchData.bundleItems = bundleDocs;
          batchData.totalValue = 0;
          batchData.totalUnits = 1;
        }

        const batch = await BatchDistribution.create(batchData);

        /* خصم من المخزون */
        if (paymentType === "inKind") {
          if (inKindMode === "single") {
            if (recipeToConsume.length > 0) {
              for (const c of recipeToConsume) {
                await BoxStock.findOneAndUpdate(
                  { box, product: c.product },
                  { $inc: { quantity: -c.qty } }
                );
              }
            } else {
              await BoxStock.findOneAndUpdate(
                { box, product },
                { $inc: { quantity: -totalProductQty } }
              );
            }
          } else {
            for (const bi of bundleDocs) {
              await BoxStock.findOneAndUpdate(
                { box, product: bi.product },
                { $inc: { quantity: -bi.qty } }
              );
            }
          }
        }

        await logAction(req, {
          action: "create",
          entity: "Batch",
          entityId: batch._id,
          entityName:
            paymentType === "cash"
              ? `صرف داخلي نقدي — ${activity} — ${totalValue} ج`
              : inKindMode === "single"
              ? `صرف داخلي عيني — ${activity} — ${totalProductQty} ${
                  productDoc?.unit || ""
                }`
              : `صرف داخلي كرتونة "${bundleName}" — ${activity}`,
          after: {
            type: "internal",
            activity,
            box,
            paymentType,
            inKindMode,
            bundleName: inKindMode === "bundle" ? bundleName : null,
            bundleItems: inKindMode === "bundle" ? bundleDocs : null,
            notes,
          },
        });

        return res.json({
          batch,
          recipientCount: 0,
          shareAmount: 0,
        });
      }

      /* ============ 👥 صرف لمستفيدين ============ */
      if (!targetCount || Number(targetCount) <= 0)
        return res.status(400).json({ message: "عدد المستفيدين غير صحيح" });
      if (!Array.isArray(beneficiaryIds) || beneficiaryIds.length === 0)
        return res.status(400).json({ message: "اختر مستفيدين" });
      if (beneficiaryIds.length !== Number(targetCount))
        return res.status(400).json({
          message: `عدد المستفيدين المختارين (${beneficiaryIds.length}) لا يطابق العدد المطلوب (${targetCount})`,
        });

      const found = await Case.find({ _id: { $in: beneficiaryIds } });
      if (found.length !== beneficiaryIds.length)
        return res.status(400).json({ message: "بعض المستفيدين غير موجودين" });

      const caseMap = new Map(found.map((c) => [c._id.toString(), c]));
      const unitsByCase = {};
      let totalUnitsAll = 0;
      for (const c of found) {
        const u = computeUnitsCount(c, category);
        unitsByCase[c._id.toString()] = u;
        totalUnitsAll += u;
      }

      if (totalUnitsAll <= 0)
        return res.status(400).json({ message: "إجمالي الوحدات غير صحيح" });

      let productDoc = null;
      let totalProductQty = 0;
      let recipeToConsume = [];
      let unitPrice = 0;
      let bundleDocs = [];

      if (paymentType === "cash") {
        if (!totalValue || Number(totalValue) <= 0)
          return res.status(400).json({ message: "القيمة غير صحيحة" });

        const balance = await getBoxBalance(box);
        if (!balance)
          return res.status(404).json({ message: "الخزنة غير موجودة" });
        if (Number(totalValue) > balance.currentBalance)
          return res.status(400).json({
            message: `رصيد الخزنة غير كافٍ. المتاح: ${balance.currentBalance} ج`,
          });

        unitPrice = Number((Number(totalValue) / totalUnitsAll).toFixed(4));
      } else if (inKindMode === "single") {
        if (!product)
          return res
            .status(400)
            .json({ message: "اختر المنتج للصرف العيني" });
        if (!unitQuantity || Number(unitQuantity) <= 0)
          return res
            .status(400)
            .json({ message: "أدخل كمية الوحدة الواحدة لكل مستفيد" });

        productDoc = await Product.findById(product).populate(
          "recipe.product",
          "name unit type"
        );
        if (!productDoc)
          return res.status(404).json({ message: "المنتج غير موجود" });

        totalProductQty = Number(
          (totalUnitsAll * Number(unitQuantity)).toFixed(3)
        );

        if (
          useRecipe &&
          productDoc.type === "final" &&
          productDoc.recipe &&
          productDoc.recipe.length > 0
        ) {
          for (const r of productDoc.recipe) {
            const needed = Number((r.qty * totalProductQty).toFixed(4));
            const stock = await BoxStock.findOne({
              box,
              product: r.product._id,
            });
            const available = stock?.quantity || 0;
            if (available < needed)
              return res.status(400).json({
                message: `المكون "${r.product.name}" غير كافٍ. المتاح: ${available}، المطلوب: ${needed}`,
              });
            recipeToConsume.push({ product: r.product._id, qty: needed });
          }
        } else {
          const stock = await BoxStock.findOne({ box, product });
          const available = stock?.quantity || 0;
          if (totalProductQty > available)
            return res.status(400).json({
              message: `رصيد المنتج في الخزنة غير كافٍ. المتاح: ${available} ${productDoc.unit}، المطلوب: ${totalProductQty} ${productDoc.unit}`,
            });
        }
      } else {
        if (!Array.isArray(bundleItems) || bundleItems.length === 0)
          return res.status(400).json({ message: "أضف مكونات الكرتونة" });

        for (const bi of bundleItems) {
          if (!bi.product || Number(bi.qty) <= 0)
            return res
              .status(400)
              .json({ message: "بيانات كرتونة غير صحيحة" });

          const p = await Product.findById(bi.product);
          if (!p) return res.status(404).json({ message: "منتج غير موجود" });

          const totalNeeded = Number(
            (Number(bi.qty) * totalUnitsAll).toFixed(3)
          );

          const stock = await BoxStock.findOne({ box, product: bi.product });
          const available = stock?.quantity || 0;
          if (available < totalNeeded)
            return res.status(400).json({
              message: `رصيد "${p.name}" غير كافٍ. المتاح: ${available} ${p.unit}، المطلوب: ${totalNeeded} ${p.unit}`,
            });

          bundleDocs.push({
            product: bi.product,
            qty: Number(bi.qty),
            unit: bi.unit || p.unit || "",
          });
        }
      }

      const batchData = {
        box,
        type: "recipients",
        category,
        paymentType,
        inKindMode,
        items: items || [],
        targetCount: Number(targetCount),
        totalUnits: totalUnitsAll,
        notes,
        date: date || new Date(),
        createdBy: req.user.id,
      };

      if (paymentType === "cash") {
        batchData.totalValue = Number(totalValue);
        batchData.unitPrice = unitPrice;
      } else if (inKindMode === "single") {
        batchData.product = product;
        batchData.unitQuantity = Number(unitQuantity);
        batchData.totalValue = 0;
        batchData.useRecipe = recipeToConsume.length > 0;
      } else {
        batchData.bundleName = bundleName || "كرتونة";
        batchData.bundleItems = bundleDocs;
        batchData.totalValue = 0;
      }

      const batch = await BatchDistribution.create(batchData);

      const recipients = beneficiaryIds.map((bid) => {
        const units = unitsByCase[bid.toString()];

        const r = {
          batch: batch._id,
          beneficiary: bid,
          unitsCount: units,
          shareAmount: 0,
          received: false,
        };

        if (paymentType === "cash") {
          r.shareAmount = Number((units * unitPrice).toFixed(2));
        } else if (inKindMode === "single") {
          const qtyPerRecipient = Number(
            (units * Number(unitQuantity)).toFixed(3)
          );
          r.product = product;
          r.productQty = qtyPerRecipient;
          r.productUnit = productDoc.unit;

          if (recipeToConsume.length > 0) {
            r.consumedItems = productDoc.recipe.map((rec) => ({
              product: rec.product._id,
              qty: Number((rec.qty * qtyPerRecipient).toFixed(4)),
            }));
          }
        } else {
          r.bundleProducts = bundleDocs.map((bi) => ({
            product: bi.product,
            qty: Number((bi.qty * units).toFixed(3)),
            unit: bi.unit,
          }));
        }

        return r;
      });

      await DistributionRecipient.insertMany(recipients);

      if (paymentType === "inKind") {
        if (inKindMode === "single") {
          if (recipeToConsume.length > 0) {
            for (const c of recipeToConsume) {
              await BoxStock.findOneAndUpdate(
                { box, product: c.product },
                { $inc: { quantity: -c.qty } }
              );
            }
          } else {
            await BoxStock.findOneAndUpdate(
              { box, product },
              { $inc: { quantity: -totalProductQty } }
            );
          }
        } else {
          for (const bi of bundleDocs) {
            const totalToDeduct = Number(
              (bi.qty * totalUnitsAll).toFixed(3)
            );
            await BoxStock.findOneAndUpdate(
              { box, product: bi.product },
              { $inc: { quantity: -totalToDeduct } }
            );
          }
        }
      }

      await logAction(req, {
        action: "create",
        entity: "Batch",
        entityId: batch._id,
        entityName:
          paymentType === "cash"
            ? `إذن صرف نقدي ${totalValue} ج — ${targetCount} مستفيد`
            : inKindMode === "single"
            ? `إذن صرف عيني ${totalProductQty} ${productDoc.unit} ${productDoc.name} — ${targetCount} مستفيد`
            : `إذن صرف كرتونة "${bundleName}" — ${targetCount} مستفيد`,
        after: {
          type: "recipients",
          box,
          category,
          paymentType,
          inKindMode,
          bundleName: inKindMode === "bundle" ? bundleName : null,
          bundleItems: inKindMode === "bundle" ? bundleDocs : null,
          totalUnits: totalUnitsAll,
          targetCount,
        },
      });

      res.json({
        batch,
        shareAmount: unitPrice,
        recipientCount: recipients.length,
        totalUnits: totalUnitsAll,
      });
    } catch (e) {
      console.error("❌ BATCH ERROR:", e);
      res.status(400).json({ message: e.message });
    }
  });
});

/* ============ كل الإذون ============ */
router.get("/", protect, requirePermission("batches.view"), async (req, res) => {
  try {
    const { type } = req.query;
    const filter = {};
    if (type === "internal" || type === "recipients" || type === "single")
      filter.type = type;

    const batches = await BatchDistribution.find(filter)
      .populate("box", "name")
      .populate("product", "name unit")
      .populate("bundleItems.product", "name unit")
      .sort({ date: -1 });

    const result = await Promise.all(
      batches.map(async (b) => {
        const total = await DistributionRecipient.countDocuments({
          batch: b._id,
        });
        const receivedCount = await DistributionRecipient.countDocuments({
          batch: b._id,
          received: true,
        });
        return {
          ...b.toObject(),
          recipientCount: total,
          receivedCount,
          pendingCount: total - receivedCount,
        };
      })
    );

    res.json(result);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ إذن واحد ============ */
router.get("/:id", protect, requirePermission("batches.view"), async (req, res) => {
  try {
    const batch = await BatchDistribution.findById(req.params.id)
      .populate("box", "name")
      .populate("product", "name unit type")
      .populate("bundleItems.product", "name unit type");
    if (!batch) return res.status(404).json({ message: "الإذن غير موجود" });

    const recipients = await DistributionRecipient.find({ batch: batch._id })
      .populate({
        path: "beneficiary",
        select:
          "name phone nationalId address maritalStatus childrenCount needLevel village area",
        populate: { path: "area", select: "name" },
      })
      .populate("product", "name unit")
      .populate("bundleProducts.product", "name unit")
      .sort({ createdAt: 1 });

    res.json({ batch, recipients });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ تعليم مستفيد كمستلم ============ */
router.patch(
  "/:id/recipients/:rid",
  protect,
  requirePermission("batches.create"),
  async (req, res) => {
    try {
      const { received } = req.body;
      const r = await DistributionRecipient.findById(req.params.rid);
      if (!r) return res.status(404).json({ message: "المستفيد غير موجود" });

      r.received = !!received;
      r.receivedAt = received ? new Date() : null;
      await r.save();

      const statusResult = await updateBatchStatus(r.batch);

      res.json({
        recipient: r,
        batchStatus: statusResult.status,
        received: statusResult.received,
        total: statusResult.total,
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============ تعليم الكل كمستلم ============ */
router.patch(
  "/:id/receive-all",
  protect,
  requirePermission("batches.create"),
  async (req, res) => {
    try {
      await DistributionRecipient.updateMany(
        { batch: req.params.id },
        { $set: { received: true, receivedAt: new Date() } }
      );
      await BatchDistribution.findByIdAndUpdate(req.params.id, {
        status: "completed",
      });

      await logAction(req, {
        action: "update",
        entity: "Batch",
        entityId: req.params.id,
        entityName: "تعليم الكل كمستلم",
      });

      res.json({ message: "تم تعليم الكل", status: "completed" });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============ حذف إذن (مع إرجاع المخزون + حذف Expense المرتبط) ============ */
router.delete("/:id", protect, requirePermission("batches.create"), async (req, res) => {
  try {
    const batch = await BatchDistribution.findById(req.params.id).populate(
      "box",
      "name"
    );
    if (!batch) return res.status(404).json({ message: "الإذن غير موجود" });

    const before = {
      box: batch.box?.name,
      type: batch.type,
      activity: batch.activity,
      totalValue: batch.totalValue,
      targetCount: batch.targetCount,
      category: batch.category,
      paymentType: batch.paymentType,
      inKindMode: batch.inKindMode,
      bundleName: batch.bundleName,
    };

    /* 🆕 احذف Expense المرتبط + مرفقاته */
    const linkedExpenses = await Expense.find({ batch: batch._id });
    for (const exp of linkedExpenses) {
      for (const rel of exp.attachments || []) {
        const full = path.join(process.cwd(), rel);
        if (fs.existsSync(full)) {
          try {
            fs.unlinkSync(full);
          } catch {}
        }
      }
      await exp.deleteOne();
    }

    /* احذف مرفقات الإذن من الديسك */
    for (const rel of batch.attachments || []) {
      const full = path.join(process.cwd(), rel);
      if (fs.existsSync(full)) {
        try {
          fs.unlinkSync(full);
        } catch {}
      }
    }

    if (batch.paymentType === "inKind" && batch.inKindMode === "bundle" && batch.bundleItems?.length > 0) {
      const recipients = await DistributionRecipient.find({
        batch: batch._id,
      });

      const totalsByProduct = {};
      recipients.forEach((r) => {
        (r.bundleProducts || []).forEach((bp) => {
          const key = bp.product.toString();
          totalsByProduct[key] = (totalsByProduct[key] || 0) + bp.qty;
        });
      });

      for (const [productId, qty] of Object.entries(totalsByProduct)) {
        await BoxStock.findOneAndUpdate(
          { box: batch.box, product: productId },
          { $inc: { quantity: qty } },
          { upsert: true }
        );
      }
    } else if (batch.paymentType === "inKind" && batch.product) {
      if (batch.type === "recipients" || batch.type === "single") {
        const recipients = await DistributionRecipient.find({
          batch: batch._id,
        });

        if (batch.useRecipe) {
          const totalsByProduct = {};
          recipients.forEach((r) => {
            (r.consumedItems || []).forEach((ci) => {
              const key = ci.product.toString();
              totalsByProduct[key] = (totalsByProduct[key] || 0) + ci.qty;
            });
          });
          for (const [productId, qty] of Object.entries(totalsByProduct)) {
            await BoxStock.findOneAndUpdate(
              { box: batch.box, product: productId },
              { $inc: { quantity: qty } },
              { upsert: true }
            );
          }
        } else {
          const totalQty = recipients.reduce(
            (s, r) => s + (r.productQty || 0),
            0
          );
          if (totalQty > 0) {
            await BoxStock.findOneAndUpdate(
              { box: batch.box, product: batch.product },
              { $inc: { quantity: totalQty } },
              { upsert: true }
            );
          }
        }
      } else {
        /* internal */
        if (batch.useRecipe) {
          const productDoc = await Product.findById(batch.product).populate(
            "recipe.product",
            "name unit type"
          );
          if (productDoc && productDoc.recipe?.length > 0) {
            for (const r of productDoc.recipe) {
              const qtyToReturn = Number(
                (r.qty * batch.unitQuantity).toFixed(4)
              );
              await BoxStock.findOneAndUpdate(
                { box: batch.box, product: r.product._id },
                { $inc: { quantity: qtyToReturn } },
                { upsert: true }
              );
            }
          }
        } else {
          await BoxStock.findOneAndUpdate(
            { box: batch.box, product: batch.product },
            { $inc: { quantity: batch.unitQuantity } },
            { upsert: true }
          );
        }
      }
    }

    await DistributionRecipient.deleteMany({ batch: req.params.id });
    await BatchDistribution.findByIdAndDelete(req.params.id);

    await logAction(req, {
      action: "delete",
      entity: "Batch",
      entityId: req.params.id,
      entityName: `حذف إذن ${
        batch.type === "internal"
          ? "صرف داخلي"
          : batch.type === "single"
          ? "صرف على مستفيد"
          : "صرف"
      }`,
      before,
    });

    res.json({ message: "تم الحذف" });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============ كشف حساب جماعي ============ */
router.get(
  "/statement/summary",
  protect,
  requirePermission("batches.view"),
  async (req, res) => {
    try {
      const { from, to, type } = req.query;
      const filter = {};
      if (from || to) {
        filter.date = {};
        if (from) filter.date.$gte = new Date(from);
        if (to) filter.date.$lte = new Date(new Date(to).setHours(23, 59, 59));
      }
      if (type === "internal" || type === "recipients" || type === "single")
        filter.type = type;

      const batches = await BatchDistribution.find(filter)
        .populate("box", "name")
        .populate("product", "name unit")
        .populate("bundleItems.product", "name unit")
        .sort({ date: -1 });

      const summary = await Promise.all(
        batches.map(async (b) => {
          const recipients = await DistributionRecipient.find({ batch: b._id });
          const receivedCount = recipients.filter((r) => r.received).length;
          const totalUnits = recipients.reduce(
            (s, r) => s + (r.unitsCount || 1),
            0
          );
          const totalShareAmount = recipients.reduce(
            (s, r) => s + (r.shareAmount || 0),
            0
          );
          return {
            _id: b._id,
            date: b.date,
            box: b.box?.name,
            type: b.type,
            activity: b.activity,
            category: b.category,
            paymentType: b.paymentType,
            inKindMode: b.inKindMode,
            bundleName: b.bundleName,
            bundleItems: b.bundleItems,
            product: b.product?.name || null,
            totalValue: b.totalValue,
            targetCount: b.targetCount,
            recipientCount: recipients.length,
            receivedCount,
            pendingCount: recipients.length - receivedCount,
            totalUnits,
            totalShareAmount,
            status: b.status,
          };
        })
      );

      const totalValue = summary.reduce((s, x) => s + x.totalValue, 0);
      const totalRecipients = summary.reduce((s, x) => s + x.recipientCount, 0);
      const totalReceived = summary.reduce((s, x) => s + x.receivedCount, 0);
      const totalUnits = summary.reduce((s, x) => s + x.totalUnits, 0);

      res.json({
        batches: summary,
        totals: {
          totalValue,
          totalRecipients,
          totalReceived,
          totalUnits,
          batchCount: summary.length,
        },
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;