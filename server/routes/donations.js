import express from "express";
import mongoose from "mongoose";
import Donation from "../models/Donation.js";
import InKindDonation from "../models/InKindDonation.js";
import Donor from "../models/Donor.js";
import Box from "../models/Box.js";
import Product from "../models/Product.js";
import BoxStock from "../models/BoxStock.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";
import { adjustStock } from "../helpers/stock.js";

const router = express.Router();

/* ============================================================
   helper: تحقق من صحة ObjectId
   ============================================================ */
const isValidId = (id) => mongoose.isValidObjectId(id);

/* ============================================================
   helper: جلب وحدة المنتج (للاحتياط)
   ============================================================ */
async function getProductUnit(productId) {
  const p = await Product.findById(productId).select("unit");
  return p?.unit || "";
}

/* ============================================================
   ➕ POST / — تسجيل تبرع (نقدي أو عيني)
   الصلاحية: donations.create
   ============================================================ */
router.post(
  "/",
  protect,
  requirePermission("donations.create"),
  async (req, res) => {
    try {
      const {
        type = "cash",
        donor,
        box,
        amount,
        note,
        product,
        quantity,
        unit,
        date,
      } = req.body;

      if (!donor) return res.status(400).json({ message: "اختر المتبرع" });
      if (!box) return res.status(400).json({ message: "اختر الخزنة" });

      const [donorExists, boxExists] = await Promise.all([
        Donor.findById(donor),
        Box.findById(box),
      ]);
      if (!donorExists)
        return res.status(404).json({ message: "المتبرع غير موجود" });
      if (!boxExists)
        return res.status(404).json({ message: "الخزنة غير موجودة" });

      /* ---------- تبرع نقدي ---------- */
      if (type === "cash") {
        if (!amount || Number(amount) <= 0)
          return res.status(400).json({ message: "المبلغ غير صحيح" });

        const d = await Donation.create({
          donor,
          box,
          amount: Number(amount),
          note: note?.trim() || "",
          date: date ? new Date(date) : new Date(),
          createdBy: req.user.id,
        });

        await logAction(req, {
          action: "create",
          entity: "Donation",
          entityId: d._id,
          entityName: `تبرع نقدي ${d.amount.toLocaleString()} ج — ${donorExists.name}`,
          after: {
            type: "cash",
            donor: donorExists.name,
            box: boxExists.name,
            amount: d.amount,
            note: d.note,
          },
        });

        const populated = await d.populate([
          { path: "donor", select: "name phone" },
          { path: "box", select: "name" },
        ]);
        return res.json({ type: "cash", donation: populated });
      }

      /* ---------- تبرع عيني ---------- */
      if (type === "inKind") {
        if (!product) return res.status(400).json({ message: "اختر المنتج" });
        if (!quantity || Number(quantity) <= 0)
          return res.status(400).json({ message: "الكمية غير صحيحة" });

        const productDoc = await Product.findById(product);
        if (!productDoc)
          return res.status(404).json({ message: "المنتج غير موجود" });

        const qty = Number(quantity);

        /* 1) أنشئ التبرع */
        const donation = await InKindDonation.create({
          donor,
          product,
          box,
          quantity: qty,
          unit: unit || productDoc.unit,
          note: note?.trim() || "",
          date: date ? new Date(date) : new Date(),
          createdBy: req.user.id,
        });

        /* 2) حدّث الرصيد */
        try {
          await BoxStock.findOneAndUpdate(
            { box, product },
            { $inc: { quantity: qty } },
            { upsert: true, new: true }
          );
        } catch (stockErr) {
          /* rollback: امسح التبرع لو تحديث الرصيد فشل */
          await InKindDonation.findByIdAndDelete(donation._id);
          throw stockErr;
        }

        await logAction(req, {
          action: "create",
          entity: "InKindDonation",
          entityId: donation._id,
          entityName: `${productDoc.name} — ${qty} ${productDoc.unit} من ${donorExists.name}`,
          after: {
            type: "inKind",
            donor: donorExists.name,
            product: productDoc.name,
            box: boxExists.name,
            quantity: qty,
            unit: donation.unit,
            note: donation.note,
          },
        });

        const populated = await donation.populate([
          { path: "donor", select: "name phone" },
          { path: "product", select: "name unit category" },
          { path: "box", select: "name" },
        ]);

        return res.json({ type: "inKind", donation: populated });
      }

      return res.status(400).json({ message: "نوع التبرع غير صحيح" });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   📋 GET / — كل التبرعات (نقدي + عيني مع بعض)
   الصلاحية: donations.create (زي ما هو)
   ============================================================ */
router.get(
  "/",
  protect,
  requirePermission("donations.create"),
  async (req, res) => {
    try {
      const [cash, inKind] = await Promise.all([
        Donation.find()
          .populate("donor", "name phone")
          .populate("box", "name")
          .populate("createdBy", "username")
          .populate("updatedBy", "username")
          .sort({ date: -1 })
          .limit(100),
        InKindDonation.find()
          .populate("donor", "name phone")
          .populate("product", "name unit category")
          .populate("box", "name")
          .populate("createdBy", "username")
          .populate("updatedBy", "username")
          .sort({ date: -1 })
          .limit(100),
      ]);

      const merged = [
        ...cash.map((d) => ({
          _id: d._id,
          type: "cash",
          date: d.date,
          donor: d.donor,
          box: d.box,
          amount: d.amount,
          note: d.note,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          createdBy: d.createdBy,
          updatedBy: d.updatedBy,
        })),
        ...inKind.map((d) => ({
          _id: d._id,
          type: "inKind",
          date: d.date,
          donor: d.donor,
          box: d.box,
          product: d.product,
          quantity: d.quantity,
          unit: d.unit,
          note: d.note,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          createdBy: d.createdBy,
          updatedBy: d.updatedBy,
        })),
      ].sort((a, b) => new Date(b.date) - new Date(a.date));

      res.json(merged);
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   🔍 GET /:id — جلب تبرع واحد (للتعديل)
   الصلاحية: donations.create
   ⚠️ لازم يكون قبل PUT /:id
   ============================================================ */
router.get(
  "/:id",
  protect,
  requirePermission("donations.create"),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidId(id))
        return res.status(400).json({ message: "معرّف غير صحيح" });

      /* نقدي */
      let doc = await Donation.findById(id)
        .populate("donor", "name phone")
        .populate("box", "name");

      if (doc) {
        return res.json({ type: "cash", ...doc.toObject() });
      }

      /* عيني */
      doc = await InKindDonation.findById(id)
        .populate("donor", "name phone")
        .populate("product", "name unit category")
        .populate("box", "name");

      if (!doc) return res.status(404).json({ message: "التبرع غير موجود" });

      return res.json({ type: "inKind", ...doc.toObject() });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   ✏️ PUT /:id — تعديل تبرع (نقدي أو عيني)
   الصلاحية: donations.edit 🆕
   ============================================================ */
router.put(
  "/:id",
  protect,
  requirePermission("donations.edit"),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidId(id))
        return res.status(400).json({ message: "معرّف غير صحيح" });

      const {
        type,
        donor,
        box,
        amount,
        note,
        product,
        quantity,
        unit,
        date,
      } = req.body;

      /* --- 1) هات التبرع (نقدي أو عيني) --- */
      let doc = await Donation.findById(id);
      let isCash = true;
      if (!doc) {
        doc = await InKindDonation.findById(id);
        isCash = false;
      }
      if (!doc) return res.status(404).json({ message: "التبرع غير موجود" });

      /* --- 2) منع تغيير النوع --- */
      const newType = type || (isCash ? "cash" : "inKind");
      if ((isCash && newType !== "cash") || (!isCash && newType !== "inKind")) {
        return res.status(400).json({
          message: "لا يمكن تغيير نوع التبرع. احذفه وأضف تبرعاً جديداً.",
        });
      }

      /* --- 3) تحقق من المتبرع والخزنة --- */
      const finalDonor = donor || doc.donor;
      const finalBox = box || doc.box;

      const [donorExists, boxExists] = await Promise.all([
        Donor.findById(finalDonor),
        Box.findById(finalBox),
      ]);
      if (!donorExists)
        return res.status(404).json({ message: "المتبرع غير موجود" });
      if (!boxExists)
        return res.status(404).json({ message: "الخزنة غير موجودة" });

      const before = doc.toObject();

      /* ==================== تبرع نقدي ==================== */
      if (isCash) {
        if (amount !== undefined && Number(amount) <= 0)
          return res.status(400).json({ message: "المبلغ غير صحيح" });

        if (donor) doc.donor = donor;
        if (box) doc.box = box;
        if (amount !== undefined) doc.amount = Number(amount);
        if (note !== undefined) doc.note = note?.trim() || "";
        if (date) doc.date = new Date(date);
        doc.updatedBy = req.user.id;

        await doc.save();

        await logAction(req, {
          action: "update",
          entity: "Donation",
          entityId: doc._id,
          entityName: `تعديل تبرع نقدي ${doc.amount.toLocaleString()} ج — ${donorExists.name}`,
          before: {
            donor: before.donor,
            box: before.box,
            amount: before.amount,
            note: before.note,
            date: before.date,
          },
          after: {
            donor: doc.donor,
            box: doc.box,
            amount: doc.amount,
            note: doc.note,
            date: doc.date,
          },
        });

        const populated = await doc.populate([
          { path: "donor", select: "name phone" },
          { path: "box", select: "name" },
        ]);

        return res.json({ type: "cash", donation: populated });
      }

      /* ==================== تبرع عيني ==================== */
      const finalProduct = product || doc.product;
      const productDoc = await Product.findById(finalProduct);
      if (!productDoc)
        return res.status(404).json({ message: "المنتج غير موجود" });

      if (quantity !== undefined && Number(quantity) <= 0)
        return res.status(400).json({ message: "الكمية غير صحيحة" });

      const oldBox = String(doc.box);
      const oldProduct = String(doc.product);
      const oldQty = doc.quantity;

      const newBox = box ? String(box) : oldBox;
      const newProduct = product ? String(product) : oldProduct;
      const newQty = quantity !== undefined ? Number(quantity) : oldQty;

      const samePlace = oldBox === newBox && oldProduct === newProduct;

      /* 4-a) تحقق من كفاية الرصيد قبل أي خصم */
      if (!samePlace) {
        // هننقل: لازم الرصيد القديم كافي
        const oldStock = await BoxStock.findOne({
          box: oldBox,
          product: oldProduct,
        });
        if (!oldStock || oldStock.quantity < oldQty) {
          return res.status(400).json({
            message: `لا يمكن نقل التبرع: الرصيد الحالي ${
              oldStock?.quantity || 0
            } أقل من الكمية ${oldQty} (تم صرف جزء منها)`,
          });
        }
      } else if (newQty < oldQty) {
        // نفس المكان لكن الكمية قلت: لازم الرصيد كافي للخصم
        const stock = await BoxStock.findOne({
          box: oldBox,
          product: oldProduct,
        });
        const needToRemove = oldQty - newQty;
        if (!stock || stock.quantity < needToRemove) {
          return res.status(400).json({
            message: `لا يمكن تقليل الكمية: الرصيد الحالي ${
              stock?.quantity || 0
            } غير كافي لخصم ${needToRemove}`,
          });
        }
      }

      /* 4-b) طبّق التعديلات على المخزون */
      if (samePlace) {
        const delta = newQty - oldQty; // موجب = زيادة، سالب = نقص
        if (delta !== 0) {
          await adjustStock(oldBox, oldProduct, delta);
        }
      } else {
        // اخصم من القديم وأضف للجديد
        await adjustStock(oldBox, oldProduct, -oldQty);
        await adjustStock(newBox, newProduct, newQty);
      }

      /* 4-c) حدّث المستند */
      if (donor) doc.donor = donor;
      if (box) doc.box = box;
      if (product) doc.product = product;
      if (quantity !== undefined) doc.quantity = newQty;
      if (unit !== undefined) doc.unit = unit || productDoc.unit;
      if (note !== undefined) doc.note = note?.trim() || "";
      if (date) doc.date = new Date(date);
      doc.updatedBy = req.user.id;

      await doc.save();

      await logAction(req, {
        action: "update",
        entity: "InKindDonation",
        entityId: doc._id,
        entityName: `تعديل تبرع عيني — ${productDoc.name}`,
        before: {
          donor: before.donor,
          box: before.box,
          product: before.product,
          quantity: before.quantity,
          unit: before.unit,
          note: before.note,
          date: before.date,
        },
        after: {
          donor: doc.donor,
          box: doc.box,
          product: doc.product,
          quantity: doc.quantity,
          unit: doc.unit,
          note: doc.note,
          date: doc.date,
        },
      });

      const populated = await doc.populate([
        { path: "donor", select: "name phone" },
        { path: "product", select: "name unit category" },
        { path: "box", select: "name" },
      ]);

      return res.json({ type: "inKind", donation: populated });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

/* ============================================================
   🗑️ DELETE /:id — حذف تبرع (نقدي أو عيني)
   الصلاحية: donations.delete 🆕
   ============================================================ */
router.delete(
  "/:id",
  protect,
  requirePermission("donations.delete"),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!isValidId(id))
        return res.status(400).json({ message: "معرّف غير صحيح" });

      /* ---------- نقدي ---------- */
      const cash = await Donation.findById(id);
      if (cash) {
        const donorDoc = await Donor.findById(cash.donor).select("name");
        await Donation.findByIdAndDelete(id);

        await logAction(req, {
          action: "delete",
          entity: "Donation",
          entityId: cash._id,
          entityName: `حذف تبرع نقدي ${cash.amount.toLocaleString()} ج — ${
            donorDoc?.name || "—"
          }`,
          before: {
            donor: cash.donor,
            box: cash.box,
            amount: cash.amount,
            note: cash.note,
            date: cash.date,
          },
        });

        return res.json({ type: "cash", deleted: true });
      }

      /* ---------- عيني ---------- */
      const inKind = await InKindDonation.findById(id);
      if (!inKind)
        return res.status(404).json({ message: "التبرع غير موجود" });

      /* تحقق إن الرصيد كافي لخصم الكمية */
      const stock = await BoxStock.findOne({
        box: inKind.box,
        product: inKind.product,
      });
      if (!stock || stock.quantity < inKind.quantity) {
        return res.status(400).json({
          message: `لا يمكن حذف التبرع: الرصيد الحالي ${
            stock?.quantity || 0
          } أقل من الكمية ${inKind.quantity} (تم صرف جزء منها). عدّل الكمية أولاً أو احذف الحركات المرتبطة.`,
        });
      }

      /* اخصم من المخزون */
      await adjustStock(inKind.box, inKind.product, -inKind.quantity);

      const productDoc = await Product.findById(inKind.product).select(
        "name unit"
      );
      const donorDoc = await Donor.findById(inKind.donor).select("name");

      /* امسح التبرع */
      await InKindDonation.findByIdAndDelete(id);

      await logAction(req, {
        action: "delete",
        entity: "InKindDonation",
        entityId: inKind._id,
        entityName: `حذف تبرع عيني — ${productDoc?.name || "—"} (${
          inKind.quantity
        } ${inKind.unit || ""})`,
        before: {
          donor: inKind.donor,
          donorName: donorDoc?.name,
          box: inKind.box,
          product: inKind.product,
          productName: productDoc?.name,
          quantity: inKind.quantity,
          unit: inKind.unit,
          note: inKind.note,
          date: inKind.date,
        },
      });

      return res.json({ type: "inKind", deleted: true });
    } catch (e) {
      res.status(400).json({ message: e.message });
    }
  }
);

export default router;