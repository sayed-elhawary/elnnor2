import express from "express";
import mongoose from "mongoose";
import Donation from "../models/Donation.js";
import InKindDonation from "../models/InKindDonation.js";
import Transfer from "../models/Transfer.js";
import BatchDistribution from "../models/BatchDistribution.js";
import DistributionRecipient from "../models/DistributionRecipient.js";
import MedicalService from "../models/MedicalService.js";
import Visit from "../models/Visit.js";
import Expense from "../models/Expense.js";
import BoxStock from "../models/BoxStock.js";
import Case from "../models/Case.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";
import { adjustStock } from "../helpers/stock.js";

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
   🕐 حدود اليوم بتوقيت القاهرة (بدل توقيت السيرفر)
   ============================================================ */
function getCairoOffset(year, month, day) {
  const d = new Date(
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(
      2,
      "0"
    )}T12:00:00Z`
  );
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const cairoHour = Number(parts.find((p) => p.type === "hour")?.value);
  const offset = cairoHour - 12;
  return offset >= 0
    ? `+${String(offset).padStart(2, "0")}:00`
    : `-${String(Math.abs(offset)).padStart(2, "0")}:00`;
}

function getCairoStartOfDay(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const offset = getCairoOffset(y, m, d);
  return new Date(`${dateStr}T00:00:00.000${offset}`);
}

function getCairoEndOfDay(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const offset = getCairoOffset(y, m, d);
  return new Date(`${dateStr}T23:59:59.999${offset}`);
}

/* ============================================================
   📋 GET / — كل الحركات
   ============================================================ */
router.get("/", protect, requirePermission("movements.view"), async (req, res) => {
  try {
    const { from, to, box, kind = "all", search = "" } = req.query;

    /* ✅ فلتر التاريخ بحدود اليوم بتوقيت القاهرة */
    const dateFilter = {};
    if (from || to) {
      dateFilter.date = {};
      if (from) dateFilter.date.$gte = getCairoStartOfDay(from);
      if (to) dateFilter.date.$lte = getCairoEndOfDay(to);
    }

    const boxFilter = box ? { box } : {};
    const searchRegex = search ? new RegExp(search, "i") : null;

    /* ============================================================
       🔍 بحث بالحالة (اسم / تليفون / رقم بطاقة)
       ============================================================ */
    let matchedCaseIds = [];
    let batchIdsFromCases = [];

    if (search && search.trim()) {
      const matchedCases = await Case.find({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { phone: { $regex: search, $options: "i" } },
          { nationalId: { $regex: search, $options: "i" } },
        ],
      })
        .select("_id")
        .lean();

      matchedCaseIds = matchedCases.map((c) => c._id);

      if (matchedCaseIds.length > 0) {
        const recs = await DistributionRecipient.find({
          beneficiary: { $in: matchedCaseIds },
        })
          .select("batch")
          .lean();

        batchIdsFromCases = [
          ...new Set(recs.map((r) => String(r.batch))),
        ];
      }
    }

    /* ============================================================
       1) التوريدات
       ============================================================ */
    const supplies = [];

    if (kind === "all" || kind === "supplies") {
      const cashDonations = await Donation.find({ ...dateFilter, ...boxFilter })
        .populate("donor", "name phone")
        .populate("box", "name")
        .lean();

      cashDonations.forEach((d) => {
        if (
          searchRegex &&
          !searchRegex.test(d.donor?.name || "") &&
          !searchRegex.test(d.note || "")
        )
          return;
        supplies.push({
          _id: d._id,
          kind: "supplies",
          subType: "cashDonation",
          date: toCairoDateString(d.date),
          dateTime: toCairoDateTimeString(d.date),
          box: d.box?.name || "—",
          boxId: d.box?._id,
          description: `تبرع نقدي — ${d.donor?.name || "متبرع مجهول"}`,
          amount: d.amount,
          in: d.amount,
          out: 0,
          unit: "ج",
          person: d.donor?.name,
          phone: d.donor?.phone,
          note: d.note,
          createdAt: d.createdAt,
          canDelete: true,
          deleteEndpoint: `/donations/${d._id}`,
        });
      });

      const inKindDonations = await InKindDonation.find({
        ...dateFilter,
        ...boxFilter,
      })
        .populate("donor", "name phone")
        .populate("product", "name unit")
        .populate("box", "name")
        .lean();

      inKindDonations.forEach((d) => {
        if (
          searchRegex &&
          !searchRegex.test(d.donor?.name || "") &&
          !searchRegex.test(d.product?.name || "") &&
          !searchRegex.test(d.note || "")
        )
          return;
        supplies.push({
          _id: d._id,
          kind: "supplies",
          subType: "inKindDonation",
          date: toCairoDateString(d.date),
          dateTime: toCairoDateTimeString(d.date),
          box: d.box?.name || "—",
          boxId: d.box?._id,
          description: `تبرع عيني — ${d.product?.name || "—"} من ${
            d.donor?.name || "—"
          }`,
          amount: 0,
          in: d.quantity,
          out: 0,
          unit: d.unit || d.product?.unit || "",
          person: d.donor?.name,
          phone: d.donor?.phone,
          product: d.product?.name,
          quantity: d.quantity,
          note: d.note,
          createdAt: d.createdAt,
          canDelete: true,
          deleteEndpoint: `/donations/${d._id}`,
        });
      });

      const transfersIn = await Transfer.find({
        ...dateFilter,
        ...(box ? { toBox: box } : {}),
      })
        .populate("fromBox", "name")
        .populate("toBox", "name")
        .lean();

      transfersIn.forEach((t) => {
        if (searchRegex && !searchRegex.test(t.reason || "")) return;
        supplies.push({
          _id: t._id,
          kind: "supplies",
          subType: "transferIn",
          date: toCairoDateString(t.date),
          dateTime: toCairoDateTimeString(t.date),
          box: t.toBox?.name || "—",
          boxId: t.toBox?._id,
          description: `تحويل وارد من ${t.fromBox?.name || "—"}`,
          amount: t.amount,
          in: t.amount,
          out: 0,
          unit: "ج",
          note: t.reason,
          createdAt: t.createdAt,
          canDelete: true,
          deleteEndpoint: `/transfers/${t._id}`,
        });
      });
    }

    /* ============================================================
       2) إذون الصرف
       ============================================================ */
    const batches = [];

    if (kind === "all" || kind === "batches") {
      const hasCaseFilter = batchIdsFromCases.length > 0;

      const baseFilter = hasCaseFilter
        ? {
            ...dateFilter,
            ...boxFilter,
            _id: {
              $in: batchIdsFromCases.map(
                (id) => new mongoose.Types.ObjectId(id)
              ),
            },
          }
        : { ...dateFilter, ...boxFilter };

      const cashBatches = await BatchDistribution.find({
        ...baseFilter,
        paymentType: "cash",
      })
        .populate("box", "name")
        .lean();

      cashBatches.forEach((b) => {
        if (
          searchRegex &&
          !hasCaseFilter &&
          !searchRegex.test(b.notes || "") &&
          !searchRegex.test(b.activity || "")
        )
          return;
        batches.push({
          _id: b._id,
          kind: "batches",
          subType: "batchCash",
          date: toCairoDateString(b.date),
          dateTime: toCairoDateTimeString(b.date),
          box: b.box?.name || "—",
          boxId: b.box?._id,
          description:
            b.type === "internal"
              ? `صرف داخلي نقدي — ${b.activity || "نشاط"}`
              : b.type === "single"
              ? `صرف على مستفيد واحد — ${b.totalValue} ج`
              : `إذن صرف نقدي — ${b.targetCount} مستفيد`,
          amount: b.totalValue,
          in: 0,
          out: b.totalValue,
          unit: "ج",
          note: b.notes,
          batchId: b._id,
          attachments: b.attachments || [],
          createdAt: b.createdAt,
          canDelete: true,
          deleteEndpoint: `/batches/${b._id}`,
        });
      });

      const inKindBatches = await BatchDistribution.find({
        ...baseFilter,
        paymentType: "inKind",
      })
        .populate("box", "name")
        .populate("product", "name unit")
        .lean();

      inKindBatches.forEach((b) => {
        if (
          searchRegex &&
          !hasCaseFilter &&
          !searchRegex.test(b.notes || "") &&
          !searchRegex.test(b.activity || "")
        )
          return;
        batches.push({
          _id: b._id,
          kind: "batches",
          subType: "batchInKind",
          date: toCairoDateString(b.date),
          dateTime: toCairoDateTimeString(b.date),
          box: b.box?.name || "—",
          boxId: b.box?._id,
          description:
            b.type === "internal"
              ? `صرف داخلي عيني — ${b.activity || "نشاط"}`
              : `إذن صرف عيني — ${b.product?.name || "—"} / ${
                  b.targetCount || 0
                } مستفيد`,
          amount: 0,
          in: 0,
          out: b.unitQuantity || 0,
          unit: b.product?.unit || "",
          product: b.product?.name,
          note: b.notes,
          batchId: b._id,
          attachments: b.attachments || [],
          createdAt: b.createdAt,
          canDelete: true,
          deleteEndpoint: `/batches/${b._id}`,
        });
      });
    }

    /* ============================================================
       3) المصروفات
       ============================================================ */
    const expenses = [];

    if (kind === "all" || kind === "expenses") {
      const transfersOut = await Transfer.find({
        ...dateFilter,
        ...(box ? { fromBox: box } : {}),
      })
        .populate("fromBox", "name")
        .populate("toBox", "name")
        .lean();

      transfersOut.forEach((t) => {
        if (searchRegex && !searchRegex.test(t.reason || "")) return;
        expenses.push({
          _id: t._id,
          kind: "expenses",
          subType: "transferOut",
          date: toCairoDateString(t.date),
          dateTime: toCairoDateTimeString(t.date),
          box: t.fromBox?.name || "—",
          boxId: t.fromBox?._id,
          description: `تحويل صادر إلى ${t.toBox?.name || "—"}`,
          amount: t.amount,
          in: 0,
          out: t.amount,
          unit: "ج",
          note: t.reason,
          createdAt: t.createdAt,
          canDelete: true,
          deleteEndpoint: `/transfers/${t._id}`,
        });
      });

      /* ✅ populate لـ case عشان نبحث باسم الحالة */
      const expensesDocs = await Expense.find({ ...dateFilter, ...boxFilter })
        .populate("box", "name")
        .populate("case", "name phone nationalId")
        .populate("createdBy", "username")
        .lean();

      expensesDocs.forEach((e) => {
        /* فلتر البحث — يطابق الوصف/التصنيف أو اسم/تليفون/بطاقة الحالة */
        let matchesSearch = true;
        if (search) {
          matchesSearch = false;
          if (searchRegex.test(e.description || "")) matchesSearch = true;
          if (searchRegex.test(e.category || "")) matchesSearch = true;
          if (e.case) {
            if (searchRegex.test(e.case.name || "")) matchesSearch = true;
            if (searchRegex.test(e.case.phone || "")) matchesSearch = true;
            if (searchRegex.test(e.case.nationalId || ""))
              matchesSearch = true;
          }
        }
        if (!matchesSearch) return;

        const caseName = e.case?.name;
        const casePhone = e.case?.phone;
        const caseNationalId = e.case?.nationalId;

        expenses.push({
          _id: e._id,
          kind: "expenses",
          subType: "expense",
          date: toCairoDateString(e.date),
          dateTime: toCairoDateTimeString(e.date),
          box: e.box?.name || "—",
          boxId: e.box?._id,
          description: caseName
            ? `مصروف على حالة — ${caseName} / ${e.description}`
            : `مصروف — ${e.description}`,
          amount: e.amount,
          in: 0,
          out: e.amount,
          unit: "ج",
          category: e.category,
          caseName,
          casePhone,
          caseNationalId,
          caseId: e.case?._id,
          createdBy: e.createdBy?.username,
          note: e.description,
          attachments: e.attachments || [],
          createdAt: e.createdAt,
          canDelete: true,
          deleteEndpoint: `/expenses/${e._id}`,
        });
      });

      const services = await MedicalService.find({
        ...dateFilter,
        ...boxFilter,
      })
        .populate("box", "name")
        .populate("patient", "name")
        .populate("visit", "visitNumber")
        .lean();

      const serviceLabels = {
        treatment: "علاج",
        lab: "تحليل",
        radiology: "أشعة",
        surgery: "عملية",
      };

      services.forEach((s) => {
        if (searchRegex && !searchRegex.test(s.description || "")) return;
        expenses.push({
          _id: s._id,
          kind: "expenses",
          subType: "medicalService",
          date: toCairoDateString(s.date),
          dateTime: toCairoDateTimeString(s.date),
          box: s.box?.name || "—",
          boxId: s.box?._id,
          description: `خدمة طبية — ${
            serviceLabels[s.type] || s.type
          }${s.patient?.name ? " / " + s.patient.name : ""}`,
          amount: s.cost,
          in: 0,
          out: s.cost,
          unit: "ج",
          visitId: s.visit?._id,
          note: s.description,
          createdAt: s.createdAt,
          canDelete: true,
          deleteEndpoint: `/medical-services/${s._id}`,
        });
      });

      const prescriptions = await Visit.find({
        ...dateFilter,
        ...(box ? { prescriptionBox: box } : {}),
        prescriptionStatus: "dispensed",
      })
        .populate("prescriptionBox", "name")
        .populate("patient", "name")
        .lean();

      prescriptions.forEach((v) => {
        if (searchRegex && !searchRegex.test(v.visitNumber || "")) return;
        const dateValue = v.prescriptionDispensedAt || v.date;
        expenses.push({
          _id: v._id,
          kind: "expenses",
          subType: "prescription",
          date: toCairoDateString(dateValue),
          dateTime: toCairoDateTimeString(dateValue),
          box: v.prescriptionBox?.name || "—",
          boxId: v.prescriptionBox?._id,
          description: `صرف روشتة — كشف #${v.visitNumber}${
            v.patient?.name ? " / " + v.patient.name : ""
          }`,
          amount: v.prescriptionCost,
          in: 0,
          out: v.prescriptionCost,
          unit: "ج",
          visitId: v._id,
          createdAt: v.createdAt,
          canDelete: false,
          deleteEndpoint: null,
        });
      });
    }

    /* ============================================================
       4) حركة المخزون العيني
       ============================================================ */
    const stock = [];

    if (kind === "all" || kind === "stock") {
      const inKindIn = await InKindDonation.find({ ...dateFilter, ...boxFilter })
        .populate("product", "name unit")
        .populate("box", "name")
        .lean();

      inKindIn.forEach((d) => {
        if (searchRegex && !searchRegex.test(d.product?.name || "")) return;
        stock.push({
          _id: d._id,
          kind: "stock",
          subType: "stockIn",
          date: toCairoDateString(d.date),
          dateTime: toCairoDateTimeString(d.date),
          box: d.box?.name || "—",
          boxId: d.box?._id,
          description: `دخول مخزون — ${d.product?.name || "—"}`,
          in: d.quantity,
          out: 0,
          unit: d.unit || d.product?.unit || "",
          product: d.product?.name,
          quantity: d.quantity,
          createdAt: d.createdAt,
          canDelete: true,
          deleteEndpoint: `/donations/${d._id}`,
        });
      });

      const inKindOut = await BatchDistribution.find({
        ...dateFilter,
        ...boxFilter,
        paymentType: "inKind",
      })
        .populate("product", "name unit")
        .populate("box", "name")
        .lean();

      for (const b of inKindOut) {
        if (searchRegex && !searchRegex.test(b.product?.name || "")) continue;
        const recipients = await DistributionRecipient.find({ batch: b._id });
        const totalQty = recipients.reduce(
          (s, r) => s + (r.productQty || 0),
          0
        );
        stock.push({
          _id: b._id,
          kind: "stock",
          subType: "stockOut",
          date: toCairoDateString(b.date),
          dateTime: toCairoDateTimeString(b.date),
          box: b.box?.name || "—",
          boxId: b.box?._id,
          description:
            b.type === "internal"
              ? `صرف عيني — ${b.activity || "نشاط"}`
              : `صرف عيني — ${b.targetCount || 0} مستفيد`,
          in: 0,
          out: totalQty || b.unitQuantity || 0,
          unit: b.product?.unit || "",
          product: b.product?.name,
          quantity: totalQty || b.unitQuantity || 0,
          batchId: b._id,
          attachments: b.attachments || [],
          createdAt: b.createdAt,
          canDelete: true,
          deleteEndpoint: `/batches/${b._id}`,
        });
      }
    }

    /* ============================================================
       دمج + ترتيب
       ============================================================ */
    const allMovements = [...supplies, ...batches, ...expenses, ...stock].sort(
      (a, b) => (a.dateTime > b.dateTime ? -1 : 1)
    );

    const totalIn = supplies.reduce((s, m) => s + (m.in || 0), 0);
    const totalOut =
      batches.reduce((s, m) => s + (m.out || 0), 0) +
      expenses.reduce((s, m) => s + (m.out || 0), 0);
    const totalStockIn = stock.reduce((s, m) => s + (m.in || 0), 0);
    const totalStockOut = stock.reduce((s, m) => s + (m.out || 0), 0);

    const boxStocks = await BoxStock.find()
      .populate("box", "name")
      .populate("product", "name unit")
      .lean();

    res.json({
      movements: allMovements,
      supplies,
      batches,
      expenses,
      stock,
      stats: {
        totalIn,
        totalOut,
        totalStockIn,
        totalStockOut,
        cashBalance: totalIn - totalOut,
        totalMovements: allMovements.length,
        suppliesCount: supplies.length,
        batchesCount: batches.length,
        expensesCount: expenses.length,
        stockCount: stock.length,
      },
      boxStocks: boxStocks
        .filter((s) => s.product)
        .map((s) => ({
          box: s.box?.name || "—",
          product: s.product?.name || "—",
          quantity: s.quantity,
          unit: s.product?.unit || "",
        })),
      appliedFilter: {
        from: dateFilter.date?.$gte || null,
        to: dateFilter.date?.$lte || null,
        fromCairo: from || null,
        toCairo: to || null,
        matchedCasesCount: matchedCaseIds.length,
        matchedBatchesCount: batchIdsFromCases.length,
      },
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   🗑️ DELETE /:kind/:id — حذف حركة من صفحة الحركات
   يوجّه الحذف للـ endpoint الصح حسب النوع
   ============================================================ */
router.delete(
  "/:kind/:id",
  protect,
  requirePermission("movements.delete"),
  async (req, res) => {
    try {
      const { kind, id } = req.params;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ message: "معرّف غير صحيح" });
      }

      /* ---------- توريدات / مخزون عيني (تبرع عيني) ---------- */
      if (kind === "supplies" || kind === "stock") {
        /* ممكن يكون تبرع نقدي أو عيني أو تحويل وارد */
        const cash = await Donation.findById(id);
        if (cash) {
          const donorDoc = await Donation.findById(id)
            .populate("donor", "name")
            .lean();
          await Donation.findByIdAndDelete(id);
          await logAction(req, {
            action: "delete",
            entity: "Donation",
            entityId: id,
            entityName: `حذف تبرع نقدي ${cash.amount} ج — ${
              donorDoc?.donor?.name || "—"
            }`,
            before: { amount: cash.amount, box: cash.box },
          });
          return res.json({ message: "تم حذف التبرع النقدي" });
        }

        const inKind = await InKindDonation.findById(id);
        if (inKind) {
          /* تحقق من كفاية الرصيد قبل الخصم */
          const stockDoc = await BoxStock.findOne({
            box: inKind.box,
            product: inKind.product,
          });
          if (!stockDoc || stockDoc.quantity < inKind.quantity) {
            return res.status(400).json({
              message: `لا يمكن حذف التبرع: الرصيد الحالي ${
                stockDoc?.quantity || 0
              } أقل من الكمية ${inKind.quantity} (تم صرف جزء منها). عدّل الكمية أولاً أو احذف الحركات المرتبطة.`,
            });
          }

          await adjustStock(inKind.box, inKind.product, -inKind.quantity);
          await InKindDonation.findByIdAndDelete(id);

          await logAction(req, {
            action: "delete",
            entity: "InKindDonation",
            entityId: id,
            entityName: `حذف تبرع عيني ${inKind.quantity} ${inKind.unit}`,
            before: {
              product: inKind.product,
              box: inKind.box,
              quantity: inKind.quantity,
            },
          });

          return res.json({ message: "تم حذف دخول المخزون" });
        }

        /* تحويل وارد */
        const transfer = await Transfer.findById(id);
        if (transfer) {
          await Transfer.findByIdAndDelete(id);
          await logAction(req, {
            action: "delete",
            entity: "Transfer",
            entityId: id,
            entityName: `حذف تحويل ${transfer.amount} ج`,
            before: {
              fromBox: transfer.fromBox,
              toBox: transfer.toBox,
              amount: transfer.amount,
            },
          });
          return res.json({ message: "تم حذف التحويل" });
        }

        return res.status(404).json({ message: "الحركة غير موجودة" });
      }

      /* ---------- إذون صرف / مخزون عيني (خروج) ---------- */
      if (kind === "batches") {
        const batch = await BatchDistribution.findById(id);
        if (!batch) return res.status(404).json({ message: "الإذن غير موجود" });

        /* إرجاع المخزون للتبرع العيني */
        if (batch.paymentType === "inKind") {
          if (batch.inKindMode === "bundle" && batch.bundleItems?.length > 0) {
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
              await adjustStock(batch.box, productId, qty);
            }
          } else if (batch.product) {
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
                  await adjustStock(batch.box, productId, qty);
                }
              } else {
                const totalQty = recipients.reduce(
                  (s, r) => s + (r.productQty || 0),
                  0
                );
                if (totalQty > 0) {
                  await adjustStock(batch.box, batch.product, totalQty);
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
                    await adjustStock(
                      batch.box,
                      r.product._id,
                      qtyToReturn
                    );
                  }
                }
              } else {
                await adjustStock(batch.box, batch.product, batch.unitQuantity);
              }
            }
          }
        }

        /* احذف Expense المرتبط (لو موجود) */
        const linkedExpenses = await Expense.find({ batch: batch._id });
        for (const exp of linkedExpenses) {
          await exp.deleteOne();
        }

        await DistributionRecipient.deleteMany({ batch: batch._id });
        await BatchDistribution.findByIdAndDelete(id);

        await logAction(req, {
          action: "delete",
          entity: "Batch",
          entityId: id,
          entityName: `حذف إذن صرف — ${batch.type} ${
            batch.paymentType === "cash" ? `(${batch.totalValue} ج)` : "(عيني)"
          }`,
          before: {
            box: batch.box,
            type: batch.type,
            paymentType: batch.paymentType,
            totalValue: batch.totalValue,
            targetCount: batch.targetCount,
          },
        });

        return res.json({ message: "تم حذف الإذن وإرجاع المخزون" });
      }

      /* ---------- مصروفات ---------- */
      if (kind === "expenses") {
        /* مصروف */
        const exp = await Expense.findById(id);
        if (exp) {
          await Expense.findByIdAndDelete(id);
          await logAction(req, {
            action: "delete",
            entity: "Expense",
            entityId: id,
            entityName: `حذف مصروف ${exp.amount} ج`,
            before: { amount: exp.amount, box: exp.box },
          });
          return res.json({ message: "تم حذف المصروف" });
        }

        /* تحويل صادر */
        const transfer = await Transfer.findById(id);
        if (transfer) {
          await Transfer.findByIdAndDelete(id);
          await logAction(req, {
            action: "delete",
            entity: "Transfer",
            entityId: id,
            entityName: `حذف تحويل ${transfer.amount} ج`,
            before: {
              fromBox: transfer.fromBox,
              toBox: transfer.toBox,
              amount: transfer.amount,
            },
          });
          return res.json({ message: "تم حذف التحويل" });
        }

        return res.status(404).json({ message: "الحركة غير موجودة" });
      }

      return res.status(400).json({ message: "نوع حركة غير مدعوم للحذف" });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;