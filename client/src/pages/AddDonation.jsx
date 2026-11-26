import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api from "../api";

/* ============================================================
   ثوابت
   ============================================================ */
const UNITS = [
  { value: "kg", label: "كيلو" },
  { value: "g", label: "جرام" },
  { value: "liter", label: "لتر" },
  { value: "ml", label: "مليلتر" },
  { value: "piece", label: "قطعة" },
  { value: "box", label: "كرتونة" },
  { value: "bag", label: "شيكارة" },
  { value: "other", label: "أخرى" },
];

const CATEGORIES = [
  { value: "food", label: "طعام" },
  { value: "medicine", label: "أدوية" },
  { value: "device", label: "أجهزة" },
  { value: "clothes", label: "ملابس" },
  { value: "general", label: "عام" },
];

/* ============================================================
   helper: تحويل تاريخ ISO إلى "YYYY-MM-DD" (للـ <input type=date>)
   ============================================================ */
function toDateInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/* ============================================================
   الصفحة
   ============================================================ */
export default function AddDonation() {
  const { id } = useParams(); // موجود لو وضع تعديل
  const nav = useNavigate();
  const isEditMode = Boolean(id);

  /* ===== نوع التبرع ===== */
  const [type, setType] = useState("cash"); // cash | inKind

  /* ===== بحث المتبرع ===== */
  const [query, setQuery] = useState("");
  const [donors, setDonors] = useState([]);
  const [donor, setDonor] = useState(null);
  const [searching, setSearching] = useState(false);

  /* ===== خزائن ===== */
  const [boxes, setBoxes] = useState([]);
  const [boxId, setBoxId] = useState("");

  /* ===== حقول نقدي ===== */
  const [amount, setAmount] = useState("");

  /* ===== حقول عيني ===== */
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("piece");

  /* ===== مشترك ===== */
  const [date, setDate] = useState(""); // YYYY-MM-DD
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(false);

  /* ===== مودال منتج جديد ===== */
  const [showProductModal, setShowProductModal] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    unit: "piece",
    category: "general",
  });
  const [savingProduct, setSavingProduct] = useState(false);
  const [productErr, setProductErr] = useState("");

  /* ===== صلاحية الأدمن ===== */
  const [isAdmin, setIsAdmin] = useState(false);

  /* ------------------------------------------------------------
     تحميل بيانات المستخدم الحالي
     ------------------------------------------------------------ */
  useEffect(() => {
    api
      .get("/auth/me")
      .then((r) => {
        const role = r.data?.role || r.data?.user?.role;
        setIsAdmin(role === "admin");
      })
      .catch(() => setIsAdmin(false));
  }, []);

  /* ------------------------------------------------------------
     تحميل الخزائن والمنتجات
     ------------------------------------------------------------ */
  const loadBoxes = () =>
    api.get("/boxes").then((r) => setBoxes(r.data)).catch(() => {});

  const loadProducts = () =>
    api.get("/products").then((r) => setProducts(r.data)).catch(() => {});

  useEffect(() => {
    loadBoxes();
    loadProducts();
  }, []);

  /* ------------------------------------------------------------
     🔵 وضع التعديل: حمّل التبرع وعبّي الفورم
     ------------------------------------------------------------ */
  useEffect(() => {
    if (!isEditMode) return;

    let mounted = true;
    setInitialLoading(true);
    setErr("");

    api
      .get(`/donations/${id}`)
      .then(({ data }) => {
        if (!mounted) return;

        // data.type: "cash" | "inKind"
        setType(data.type);

        // المتبرع
        if (data.donor) {
          setDonor(data.donor);
          setQuery(data.donor.name || "");
        }

        // الخزنة
        if (data.box?._id) setBoxId(data.box._id);

        // التاريخ
        if (data.date) setDate(toDateInputValue(data.date));

        // الملاحظات
        setNote(data.note || "");

        // نقدي
        if (data.type === "cash") {
          setAmount(data.amount ?? "");
        }

        // عيني
        if (data.type === "inKind") {
          setProductId(data.product?._id || "");
          setQuantity(data.quantity ?? "");
          setUnit(data.unit || data.product?.unit || "piece");
        }
      })
      .catch((e) => {
        if (mounted)
          setErr(e.response?.data?.message || "فشل تحميل بيانات التبرع");
      })
      .finally(() => {
        if (mounted) setInitialLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id, isEditMode]);

  /* ------------------------------------------------------------
     بحث المتبرع
     ------------------------------------------------------------ */
  useEffect(() => {
    if (!query || donor) {
      setDonors([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(() => {
      api
        .get(`/donors?q=${encodeURIComponent(query)}`)
        .then((r) => setDonors(r.data))
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(t);
  }, [query, donor]);

  /* ------------------------------------------------------------
     لما يختار منتج → حدد وحدته
     ------------------------------------------------------------ */
  useEffect(() => {
    if (!productId) return;
    const p = products.find((x) => x._id === productId);
    if (p?.unit) setUnit(p.unit);
    // eslint-disable-next-line
  }, [productId, products]);

  /* ------------------------------------------------------------
     تفريغ رسائل عند تغيير النوع
     ------------------------------------------------------------ */
  useEffect(() => {
    setMsg("");
    setErr("");
  }, [type]);

  /* ------------------------------------------------------------
     Submit (POST أو PUT)
     ------------------------------------------------------------ */
  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    if (!donor) return setErr("اختر المتبرع أولًا");
    if (!boxId) return setErr("اختر الخزنة");

    if (type === "cash") {
      if (!amount || Number(amount) <= 0)
        return setErr("أدخل مبلغًا صحيحًا أكبر من صفر");
    } else {
      if (!productId) return setErr("اختر المنتج");
      if (!quantity || Number(quantity) <= 0)
        return setErr("أدخل كمية صحيحة أكبر من صفر");
    }

    setLoading(true);
    try {
      const payload =
        type === "cash"
          ? {
              type: "cash",
              donor: donor._id,
              box: boxId,
              amount: Number(amount),
              note: note.trim() || undefined,
              date: date || undefined,
            }
          : {
              type: "inKind",
              donor: donor._id,
              box: boxId,
              product: productId,
              quantity: Number(quantity),
              unit,
              note: note.trim() || undefined,
              date: date || undefined,
            };

      if (isEditMode) {
        await api.put(`/donations/${id}`, payload);
        setMsg("✅ تم تعديل التبرع بنجاح");
      } else {
        await api.post("/donations", payload);

        const selectedBox = boxes.find((b) => b._id === boxId);

        if (type === "cash") {
          setMsg(
            `✅ تم تسجيل تبرع ${Number(amount).toLocaleString()} ج من ${
              donor.name
            } في خزنة ${selectedBox?.name || ""}`
          );
        } else {
          const p = products.find((x) => x._id === productId);
          const unitLabel =
            UNITS.find((u) => u.value === unit)?.label || unit;
          setMsg(
            `✅ تم تسجيل تبرع عيني: ${Number(
              quantity
            ).toLocaleString()} ${unitLabel} ${
              p?.name || ""
            } من ${donor.name} في خزنة ${selectedBox?.name || ""}`
          );
        }
      }

      /* تحديث أرصدة الخزائن */
      await loadBoxes();

      /* في وضع الإضافة: تفريغ الفورم */
      if (!isEditMode) {
        setAmount("");
        setNote("");
        setDate("");
        setDonor(null);
        setQuery("");
        setBoxId("");
        setProductId("");
        setQuantity("");
        setUnit("piece");
      }
    } catch (e) {
      setErr(
        e.response?.data?.message ||
          (isEditMode
            ? "حدث خطأ أثناء تعديل التبرع"
            : "حدث خطأ أثناء تسجيل التبرع")
      );
    } finally {
      setLoading(false);
    }
  };

  /* ------------------------------------------------------------
     إضافة منتج من المودال
     ------------------------------------------------------------ */
  const submitNewProduct = async (e) => {
    e.preventDefault();
    setProductErr("");
    if (!newProduct.name.trim())
      return setProductErr("اسم المنتج مطلوب");

    setSavingProduct(true);
    try {
      const { data } = await api.post("/products", {
        name: newProduct.name.trim(),
        unit: newProduct.unit,
        category: newProduct.category,
      });
      await loadProducts();
      setProductId(data._id);
      setUnit(data.unit);
      setShowProductModal(false);
      setNewProduct({ name: "", unit: "piece", category: "general" });
    } catch (e) {
      setProductErr(e.response?.data?.message || "خطأ في إضافة المنتج");
    } finally {
      setSavingProduct(false);
    }
  };

  const selectedBox = useMemo(
    () => boxes.find((b) => b._id === boxId),
    [boxes, boxId]
  );
  const selectedProduct = useMemo(
    () => products.find((p) => p._id === productId),
    [products, productId]
  );

  /* ------------------------------------------------------------
     شاشة تحميل (وضع تعديل)
     ------------------------------------------------------------ */
  if (isEditMode && initialLoading) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="text-center py-16">
          <div className="inline-block w-10 h-10 border-4 border-brand-green-200 border-t-brand-green-700 rounded-full animate-spin" />
          <p className="mt-3 text-sm text-gray-500">
            جاري تحميل بيانات التبرع...
          </p>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------
     العرض
     ------------------------------------------------------------ */
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <Link
          to={isEditMode ? "/donations" : "/"}
          className="text-sm text-brand-green-700 hover:underline"
        >
          ← {isEditMode ? "رجوع لقائمة التبرعات" : "رجوع للداش بورد"}
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
          {isEditMode ? "تعديل تبرع" : "تسجيل تبرع"}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {isEditMode
            ? "عدّل بيانات التبرع. تعديل الكميات العينية سيؤثر على المخزون تلقائيًا."
            : "سجّل تبرعًا نقديًا أو عينيًا ووجّهه لخزنة معينة"}
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-1 bg-brand-yellow-400" />

        {/* Toggle نقدي / عيني — معطّل في وضع التعديل */}
        <div className="p-4 border-b border-gray-100">
          <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-lg">
            <button
              type="button"
              disabled={isEditMode}
              onClick={() => setType("cash")}
              className={`py-2.5 rounded-md font-bold text-sm transition ${
                type === "cash"
                  ? "bg-white text-brand-green-900 shadow-sm"
                  : "text-gray-600 hover:text-brand-green-900"
              } ${isEditMode ? "opacity-60 cursor-not-allowed" : ""}`}
            >
              💵 تبرع نقدي
            </button>
            <button
              type="button"
              disabled={isEditMode}
              onClick={() => setType("inKind")}
              className={`py-2.5 rounded-md font-bold text-sm transition ${
                type === "inKind"
                  ? "bg-white text-brand-green-900 shadow-sm"
                  : "text-gray-600 hover:text-brand-green-900"
              } ${isEditMode ? "opacity-60 cursor-not-allowed" : ""}`}
            >
              📦 تبرع عيني
            </button>
          </div>
          {isEditMode && (
            <p className="mt-2 text-xs text-gray-500">
              ⚠️ نوع التبرع لا يمكن تغييره. لو محتاج تغيّره، احذف التبرع وأضف
              واحدًا جديدًا.
            </p>
          )}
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

          {/* بحث المتبرع */}
          <div className="relative">
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              ابحث عن المتبرع <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              placeholder="اسم أو تليفون"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setDonor(null);
              }}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />

            {!donor && (donors.length > 0 || (searching && query)) && (
              <div className="absolute z-20 left-0 right-0 mt-2 bg-white border border-gray-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
                {searching ? (
                  <div className="p-4 text-center text-gray-400 text-sm">
                    جاري البحث...
                  </div>
                ) : donors.length === 0 ? (
                  <div className="p-4 text-center text-gray-500 text-sm">
                    لا توجد نتائج
                  </div>
                ) : (
                  donors.map((d) => (
                    <button
                      key={d._id}
                      type="button"
                      onClick={() => {
                        setDonor(d);
                        setQuery(d.name);
                        setDonors([]);
                      }}
                      className="w-full text-right px-4 py-3 border-b border-gray-100 last:border-0 hover:bg-brand-green-50 transition"
                    >
                      <div className="font-bold text-brand-green-900">
                        {d.name}
                      </div>
                      <div className="text-xs text-gray-500">{d.phone}</div>
                    </button>
                  ))
                )}
              </div>
            )}

            {donor && (
              <div className="mt-3 flex items-center justify-between gap-3 bg-brand-green-50 border border-brand-green-200 rounded-lg px-4 py-3">
                <div>
                  <div className="font-bold text-brand-green-900">
                    {donor.name}
                  </div>
                  <div className="text-xs text-brand-green-700">
                    {donor.phone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDonor(null);
                    setQuery("");
                  }}
                  className="text-xs font-bold text-red-600 hover:text-red-700"
                >
                  تغيير
                </button>
              </div>
            )}

            {!donor && query && !searching && donors.length === 0 && (
              <p className="mt-2 text-xs text-gray-500">
                المتبرع غير موجود؟{" "}
                <Link
                  to="/donors/new"
                  className="text-brand-green-700 font-bold hover:underline"
                >
                  أضِفه أولًا
                </Link>
              </p>
            )}
          </div>

          {/* الخزنة */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              الخزنة <span className="text-red-500">*</span>
            </label>
            <select
              value={boxId}
              onChange={(e) => setBoxId(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            >
              <option value="">— اختر الخزنة —</option>
              {boxes.map((b) => (
                <option key={b._id} value={b._id}>
                  {isAdmin
                    ? `${b.name} (رصيد: ${Number(
                        b.currentBalance
                      ).toLocaleString()} ج)`
                    : b.name}
                </option>
              ))}
            </select>
            {selectedBox && type === "cash" && isAdmin && (
              <p className="mt-1.5 text-xs text-gray-500">
                الرصيد الحالي:{" "}
                <b className="text-brand-green-800">
                  {Number(selectedBox.currentBalance).toLocaleString()} ج
                </b>
                {!isEditMode && (
                  <>
                    {" — "}سيصبح بعد التبرع:{" "}
                    <b className="text-brand-green-900">
                      {(
                        Number(selectedBox.currentBalance) +
                        (Number(amount) || 0)
                      ).toLocaleString()}{" "}
                      ج
                    </b>
                  </>
                )}
              </p>
            )}
            {selectedBox && type === "inKind" && (
              <p className="mt-1.5 text-xs text-gray-500">
                التبرع العيني هيتحفظ في رصيد الخزنة:{" "}
                <b className="text-brand-green-900">{selectedBox.name}</b>
              </p>
            )}
          </div>

          {/* ===== حقول نقدي ===== */}
          {type === "cash" && (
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
              {amount && Number(amount) > 0 && (
                <p className="mt-1.5 text-xs text-gray-500">
                  المبلغ:{" "}
                  <b className="text-brand-green-800">
                    {Number(amount).toLocaleString()} جنيه
                  </b>
                </p>
              )}
            </div>
          )}

          {/* ===== حقول عيني ===== */}
          {type === "inKind" && (
            <div className="space-y-4 p-4 bg-brand-green-50 rounded-lg border border-brand-green-200">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-bold text-brand-green-900">
                    المنتج <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowProductModal(true)}
                    className="text-xs font-bold text-brand-green-700 hover:underline"
                  >
                    + منتج جديد
                  </button>
                </div>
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
                    مفيش منتجات لسه. اضغط{" "}
                    <b className="text-brand-green-800">+ منتج جديد</b> لإضافة
                    أول منتج.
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
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="مثال: 10"
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    الوحدة
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                  >
                    {UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedProduct && quantity && Number(quantity) > 0 && (
                <p className="text-xs text-brand-green-800 bg-white border border-brand-green-200 rounded-lg px-3 py-2">
                  هيتسجل:{" "}
                  <b>
                    {Number(quantity).toLocaleString()}{" "}
                    {UNITS.find((u) => u.value === unit)?.label || unit}
                  </b>{" "}
                  من <b>{selectedProduct.name}</b>
                </p>
              )}

              {isEditMode && (
                <p className="text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                  ⚠️ تعديل الكمية أو تغيير المنتج/الخزنة سيؤدي لتحديث رصيد
                  المخزون تلقائيًا. لو الرصيد غير كافٍ للخصم، هيرفض التعديل.
                </p>
              )}
            </div>
          )}

          {/* التاريخ */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              التاريخ
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
            <p className="mt-1 text-xs text-gray-500">
              اتركه فاضي لتسجيل التبرع بتاريخ اليوم.
            </p>
          </div>

          {/* ملاحظات */}
          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              ملاحظات
            </label>
            <input
              type="text"
              placeholder="اختياري"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
            />
          </div>

          {/* أزرار */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading
                ? isEditMode
                  ? "جاري الحفظ..."
                  : "جاري التسجيل..."
                : isEditMode
                ? "حفظ التعديلات"
                : type === "cash"
                ? "تسجيل التبرع النقدي"
                : "تسجيل التبرع العيني"}
            </button>
            <Link
              to={isEditMode ? "/donations" : "/"}
              className="flex-1 py-3 rounded-lg font-bold text-center text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
            >
              إلغاء
            </Link>
          </div>
        </form>
      </div>

      {/* ===== مودال إضافة منتج ===== */}
      {showProductModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-brand-green-900">
                إضافة منتج جديد
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowProductModal(false);
                  setProductErr("");
                }}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
              >
                ×
              </button>
            </div>

            {productErr && (
              <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2">
                {productErr}
              </div>
            )}

            <form onSubmit={submitNewProduct} className="space-y-3">
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  اسم المنتج <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newProduct.name}
                  onChange={(e) =>
                    setNewProduct({ ...newProduct, name: e.target.value })
                  }
                  placeholder="مثال: سكر، رز، زيت، جهاز..."
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    الوحدة
                  </label>
                  <select
                    value={newProduct.unit}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, unit: e.target.value })
                    }
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    {UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    الفئة
                  </label>
                  <select
                    value={newProduct.category}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        category: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="flex-1 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
                >
                  {savingProduct ? "جاري الحفظ..." : "إضافة"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProductModal(false);
                    setProductErr("");
                  }}
                  className="flex-1 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}