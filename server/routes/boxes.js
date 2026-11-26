import express from "express";
import mongoose from "mongoose";
import Box, { BoxSettlement } from "../models/Box.js";
import Donation from "../models/Donation.js";
import Transfer from "../models/Transfer.js";
import BatchDistribution from "../models/BatchDistribution.js";
import DistributionRecipient from "../models/DistributionRecipient.js";
import MedicalService from "../models/MedicalService.js";
import Visit from "../models/Visit.js";
import Expense from "../models/Expense.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

/* ============================================================
   Helper: حساب رصيد الخزنة من كل المصادر + التسويات
   ============================================================ */
async function computeBoxBalance(boxOrId) {
  let box;
  let boxId;
  let openingBalance;

  if (boxOrId && boxOrId._id) {
    box = boxOrId;
    boxId = boxOrId._id;
    openingBalance = boxOrId.openingBalance || 0;
  } else {
    boxId = boxOrId;
    box = await Box.findById(boxId);
    if (!box) throw new Error("الخزنة غير موجودة");
    openingBalance = box.openingBalance || 0;
  }

  const [
    donationsAgg,
    transfersOutAgg,
    transfersInAgg,
    batchAgg,
    servicesAgg,
    prescriptionsAgg,
    expensesAgg,
    settlementsAgg,
  ] = await Promise.all([
    Donation.aggregate([
      { $match: { box: boxId } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Transfer.aggregate([
      { $match: { fromBox: boxId } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Transfer.aggregate([
      { $match: { toBox: boxId } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    /* batchesOut: بس النقدي — العيني مش بيخصم نقدي */
    BatchDistribution.aggregate([
      {
        $match: {
          box: boxId,
          paymentType: "cash",
        },
      },
      { $group: { _id: null, total: { $sum: "$totalValue" } } },
    ]),
    MedicalService.aggregate([
      { $match: { box: boxId } },
      { $group: { _id: null, total: { $sum: "$cost" } } },
    ]),
    Visit.aggregate([
      {
        $match: {
          prescriptionBox: boxId,
          prescriptionStatus: "dispensed",
          prescriptionCost: { $gt: 0 },
        },
      },
      { $group: { _id: null, total: { $sum: "$prescriptionCost" } } },
    ]),
    Expense.aggregate([
      { $match: { box: boxId } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    /* 🆕 مجموع فروق التسويات (الموجب يزيد، السالب ينقص) */
    BoxSettlement.aggregate([
      { $match: { box: boxId } },
      { $group: { _id: null, total: { $sum: "$difference" } } },
    ]),
  ]);

  const donationsTotal = donationsAgg[0]?.total || 0;
  const transfersOut = transfersOutAgg[0]?.total || 0;
  const transfersIn = transfersInAgg[0]?.total || 0;
  const batchesOut = batchAgg[0]?.total || 0;
  const medicalServicesOut = servicesAgg[0]?.total || 0;
  const prescriptionsOut = prescriptionsAgg[0]?.total || 0;
  const expensesOut = expensesAgg[0]?.total || 0;
  const settlementsNet = settlementsAgg[0]?.total || 0;

  return {
    donationsTotal,
    transfersOut,
    transfersIn,
    batchesOut,
    medicalServicesOut,
    prescriptionsOut,
    expensesOut,
    settlementsNet,
    currentBalance:
      openingBalance +
      donationsTotal +
      transfersIn -
      transfersOut -
      batchesOut -
      medicalServicesOut -
      prescriptionsOut -
      expensesOut +
      settlementsNet,
  };
}

/* ============================================================
   GET /boxes
   كل الخزائن + الأرصدة الحالية محسوبة من المصدر (شاملة التسويات)
   ============================================================ */
router.get("/", protect, async (req, res) => {
  try {
    const boxes = await Box.find().sort({ createdAt: -1 });

    const result = await Promise.all(
      boxes.map(async (b) => {
        const balance = await computeBoxBalance(b);
        return { ...b.toObject(), ...balance };
      })
    );

    res.json(result);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   POST /boxes
   إضافة خزنة + مبلغ افتتاحي
   ============================================================ */
router.post("/", protect, requirePermission("boxes.edit"), async (req, res) => {
  try {
    const { name, openingBalance, description } = req.body;

    if (!name || !name.trim())
      return res.status(400).json({ message: "اسم الخزنة مطلوب" });

    const box = await Box.create({
      name: name.trim(),
      openingBalance: Number(openingBalance) || 0,
      description: description?.trim() || "",
      createdBy: req.user.id,
    });

    await logAction(req, {
      action: "create",
      entity: "Box",
      entityId: box._id,
      entityName: box.name,
      after: {
        name: box.name,
        openingBalance: box.openingBalance,
        description: box.description,
      },
    });

    res.json(box);
  } catch (e) {
    if (e.code === 11000)
      return res.status(400).json({ message: "اسم الخزنة موجود بالفعل" });
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   GET /boxes/:id
   بيانات خزنة واحدة + رصيدها الحالي
   ============================================================ */
router.get("/:id", protect, async (req, res) => {
  try {
    const box = await Box.findById(req.params.id);
    if (!box) return res.status(404).json({ message: "الخزنة غير موجودة" });

    const balance = await computeBoxBalance(box);
    res.json({ ...box.toObject(), ...balance });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   PUT /boxes/:id
   تعديل بيانات الخزنة
   ============================================================ */
router.put(
  "/:id",
  protect,
  requirePermission("boxes.edit"),
  async (req, res) => {
    try {
      const { name, openingBalance, description } = req.body;

      const box = await Box.findById(req.params.id);
      if (!box) return res.status(404).json({ message: "الخزنة غير موجودة" });

      const before = {
        name: box.name,
        openingBalance: box.openingBalance,
        description: box.description,
      };

      if (name !== undefined) {
        if (!name.trim())
          return res.status(400).json({ message: "اسم الخزنة مطلوب" });

        if (name.trim() !== box.name) {
          const exists = await Box.findOne({ name: name.trim() });
          if (exists && exists._id.toString() !== box._id.toString())
            return res.status(400).json({ message: "اسم الخزنة موجود بالفعل" });
        }
        box.name = name.trim();
      }

      if (openingBalance !== undefined)
        box.openingBalance = Number(openingBalance) || 0;

      if (description !== undefined)
        box.description = description?.trim() || "";

      await box.save();

      await logAction(req, {
        action: "update",
        entity: "Box",
        entityId: box._id,
        entityName: box.name,
        before,
        after: {
          name: box.name,
          openingBalance: box.openingBalance,
          description: box.description,
        },
      });

      res.json(box);
    } catch (e) {
      if (e.code === 11000)
        return res.status(400).json({ message: "اسم الخزنة موجود بالفعل" });
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   POST /boxes/:id/settle
   🆕 عمل تسوية جديدة للخزنة
   ============================================================ */
router.post(
  "/:id/settle",
  protect,
  requirePermission("boxes.edit"),
  async (req, res) => {
    try {
      const { actualBalance, reason, note, attachments } = req.body;

      const box = await Box.findById(req.params.id);
      if (!box) return res.status(404).json({ message: "الخزنة غير موجودة" });

      const actual = Number(actualBalance);
      if (!Number.isFinite(actual) || actual < 0) {
        return res
          .status(400)
          .json({ message: "الرصيد الفعلي غير صالح — لازم يكون رقم موجب" });
      }

      /* نحسب الرصيد الدفتري الحقيقي (بدون فلاتر) */
      const { currentBalance: systemBalance } = await computeBoxBalance(box);

      const difference = actual - systemBalance;

      const settlement = await BoxSettlement.create({
        box: box._id,
        date: new Date(),
        systemBalance,
        actualBalance: actual,
        difference,
        reason: reason?.trim() || "",
        note: note?.trim() || "",
        attachments: Array.isArray(attachments) ? attachments : [],
        createdBy: req.user.id,
      });

      await logAction(req, {
        action: "create",
        entity: "BoxSettlement",
        entityId: settlement._id,
        entityName: `تسوية خزنة: ${box.name}`,
        after: {
          box: box.name,
          systemBalance,
          actualBalance: actual,
          difference,
          reason: settlement.reason,
        },
      });

      res.json({
        message: "تم حفظ التسوية بنجاح",
        settlement,
        systemBalance,
        actualBalance: actual,
        difference,
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   GET /boxes/:id/settlements
   🆕 سجل التسويات لخزنة معينة
   ============================================================ */
router.get("/:id/settlements", protect, async (req, res) => {
  try {
    const settlements = await BoxSettlement.find({ box: req.params.id })
      .populate("createdBy", "username name")
      .sort({ date: -1 });

    res.json(settlements);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

/* ============================================================
   DELETE /boxes/:id/settlements/:settlementId
   🆕 حذف تسوية (لو اتعملت بالغلط) — يعيد حساب الرصيد تلقائياً
   ============================================================ */
router.delete(
  "/:id/settlements/:settlementId",
  protect,
  requirePermission("boxes.edit"),
  async (req, res) => {
    try {
      const settlement = await BoxSettlement.findOne({
        _id: req.params.settlementId,
        box: req.params.id,
      });
      if (!settlement)
        return res.status(404).json({ message: "التسوية غير موجودة" });

      await logAction(req, {
        action: "delete",
        entity: "BoxSettlement",
        entityId: settlement._id,
        entityName: `حذف تسوية خزنة`,
        before: {
          systemBalance: settlement.systemBalance,
          actualBalance: settlement.actualBalance,
          difference: settlement.difference,
          reason: settlement.reason,
        },
      });

      await settlement.deleteOne();

      res.json({ message: "تم حذف التسوية" });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   GET /boxes/:id/statement
   كشف حساب تفصيلي + فلاتر + التسويات
   ============================================================ */
router.get(
  "/:id/statement",
  protect,
  requirePermission("boxes.statement"),
  async (req, res) => {
    try {
      const { from, to, needLevel, area, village, q } = req.query;

      const box = await Box.findById(req.params.id);
      if (!box) return res.status(404).json({ message: "الخزنة غير موجودة" });

      /* فلتر التاريخ العام */
      const dateFilter = {};
      if (from || to) {
        dateFilter.date = {};
        if (from) dateFilter.date.$gte = new Date(from);
        if (to)
          dateFilter.date.$lte = new Date(new Date(to).setHours(23, 59, 59));
      }

      /* فلتر تاريخ صرف الدواء */
      const prescriptionDateFilter = {};
      if (from || to) {
        prescriptionDateFilter.prescriptionDispensedAt = {};
        if (from)
          prescriptionDateFilter.prescriptionDispensedAt.$gte = new Date(from);
        if (to)
          prescriptionDateFilter.prescriptionDispensedAt.$lte = new Date(
            new Date(to).setHours(23, 59, 59)
          );
      }

      const [
        donations,
        transfersOut,
        transfersIn,
        batches,
        services,
        prescriptions,
        expenses,
        settlements, // 🆕
      ] = await Promise.all([
        Donation.find({ box: box._id, ...dateFilter })
          .populate("donor", "name phone")
          .sort({ date: 1 }),
        Transfer.find({ fromBox: box._id, ...dateFilter })
          .populate("toBox", "name")
          .sort({ date: 1 }),
        Transfer.find({ toBox: box._id, ...dateFilter })
          .populate("fromBox", "name")
          .sort({ date: 1 }),
        BatchDistribution.find({ box: box._id, ...dateFilter }).sort({
          date: 1,
        }),
        MedicalService.find({ box: box._id, ...dateFilter })
          .populate({
            path: "visit",
            select: "visitNumber patient",
            populate: { path: "patient", select: "name" },
          })
          .populate("patient", "name")
          .sort({ date: 1 }),
        /* اشتراط prescriptionCost > 0 عشان الروشتات الملغاة ما تظهرش */
        Visit.find({
          prescriptionBox: box._id,
          prescriptionStatus: "dispensed",
          prescriptionCost: { $gt: 0 },
          ...prescriptionDateFilter,
        })
          .populate("patient", "name")
          .sort({ prescriptionDispensedAt: 1 }),
        Expense.find({ box: box._id, ...dateFilter })
          .populate("case", "name phone nationalId")
          .populate("createdBy", "username")
          .sort({ date: 1 }),
        /* 🆕 التسويات */
        BoxSettlement.find({ box: box._id, ...dateFilter })
          .populate("createdBy", "username")
          .sort({ date: 1 }),
      ]);

      const movements = [];

      /* ===== التبرعات ===== */
      donations.forEach((d) => {
        movements.push({
          date: d.date,
          type: "تبرع",
          donor: d.donor?.name,
          phone: d.donor?.phone,
          relatedBox: null,
          in: d.amount,
          out: 0,
          note: d.note,
        });
      });

      /* ===== التحويلات ===== */
      transfersOut.forEach((t) => {
        movements.push({
          date: t.date,
          type: "تحويل صادر",
          donor: null,
          phone: null,
          relatedBox: t.toBox?.name,
          in: 0,
          out: t.amount,
          note: t.reason,
        });
      });

      transfersIn.forEach((t) => {
        movements.push({
          date: t.date,
          type: "تحويل وارد",
          donor: null,
          phone: null,
          relatedBox: t.fromBox?.name,
          in: t.amount,
          out: 0,
          note: t.reason,
        });
      });

      /* ===== إذون الصرف الجماعي ===== */
      const hasRecipientFilter = !!(needLevel || area || village || q);

      for (const b of batches) {
        let recipients = [];
        let filteredTotalValue = b.totalValue;
        let filteredTargetCount = b.targetCount;

        if (b.type === "recipients" || b.type === "single") {
          const rawRecipients = await DistributionRecipient.find({
            batch: b._id,
          })
            .populate({
              path: "beneficiary",
              select:
                "name phone nationalId address maritalStatus childrenCount needLevel village area",
              populate: { path: "area", select: "name" },
            })
            .populate("product", "name unit type");

          recipients = rawRecipients.filter((r) => {
            const c = r.beneficiary;
            if (!c) return false;
            if (needLevel && c.needLevel !== needLevel) return false;
            if (area && c.area?._id?.toString() !== area) return false;
            if (village && c.village !== village) return false;
            if (q) {
              const qq = q.toLowerCase();
              const haystack = `${c.name || ""} ${c.phone || ""} ${
                c.nationalId || ""
              }`.toLowerCase();
              if (!haystack.includes(qq)) return false;
            }
            return true;
          });

          if (hasRecipientFilter) {
            const filteredSum = recipients.reduce(
              (s, r) => s + (r.shareAmount || 0),
              0
            );
            filteredTotalValue =
              b.paymentType === "cash" ? filteredSum : b.totalValue;
            filteredTargetCount = recipients.length;

            if (recipients.length === 0) continue;
          }
        } else {
          if (hasRecipientFilter) continue;
        }

        const itemsSummary = (b.items || [])
          .map((it) => `${it.name} ×${it.qty}`)
          .join("، ");

        const categoryLabel = b.category === "meals" ? "وجبات" : "عام";
        const paymentLabel = b.paymentType === "cash" ? "نقدي" : "عيني";
        const typeLabel =
          b.type === "internal"
            ? "صرف داخلي"
            : b.type === "single"
            ? "صرف على مستفيد"
            : "إذن صرف جماعي";

        let note = "";
        if (b.type === "internal") {
          note = `${b.activity || "نشاط"} — ${paymentLabel}`;
        } else if (b.type === "single") {
          note = `مستفيد واحد — ${paymentLabel} — ${Number(
            b.totalValue || 0
          ).toLocaleString()} ج`;
        } else {
          note = `${filteredTargetCount} مستفيد — ${categoryLabel} — ${paymentLabel}${
            itemsSummary ? " — " + itemsSummary : ""
          }`;
        }

        const outAmount = b.paymentType === "cash" ? filteredTotalValue : 0;

        movements.push({
          date: b.date,
          type: typeLabel,
          donor: null,
          phone: null,
          relatedBox: null,
          in: 0,
          out: outAmount,
          note,
          batchId: b._id,
          batchType: b.type,
          category: b.category,
          paymentType: b.paymentType,
          activity: b.activity || null,
          product: b.product?.name || null,
          unitQuantity: b.unitQuantity || 0,
          items: b.items || [],
          attachments: b.attachments || [],
          recipients: recipients.map((r) => ({
            _id: r._id,
            name: r.beneficiary?.name,
            phone: r.beneficiary?.phone,
            nationalId: r.beneficiary?.nationalId,
            maritalStatus: r.beneficiary?.maritalStatus,
            childrenCount: r.beneficiary?.childrenCount,
            needLevel: r.beneficiary?.needLevel,
            village: r.beneficiary?.village,
            area: r.beneficiary?.area?.name || null,
            areaId: r.beneficiary?.area?._id || null,
            unitsCount: r.unitsCount,
            shareAmount: r.shareAmount,
            productQty: r.productQty,
            productUnit: r.productUnit,
            received: r.received,
            receivedAt: r.receivedAt,
          })),
        });
      }

      /* ===== الخدمات الطبية ===== */
      const serviceLabels = {
        treatment: "علاج",
        lab: "تحليل",
        radiology: "أشعة",
        surgery: "عملية",
      };

      services.forEach((s) => {
        const visitNote = s.visit?.visitNumber
          ? `كشف #${s.visit.visitNumber}`
          : "";
        const patientNote = s.patient?.name ? ` — ${s.patient.name}` : "";
        const descNote = s.description ? ` — ${s.description}` : "";
        movements.push({
          date: s.date,
          type: serviceLabels[s.type] || "خدمة طبية",
          donor: null,
          phone: null,
          relatedBox: null,
          in: 0,
          out: s.cost,
          note: `${visitNote}${patientNote}${descNote}`.trim() || "خدمة طبية",
          serviceId: s._id,
          visitId: s.visit?._id,
        });
      });

      /* ===== صرف الدواء ===== */
      prescriptions.forEach((v) => {
        if (!v.prescriptionCost || v.prescriptionCost <= 0) return;

        const drugs = (v.prescription || []).map((p) => p.drugName).join(" + ");
        const patientNote = v.patient?.name ? ` — ${v.patient.name}` : "";
        const drugsNote = drugs ? ` — ${drugs}` : "";
        movements.push({
          date: v.prescriptionDispensedAt,
          type: "صرف دواء",
          donor: null,
          phone: null,
          relatedBox: null,
          in: 0,
          out: v.prescriptionCost,
          note: `كشف #${v.visitNumber}${patientNote}${drugsNote}`,
          visitId: v._id,
          visitNumber: v.visitNumber,
        });
      });

      /* ===== المصروفات ===== */
      const expenseCategoryLabels = {
        general: "عام",
        food: "إطعام",
        medicine: "أدوية",
        clothes: "ملابس",
        rent: "إيجار",
        utilities: "فواتير",
        education: "تعليم",
        medical: "علاج",
        other: "أخرى",
      };

      expenses.forEach((e) => {
        movements.push({
          date: e.date,
          type: e.case ? "مصروف على حالة" : "مصروف",
          donor: null,
          phone: null,
          relatedBox: null,
          in: 0,
          out: e.amount,
          note: `${e.description}${
            e.category ? " (" + expenseCategoryLabels[e.category] + ")" : ""
          }${e.case ? " — " + e.case.name : ""}`,
          expenseId: e._id,
          category: e.category,
          caseId: e.case?._id || null,
          caseName: e.case?.name || null,
          attachments: e.attachments || [],
          createdBy: e.createdBy?.username,
        });
      });

      /* ===== 🆕 التسويات ===== */
      settlements.forEach((s) => {
        const diff = s.difference;
        const isExcess = diff > 0; // زيادة في الخزنة
        const isShort = diff < 0; // عجز
        const isMatch = diff === 0; // مطابق

        let note = "";
        if (isMatch) {
          note = "الرصيد مطابق — لا يوجد فرق";
        } else if (isExcess) {
          note = `زيادة ${Math.abs(diff).toLocaleString("ar-EG")} ج عن الرصيد الدفتري`;
        } else {
          note = `عجز ${Math.abs(diff).toLocaleString("ar-EG")} ج عن الرصيد الدفتري`;
        }

        movements.push({
          date: s.date,
          type: "تسوية خزنة",
          donor: null,
          phone: null,
          relatedBox: null,
          // الزيادة بتتسجل وارد، العجز بيتسجل صادر
          in: isExcess ? Math.abs(diff) : 0,
          out: isShort ? Math.abs(diff) : 0,
          note,

          // بيانات تفصيلية للـ UI
          settlementId: s._id,
          systemBalance: s.systemBalance,
          actualBalance: s.actualBalance,
          difference: diff,
          settlementReason: s.reason,
          settlementNote: s.note,
          attachments: s.attachments || [],
          createdBy: s.createdBy?.username,
        });
      });

      /* ترتيب حسب التاريخ */
      movements.sort((a, b) => new Date(a.date) - new Date(b.date));

      /* حساب الرصيد المتحرك */
      let running = box.openingBalance;
      const statement = movements.map((m) => {
        running += m.in - m.out;
        return { ...m, balance: running };
      });

      const totalIn = movements.reduce((s, m) => s + m.in, 0);
      const totalOut = movements.reduce((s, m) => s + m.out, 0);

      /* 🆕 إحصائيات التسويات في العرض الحالي */
      const settlementMovements = movements.filter(
        (m) => m.type === "تسوية خزنة"
      );
      const settlementsCount = settlementMovements.length;
      const settlementsNet = settlementMovements.reduce(
        (s, m) => s + (m.difference || 0),
        0
      );

      res.json({
        box: { name: box.name, openingBalance: box.openingBalance },
        openingBalance: box.openingBalance,
        totalIn,
        totalOut,
        closingBalance: running,
        statement,
        settlementsCount, // 🆕
        settlementsNet, // 🆕
        filters: {
          from: from || null,
          to: to || null,
          needLevel: needLevel || null,
          area: area || null,
          village: village || null,
          q: q || null,
        },
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   DELETE /boxes/:id
   حذف خزنة + جميع حركاتها + التسويات
   ============================================================ */
router.delete(
  "/:id",
  protect,
  requirePermission("boxes.edit"),
  async (req, res) => {
    try {
      const box = await Box.findById(req.params.id);
      if (!box) return res.status(404).json({ message: "الخزنة غير موجودة" });

      const [
        donationsCount,
        transfersOutCount,
        transfersInCount,
        batches,
        servicesCount,
        visitsCount,
        expensesCount,
        settlementsCount, // 🆕
      ] = await Promise.all([
        Donation.countDocuments({ box: box._id }),
        Transfer.countDocuments({ fromBox: box._id }),
        Transfer.countDocuments({ toBox: box._id }),
        BatchDistribution.find({ box: box._id }).select("_id"),
        MedicalService.countDocuments({ box: box._id }),
        Visit.countDocuments({ prescriptionBox: box._id }),
        Expense.countDocuments({ box: box._id }),
        BoxSettlement.countDocuments({ box: box._id }), // 🆕
      ]);

      const batchIds = batches.map((b) => b._id);

      await Promise.all([
        Donation.deleteMany({ box: box._id }),
        Transfer.deleteMany({
          $or: [{ fromBox: box._id }, { toBox: box._id }],
        }),
        Expense.deleteMany({ box: box._id }),
        MedicalService.deleteMany({ box: box._id }),
        BoxSettlement.deleteMany({ box: box._id }), // 🆕
        Visit.updateMany(
          { prescriptionBox: box._id },
          {
            $set: {
              prescriptionBox: null,
              prescriptionStatus: "pending",
              prescriptionCost: 0,
              prescriptionDispensedAt: null,
              prescriptionDispensedBy: null,
            },
          }
        ),
      ]);

      if (batchIds.length > 0) {
        await DistributionRecipient.deleteMany({
          batch: { $in: batchIds },
        });
        await BatchDistribution.deleteMany({ box: box._id });
      }

      await box.deleteOne();

      await logAction(req, {
        action: "delete",
        entity: "Box",
        entityId: box._id,
        entityName: box.name,
        before: {
          name: box.name,
          openingBalance: box.openingBalance,
          description: box.description,
          donationsCount,
          transfersOutCount,
          transfersInCount,
          batchesCount: batchIds.length,
          servicesCount,
          visitsCount,
          expensesCount,
          settlementsCount, // 🆕
        },
      });

      res.json({
        message: "تم حذف الخزنة وجميع حركاتها",
        deleted: {
          donations: donationsCount,
          transfersOut: transfersOutCount,
          transfersIn: transfersInCount,
          batches: batchIds.length,
          services: servicesCount,
          visitsUnlinked: visitsCount,
          expenses: expensesCount,
          settlements: settlementsCount, // 🆕
        },
      });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;