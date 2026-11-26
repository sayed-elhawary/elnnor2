import BoxStock from "../models/BoxStock.js";

/**
 * تعدّل رصيد منتج في خزنة بأمان.
 *
 * @param {String|ObjectId} boxId      - معرّف الخزنة
 * @param {String|ObjectId} productId  - معرّف المنتج
 * @param {Number} deltaQty            - موجب = زيادة، سالب = نقص
 * @returns {Promise<BoxStock>}
 * @throws {Error} لو الرصيد مش كافي للخصم
 */
export async function adjustStock(boxId, productId, deltaQty) {
  /* ---------- validation ---------- */
  if (!boxId) throw new Error("معرّف الخزنة مطلوب");
  if (!productId) throw new Error("معرّف المنتج مطلوب");

  const delta = Number(deltaQty);
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error("قيمة التعديل غير صحيحة");
  }

  /* ---------- جلب الرصيد الحالي ---------- */
  const stock = await BoxStock.findOne({ box: boxId, product: productId });

  if (!stock) {
    /* مفيش رصيد مسجّل */
    if (delta < 0) {
      throw new Error("لا يوجد رصيد كافٍ من هذا المنتج في هذه الخزنة");
    }
    /* زيادة على رصيد مش موجود → أنشئه */
    return BoxStock.create({
      box: boxId,
      product: productId,
      quantity: delta,
    });
  }

  /* ---------- التحقق من كفاية الرصيد ---------- */
  const newQty = stock.quantity + delta;
  if (newQty < 0) {
    throw new Error(
      `الرصيد غير كافٍ. المتاح: ${stock.quantity}، المطلوب خصمه: ${Math.abs(
        delta
      )}`
    );
  }

  /* ---------- الحفظ ---------- */
  stock.quantity = newQty;
  await stock.save();
  return stock;
}

/* ============================================================
   helper مساعد: جلب رصيد منتج في خزنة (أو 0 لو مش موجود)
   ============================================================ */
export async function getStock(boxId, productId) {
  const stock = await BoxStock.findOne({ box: boxId, product: productId });
  return stock?.quantity || 0;
}

/* ============================================================
   helper مساعد: التحقق إن الرصيد كافي لخصم معين
   ============================================================ */
export async function hasEnoughStock(boxId, productId, requiredQty) {
  const available = await getStock(boxId, productId);
  return available >= Number(requiredQty);
}