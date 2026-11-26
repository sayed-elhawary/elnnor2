import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";

const TYPE_LABELS = {
  cashToCash: { label: "نقدي → نقدي", icon: "💵", desc: "تحويل مبلغ من خزنة إلى خزنة أخرى" },
  cashToProduct: { label: "نقدي → منتج عيني", icon: "📦", desc: "شراء منتج عيني بفلوس من الخزنة" },
};

/* ============================================================
   🕐 جلب الوقت الحالي من الإنترنت (توقيت القاهرة)
   ============================================================ */
const WORLD_TIME_API = "https://worldtimeapi.org/api/timezone/Africa/Cairo";

let cachedCairoISO = null;
let cacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 دقايق (مش ساعة عشان نضمن دقة الوقت)

async function fetchCairoNowISO() {
  const now = Date.now();
  if (cachedCairoISO && now - cacheTime < CACHE_TTL) {
    return cachedCairoISO;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(WORLD_TIME_API, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    /* data.datetime = "2026-10-28T02:30:00.123456+02:00" */
    const iso = data.datetime;

    cachedCairoISO = iso;
    cacheTime = now;
    return iso;
  } catch (e) {
    console.warn(
      "⚠️ فشل جلب الوقت من الإنترنت — السيرفر هيستخدم ساعته:",
      e.message
    );
    return null; // ← لو فشل، نرجع null والسيرفر يستخدم ساعته
  }
}

export default function AddTransfer() {
  const [type, setType] = useState("cashToCash");

  const [boxes, setBoxes] = useState([]);
  const [products, setProducts] = useState([]);

  const [fromBox, setFromBox] = useState("");
  const [toBox, setToBox] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  /* نقدي → منتج */
  const [productId, setProductId] = useState("");
  const [productQty, setProductQty] = useState("");
  const [productUnit, setProductUnit] = useState("");

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const nav = useNavigate();

  /* تحميل الخزائن والمنتجات */
  useEffect(() => {
    api.get("/boxes").then((r) => setBoxes(r.data)).catch(() => {});
    api.get("/products").then((r) => setProducts(r.data)).catch(() => {});
  }, []);

  const fromBoxData = boxes.find((b) => b._id === fromBox);
  const toBoxData = boxes.find((b) => b._id === toBox);
  const productData = products.find((p) => p._id === productId);

  const amountNum = Number(amount) || 0;
  const available = fromBoxData?.currentBalance || 0;
  const exceeds = amountNum > available;

  /* لما يختار منتج → حدد الوحدة */
  useEffect(() => {
    if (productData?.unit) setProductUnit(productData.unit);
  }, [productData]);

  /* تفريغ الحقول عند تغيير النوع */
  useEffect(() => {
    setMsg("");
    setErr("");
    setToBox("");
    setProductId("");
    setProductQty("");
  }, [type]);

  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    if (!fromBox) return setErr("اختر الخزنة المصدر");
    if (amountNum <= 0) return setErr("أدخل مبلغًا أكبر من صفر");
    if (exceeds)
      return setErr(
        `رصيد الخزنة المصدر غير كافٍ. المتاح: ${available.toLocaleString()} ج`
      );

    /* تحقق حسب النوع */
    if (type === "cashToCash") {
      if (!toBox) return setErr("اختر الخزنة الهدف");
      if (fromBox === toBox)
        return setErr("لا يمكن التحويل لنفس الخزنة");
    } else {
      if (!productId) return setErr("اختر المنتج");
      if (!productQty || Number(productQty) <= 0)
        return setErr("أدخل كمية المنتج");
    }

    setLoading(true);
    try {
      /* 🕐 نجيب الوقت الحالي من الإنترنت (أو null لو فشل) */
      const cairoDate = await fetchCairoNowISO();

      const payload = {
        type,
        fromBox,
        amount: amountNum,
        reason: reason.trim() || undefined,
        date: cairoDate || undefined, // ← السيرفر يستخدمه لو موجود
      };

      if (type === "cashToCash") {
        payload.toBox = toBox;
      } else {
        payload.product = productId;
        payload.productQty = Number(productQty);
        payload.productUnit = productUnit;
      }

      await api.post("/transfers", payload);

      if (type === "cashToCash") {
        setMsg(
          `تم تحويل ${amountNum.toLocaleString()} ج من "${fromBoxData?.name}" إلى "${toBoxData?.name}" ✅`
        );
      } else {
        setMsg(
          `تم شراء ${Number(productQty).toLocaleString()} ${productUnit} ${productData?.name} بـ ${amountNum.toLocaleString()} ج من "${fromBoxData?.name}" ✅`
        );
      }

      setAmount("");
      setReason("");
      setProductQty("");

      setTimeout(() => nav("/"), 1200);
    } catch (e) {
      setErr(e.response?.data?.message || "حدث خطأ أثناء العملية");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <Link to="/" className="text-sm text-brand-green-700 hover:underline">
          ← رجوع للداش بورد
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
          حركة مالية
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          تحويل نقدي بين الخزائن أو شراء منتج عيني بفلوس من الخزنة
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-1 bg-brand-yellow-400" />

        {/* نوع الحركة */}
        <div className="p-4 border-b border-gray-100">
          <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-lg">
            {Object.entries(TYPE_LABELS).map(([k, v]) => (
              <button
                key={k}
                type="button"
                onClick={() => setType(k)}
                className={`py-2.5 rounded-md font-bold text-sm transition ${
                  type === k
                    ? "bg-white text-brand-green-900 shadow-sm"
                    : "text-gray-600 hover:text-brand-green-900"
                }`}
              >
                {v.icon} {v.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {TYPE_LABELS[type].desc}
          </p>
        </div>

        <form onSubmit={submit} className="p-6 space-y-5">
          {msg && (
            <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
              {err}
            </div>
          )}

          {/* الخزنة المصدر */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              الخزنة المصدر <span className="text-red-500">*</span>
            </label>
            <select
              value={fromBox}
              onChange={(e) => {
                setFromBox(e.target.value);
                if (toBox === e.target.value) setToBox("");
              }}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            >
              <option value="">— اختر الخزنة —</option>
              {boxes.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} (رصيد: {Number(b.currentBalance).toLocaleString()} ج)
                </option>
              ))}
            </select>
            {fromBoxData && (
              <p className="mt-1.5 text-xs text-gray-500">
                المتاح:{" "}
                <b className="text-brand-green-800">
                  {available.toLocaleString()} ج
                </b>
              </p>
            )}
          </div>

          {/* نقدي → نقدي */}
          {type === "cashToCash" && (
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                الخزنة الهدف <span className="text-red-500">*</span>
              </label>
              <select
                value={toBox}
                onChange={(e) => setToBox(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
              >
                <option value="">— اختر الخزنة —</option>
                {boxes
                  .filter((b) => b._id !== fromBox)
                  .map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} (رصيد: {Number(b.currentBalance).toLocaleString()} ج)
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* نقدي → منتج */}
          {type === "cashToProduct" && (
            <div className="space-y-3 p-4 bg-brand-green-50 rounded-lg border border-brand-green-200">
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  المنتج <span className="text-red-500">*</span>
                </label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                >
                  <option value="">— اختر المنتج —</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
                {products.length === 0 && (
                  <p className="mt-1.5 text-xs text-gray-500">
                    مفيش منتجات — أضف منتج الأول.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    الكمية <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={productQty}
                    onChange={(e) => setProductQty(e.target.value)}
                    placeholder="مثال: 100"
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    الوحدة
                  </label>
                  <input
                    type="text"
                    value={productUnit}
                    onChange={(e) => setProductUnit(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                  />
                </div>
              </div>

              {productData && productQty && Number(productQty) > 0 && amountNum > 0 && (
                <p className="text-xs text-brand-green-800 bg-white border border-brand-green-200 rounded-lg px-3 py-2">
                  هيتسجل: <b>{Number(productQty).toLocaleString()} {productUnit}</b>{" "}
                  {productData.name} بـ <b>{amountNum.toLocaleString()} ج</b>
                </p>
              )}
            </div>
          )}

          {/* المبلغ */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              المبلغ (ج) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              step="1"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
            {exceeds && (
              <p className="mt-1.5 text-xs text-red-600 font-bold">
                المبلغ أكبر من رصيد الخزنة المصدر
              </p>
            )}
          </div>

          {/* السبب */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              {type === "cashToProduct" ? "ملاحظات / تفاصيل الشراء" : "سبب التحويل"}
            </label>
            <input
              type="text"
              placeholder={
                type === "cashToProduct"
                  ? "مثال: شراء رز لشهر رمضان"
                  : "اختياري — مثال: فائض في خزنة الإطعام"
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
          </div>

          {/* معاينة التحويل النقدي */}
          {type === "cashToCash" &&
            fromBoxData &&
            toBoxData &&
            amountNum > 0 &&
            !exceeds && (
              <div className="bg-brand-green-50 border border-brand-green-200 rounded-xl p-4 text-sm">
                <p className="font-bold text-brand-green-900 mb-2">
                  معاينة التحويل
                </p>
                <div className="space-y-1 text-gray-700">
                  <div className="flex justify-between">
                    <span>{fromBoxData.name}</span>
                    <span>
                      {available.toLocaleString()} ج ←{" "}
                      <b className="text-red-600">
                        {(available - amountNum).toLocaleString()} ج
                      </b>
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{toBoxData.name}</span>
                    <span>
                      {Number(toBoxData.currentBalance).toLocaleString()} ج ←{" "}
                      <b className="text-brand-green-700">
                        {(
                          Number(toBoxData.currentBalance) + amountNum
                        ).toLocaleString()}{" "}
                        ج
                      </b>
                    </span>
                  </div>
                </div>
              </div>
            )}

          {/* معاينة شراء منتج */}
          {type === "cashToProduct" &&
            fromBoxData &&
            productData &&
            amountNum > 0 &&
            Number(productQty) > 0 &&
            !exceeds && (
              <div className="bg-brand-green-50 border border-brand-green-200 rounded-xl p-4 text-sm">
                <p className="font-bold text-brand-green-900 mb-2">
                  معاينة الشراء
                </p>
                <div className="space-y-1 text-gray-700">
                  <div className="flex justify-between">
                    <span>رصيد {fromBoxData.name}</span>
                    <span>
                      {available.toLocaleString()} ج ←{" "}
                      <b className="text-red-600">
                        {(available - amountNum).toLocaleString()} ج
                      </b>
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>مخزون {productData.name}</span>
                    <span>
                      <b className="text-brand-green-700">
                        +{Number(productQty).toLocaleString()} {productUnit}
                      </b>
                    </span>
                  </div>
                </div>
              </div>
            )}

          {/* أزرار */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              disabled={loading || exceeds}
              className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading
                ? "جاري التنفيذ..."
                : type === "cashToProduct"
                ? "شراء المنتج"
                : "تنفيذ التحويل"}
            </button>
            <Link
              to="/"
              className="flex-1 py-3 rounded-lg font-bold text-center text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
            >
              إلغاء
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}