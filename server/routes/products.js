import express from "express";
import Product, { PRODUCT_UNITS } from "../models/Product.js";
import BoxStock from "../models/BoxStock.js";
import { protect, requirePermission } from "../middleware/auth.js";
import { logAction } from "../helpers/audit.js";

const router = express.Router();

router.get("/units", protect, (req, res) => res.json(PRODUCT_UNITS));

router.get("/", protect, requirePermission("donations.create"), async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    const filter = { active: true };
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: "i" } },
        { code: { $regex: q, $options: "i" } },
      ];
    }
    const products = await Product.find(filter).sort({ name: 1 });
    res.json(products);
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

router.post("/", protect, requirePermission("donations.create"), async (req, res) => {
  try {
    const { name, code, unit, category, description, minStock } = req.body;
    if (!name || !name.trim())
      return res.status(400).json({ message: "اسم المنتج مطلوب" });
    if (!unit || !PRODUCT_UNITS.includes(unit))
      return res.status(400).json({ message: "وحدة القياس مطلوبة" });

    const exists = await Product.findOne({ name: name.trim() });
    if (exists) return res.status(400).json({ message: "اسم المنتج موجود بالفعل" });

    const product = await Product.create({
      name: name.trim(),
      code: code?.trim() || "",
      unit,
      category: category?.trim() || "general",
      description: description?.trim() || "",
      minStock: Number(minStock) || 0,
      createdBy: req.user.id,
    });

    await logAction(req, {
      action: "create",
      entity: "Product",
      entityId: product._id,
      entityName: product.name,
      after: { name: product.name, unit: product.unit, category: product.category },
    });

    res.json(product);
  } catch (e) {
    if (e.code === 11000)
      return res.status(400).json({ message: "اسم المنتج موجود بالفعل" });
    res.status(400).json({ message: e.message });
  }
});

router.get("/:id/stocks", protect, requirePermission("donations.create"), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: "المنتج غير موجود" });

    const stocks = await BoxStock.find({ product: product._id })
      .populate("box", "name")
      .sort({ quantity: -1 });

    res.json({
      product,
      totalQuantity: stocks.reduce((s, x) => s + x.quantity, 0),
      stocks,
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

export default router;