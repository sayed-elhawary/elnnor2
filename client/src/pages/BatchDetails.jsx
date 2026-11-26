import { useEffect, useMemo, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api from "../api";

const MARITAL_LABELS = {
  single: "أعزب/عزباء",
  married: "متزوج/متزوجة",
  divorced: "مطلق/مطلقة",
  widowed: "أرمل/أرملة",
};

const NEED_LABELS = {
  high: "🔴 شديد",
  medium: "🟠 متوسط",
  low: "🟢 ضعيف",
};

/* ============================================================
   🆕 حساب عدد أفراد الأسرة
   = 1 (الشخص) + 1 (الزوج/الزوجة لو متزوج/مطلق/أرمل) + عدد الأولاد
   ============================================================ */
const familyMembers = (b) => {
  if (!b) return 0;
  const spouse =
    b.maritalStatus && b.maritalStatus !== "single" ? 1 : 0;
  return 1 + spouse + (Number(b.childrenCount) || 0);
};

export default function BatchDetails() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [updating, setUpdating] = useState("");
  const [loadError, setLoadError] = useState("");

  /* ===== تحميل البيانات (بحماية من 304) ===== */
  const load = () => {
    setLoading(true);
    setLoadError("");
    api
      .get(`/batches/${id}`, { headers: { "Cache-Control": "no-cache" } })
      .then((r) => setData(r.data))
      .catch((e) => {
        console.error("BatchDetails load error:", e);
        setLoadError(
          e.response?.data?.message || "تعذّر تحميل بيانات الإذن"
        );
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    /* eslint-disable-next-line */
  }, [id]);

  const toggleReceive = async (rid, currentReceived) => {
    setMsg("");
    setUpdating(rid);
    try {
      const newValue = !currentReceived;
      const { data: result } = await api.patch(
        `/batches/${id}/recipients/${rid}`,
        { received: newValue }
      );

      await new Promise((resolve) => setTimeout(resolve, 100));
      load();

      if (result?.batchStatus === "completed") {
        setMsg("🎉 اكتمل الإذن — تم استلام جميع المستفيدين");
      } else if (newValue) {
        setMsg("✅ تم تسجيل الاستلام");
      } else {
        setMsg("↩️ تم إلغاء الاستلام");
      }
    } catch (e) {
      setMsg("❌ خطأ: " + (e.response?.data?.message || e.message));
    } finally {
      setUpdating("");
    }
  };

  const receiveAll = async () => {
    if (!window.confirm("تعليم الكل كمستلم؟")) return;
    try {
      await api.patch(`/batches/${id}/receive-all`);
      setMsg("🎉 تم تعليم الكل واستلام الجميع");
      load();
    } catch (e) {
      setMsg("❌ خطأ: " + e.message);
    }
  };

  const deleteBatch = async () => {
    if (!window.confirm("حذف الإذن نهائيًا؟")) return;
    await api.delete(`/batches/${id}`);
    nav("/batches");
  };

  /* ===== طباعة ===== */
  const handlePrint = () => {
    window.print();
  };

  /* ============================================================
     🖨️ تجميع المستفيدين حسب المنطقة (area) — مش القرية
     ============================================================ */
  const groupedByArea = useMemo(() => {
    if (!data) return [];
    const groups = {};
    data.recipients.forEach((r) => {
      /* المنطقة (مش القرية) */
      const areaName =
        r.beneficiary?.area?.name ||
        r.beneficiary?.village ||
        "بدون منطقة";
      if (!groups[areaName]) {
        groups[areaName] = {
          name: areaName,
          recipients: [],
          totalUnits: 0,
          totalMembers: 0,
        };
      }
      groups[areaName].recipients.push(r);
      groups[areaName].totalUnits += r.unitsCount || 0;
      groups[areaName].totalMembers += familyMembers(r.beneficiary);
    });
    return Object.values(groups).sort((a, b) =>
      a.name.localeCompare(b.name, "ar")
    );
  }, [data]);

  /* ===== تحميل / خطأ ===== */
  if (loading)
    return (
      <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
    );

  if (loadError || !data)
    return (
      <div className="text-center py-16">
        <p className="text-red-500 font-bold mb-3">
          {loadError || "تعذّر تحميل البيانات"}
        </p>
        <button
          onClick={load}
          className="px-4 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
        >
          حاول مرة أخرى
        </button>
      </div>
    );

  const { batch, recipients } = data;
  const receivedCount = recipients.filter((r) => r.received).length;
  const isComplete =
    recipients.length > 0 && receivedCount === recipients.length;
  const pendingRecipients = recipients.filter((r) => !r.received);

  const isInternal = batch.type === "internal";
  const isCash = batch.paymentType === "cash";
  const isMeals = batch.category === "meals";

  /* إجمالي الوحدات */
  const totalUnits =
    batch.totalUnits ||
    recipients.reduce((s, r) => s + (r.unitsCount || 0), 0);

  /* 🆕 إجمالي أفراد الأسر */
  const totalFamilyMembers = recipients.reduce(
    (s, r) => s + familyMembers(r.beneficiary),
    0
  );

  /* سعر الوحدة (للعرض على الشاشة فقط) */
  const unitPrice =
    batch.unitPrice ||
    (totalUnits > 0 && batch.totalValue ? batch.totalValue / totalUnits : 0);

  /* إجمالي الحصص المصروفة */
  const totalShareAmount = recipients.reduce(
    (s, r) => s + (r.shareAmount || 0),
    0
  );

  /* إجمالي المنتج المصروف */
  const totalProductQty = recipients.reduce(
    (s, r) => s + (r.productQty || 0),
    0
  );

  /* Labels */
  const categoryLabel = isMeals ? "🍽️ وجبات" : "📦 عام";
  const paymentLabel = isCash ? "💵 نقدي" : "📦 عيني";
  const typeLabel = isInternal ? "🏢 صرف داخلي" : "👥 صرف لمستفيدين";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* ============ Header (يختفي وقت الطباعة) ============ */}
      <div className="flex items-center justify-between flex-wrap gap-3 print:hidden">
        <div>
          <Link
            to="/batches"
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← رجوع للإذون
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            {isInternal ? "صرف داخلي" : "إذن صرف"} — {batch.box?.name}
          </h1>
          <p className="text-sm text-gray-500">
            {new Date(batch.date).toLocaleDateString("ar-EG")}
          </p>

          <div className="flex flex-wrap gap-1.5 mt-2">
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-green-100 text-brand-green-900">
              {typeLabel}
            </span>
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
              {categoryLabel}
            </span>
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded ${
                isCash
                  ? "bg-brand-yellow-100 text-brand-green-900"
                  : "bg-blue-50 text-blue-700"
              }`}
            >
              {paymentLabel}
            </span>
            {isInternal && batch.activity && (
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-700">
                {batch.activity}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handlePrint}
            className="px-4 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm"
          >
            🖨️ طباعة
          </button>
          {!isInternal && !isComplete && recipients.length > 0 && (
            <button
              onClick={receiveAll}
              className="px-4 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 border border-brand-green-200"
            >
              ✅ تعليم الكل
            </button>
          )}
          <button
            onClick={deleteBatch}
            className="px-4 py-2 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700"
          >
            🗑️ حذف
          </button>
        </div>
      </div>

      {/* ============ رسائل ============ */}
      {msg && (
        <div className="print:hidden rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-3 font-bold">
          {msg}
        </div>
      )}

      {/* ============================================================
          🖨️ منطقة الطباعة
          ============================================================ */}
      <div id="print-section">
        {/* ===== ترويسة الطباعة (مع اللوجو) ===== */}
        <div className="hidden print:block print-header">
          <div className="print-logo-row">
            <div className="print-logo-box">
              <img
                src="/logo.png"
                alt="شعار مؤسسة النور الخيرية"
                className="print-logo-img"
              />
              <div>
                <div className="print-org">مؤسسة النور الخيرية</div>
                <div className="print-org-sub">بجصفا</div>
              </div>
            </div>
            <div className="print-batch-info">
              <div>
                <b>إذن صرف:</b> {isInternal ? "داخلي" : "جماعي"}
              </div>
              <div>
                <b>الخزنة:</b> {batch.box?.name}
              </div>
              <div>
                <b>التاريخ:</b>{" "}
                {new Date(batch.date).toLocaleDateString("ar-EG")}
              </div>
              {isInternal && batch.activity && (
                <div>
                  <b>النشاط:</b> {batch.activity}
                </div>
              )}
              <div>
                <b>النوع:</b> {categoryLabel} — {paymentLabel}
              </div>
            </div>
          </div>
          <hr className="print-hr" />
        </div>

        {/* ============ إشعار الاكتمال ============ */}
        {!isInternal && isComplete && (
          <div className="rounded-lg bg-brand-green-100 border-2 border-brand-green-300 text-brand-green-900 px-4 py-4 font-bold text-center text-lg print:hidden">
            ✅ هذا الإذن مكتمل — تم استلام جميع المستفيدين ({receivedCount}/
            {recipients.length})
          </div>
        )}

        {/* ============ إحصائيات (على الشاشة) ============ */}
        {isInternal ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
            <Stat
              label="النشاط / الغرض"
              value={batch.activity || "—"}
              accent="green"
            />
            {isCash ? (
              <Stat
                label="القيمة"
                value={`${Number(batch.totalValue).toLocaleString()} ج`}
                accent="yellow"
              />
            ) : (
              <Stat
                label="المنتج"
                value={batch.product?.name || "—"}
                accent="yellow"
              />
            )}
            {isCash ? (
              <Stat label="النوع" value="نقدي" />
            ) : (
              <Stat
                label="الكمية المصروفة"
                value={`${Number(batch.unitQuantity || 0).toLocaleString()} ${
                  batch.product?.unit || ""
                }`}
              />
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 print:hidden">
            {isCash ? (
              <Stat
                label="القيمة الإجمالية"
                value={`${Number(batch.totalValue).toLocaleString()} ج`}
              />
            ) : (
              <Stat
                label="المنتج"
                value={batch.product?.name || "—"}
                accent="green"
              />
            )}
            <Stat
              label="إجمالي الوحدات"
              value={totalUnits.toLocaleString()}
              accent="green"
            />
            <Stat
              label={isCash ? "سعر الوحدة" : "كمية الوحدة"}
              value={
                isCash
                  ? `${unitPrice.toFixed(2)} ج`
                  : `${Number(batch.unitQuantity || 0).toLocaleString()} ${
                      batch.product?.unit || ""
                    }`
              }
            />
            <Stat
              label="استلموا"
              value={`${receivedCount} / ${recipients.length}`}
              accent={isComplete ? "green" : receivedCount > 0 ? "yellow" : "gray"}
            />
          </div>
        )}

        {/* ============ ملخص التوزيع (على الشاشة فقط) ============ */}
        {!isInternal && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mt-4 print:hidden">
            <h2 className="font-bold text-brand-green-900 mb-3">
              ملخص التوزيع
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <div className="rounded-lg bg-brand-green-50 px-4 py-3">
                <p className="text-xs text-gray-500 mb-1">عدد الأسر</p>
                <p className="font-extrabold text-brand-green-900 text-lg">
                  {batch.targetCount || recipients.length}
                </p>
              </div>
              <div className="rounded-lg bg-blue-50 px-4 py-3">
                <p className="text-xs text-gray-500 mb-1">إجمالي الأفراد</p>
                <p className="font-extrabold text-brand-green-900 text-lg">
                  {totalFamilyMembers}
                </p>
              </div>
              <div className="rounded-lg bg-brand-yellow-100 px-4 py-3">
                <p className="text-xs text-gray-500 mb-1">
                  {isCash ? "إجمالي الحصص المصروفة" : "إجمالي المنتج المصروف"}
                </p>
                <p className="font-extrabold text-brand-green-900 text-lg">
                  {isCash
                    ? `${totalShareAmount.toLocaleString()} ج`
                    : `${totalProductQty.toLocaleString()} ${
                        batch.product?.unit || ""
                      }`}
                </p>
              </div>
              <div className="rounded-lg bg-gray-50 px-4 py-3">
                <p className="text-xs text-gray-500 mb-1">
                  متوسط الحصة للأسرة
                </p>
                <p className="font-extrabold text-brand-green-900 text-lg">
                  {isCash
                    ? `${
                        recipients.length > 0
                          ? (totalShareAmount / recipients.length).toFixed(2)
                          : "0.00"
                      } ج`
                    : `${
                        recipients.length > 0
                          ? (totalProductQty / recipients.length).toFixed(2)
                          : "0.00"
                      } ${batch.product?.unit || ""}`}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ============ شريط تقدم (على الشاشة فقط) ============ */}
        {!isInternal && recipients.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 print:hidden">
            <div className="flex justify-between text-sm mb-2">
              <span className="font-bold text-brand-green-900">
                نسبة الاستلام
              </span>
              <span className="font-bold text-brand-green-900">
                {Math.round((receivedCount / recipients.length) * 100)}%
              </span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  isComplete ? "bg-brand-green-500" : "bg-brand-yellow-500"
                }`}
                style={{
                  width: `${(receivedCount / recipients.length) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* ============ الأصناف (على الشاشة فقط) ============ */}
        {batch.items?.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 print:hidden">
            <h2 className="font-bold text-brand-green-900 mb-3">الأصناف</h2>
            <div className="flex flex-wrap gap-2">
              {batch.items.map((it, i) => (
                <span
                  key={i}
                  className="px-3 py-1.5 rounded-lg bg-brand-green-50 text-brand-green-900 text-sm font-bold"
                >
                  {it.name} × {it.qty} {it.unit}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* ============ ملاحظات (على الشاشة فقط) ============ */}
        {batch.notes && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 print:hidden">
            <h2 className="font-bold text-brand-green-900 mb-2">ملاحظات</h2>
            <p className="text-gray-700 text-sm">{batch.notes}</p>
          </div>
        )}

        {/* ============================================================
            🖨️ جدول المستفيدين مجمّع حسب المنطقة (للطباعة)
            - بدون رقم بطاقة / حالة اجتماعية / أي مبالغ
            ============================================================ */}
        {!isInternal && (
          <div className="print-area">
            <h2 className="hidden print:block print-section-title">
              المستفيدون ({recipients.length} أسرة — {totalFamilyMembers} فرد)
            </h2>

            {groupedByArea.map((group, gIdx) => (
              <div
                key={group.name}
                className="print-area-group"
                style={{
                  marginTop: gIdx === 0 ? 0 : 8,
                  paddingTop: gIdx === 0 ? 0 : 8,
                  borderTop: gIdx === 0 ? "none" : "1px dashed #999",
                }}
              >
                <div className="print-area-heading">
                  <span className="print-area-name">🗺️ {group.name}</span>
                  <span className="print-area-count">
                    ({group.recipients.length} أسرة — {group.totalMembers} فرد
                    — {group.totalUnits} وحدة)
                  </span>
                </div>

                <table className="print-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>الاسم</th>
                      <th>القرية</th>
                      <th>أفراد الأسرة</th>
                      <th>الاحتياج</th>
                      <th>الوحدات</th>
                      {!isCash && <th>الكمية</th>}
                      <th>الاستلام</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.recipients.map((r, i) => {
                      const b = r.beneficiary;
                      return (
                        <tr key={r._id}>
                          <td>{i + 1}</td>
                          <td className="font-bold">{b?.name || "—"}</td>
                          <td>{b?.village || "—"}</td>
                          <td>{familyMembers(b)}</td>
                          <td>{NEED_LABELS[b?.needLevel] || "—"}</td>
                          <td>{r.unitsCount || 0}</td>
                          {!isCash && (
                            <td>
                              {Number(r.productQty || 0).toLocaleString()}{" "}
                              {r.productUnit || ""}
                            </td>
                          )}
                          <td>{r.received ? "✓" : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td
                        colSpan={isCash ? 5 : 6}
                        className="print-area-subtotal-label"
                      >
                        إجمالي {group.name}
                      </td>
                      <td className="font-bold">{group.totalUnits}</td>
                      {!isCash && <td></td>}
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ))}

            {/* الإجمالي العام — بدون فلوس */}
            <div className="print-grand-total">
              <div>
                <b>الإجمالي العام:</b> {recipients.length} أسرة —{" "}
                {totalUnits} وحدة
              </div>
              <div>
                <b>إجمالي أفراد الأسر:</b> {totalFamilyMembers} فرد
              </div>
              {!isCash && (
                <div>
                  <b>إجمالي الكمية:</b>{" "}
                  {totalProductQty.toLocaleString()}{" "}
                  {batch.product?.unit || ""}
                </div>
              )}
            </div>

            {/* توقيعات */}
            <div className="print-signatures">
              <div>
                <div>توقيع المسؤول</div>
                <div className="print-sign-line"></div>
              </div>
              <div>
                <div>توقيع المستلم</div>
                <div className="print-sign-line"></div>
              </div>
              <div>
                <div>التاريخ</div>
                <div className="print-sign-line"></div>
              </div>
            </div>
          </div>
        )}

        {/* ============ الصرف الداخلي (للطباعة) ============ */}
        {isInternal && (
          <div className="print-area">
            <h2 className="hidden print:block print-section-title">
              تفاصيل الصرف الداخلي
            </h2>
            <table className="print-table">
              <tbody>
                <tr>
                  <td className="font-bold">النشاط / الغرض</td>
                  <td colSpan={3}>{batch.activity || "—"}</td>
                </tr>
                <tr>
                  <td className="font-bold">النوع</td>
                  <td colSpan={3}>{paymentLabel}</td>
                </tr>
                {!isCash && (
                  <>
                    <tr>
                      <td className="font-bold">المنتج</td>
                      <td colSpan={3}>{batch.product?.name || "—"}</td>
                    </tr>
                    <tr>
                      <td className="font-bold">الكمية</td>
                      <td colSpan={3}>
                        {Number(batch.unitQuantity || 0).toLocaleString()}{" "}
                        {batch.product?.unit || ""}
                      </td>
                    </tr>
                  </>
                )}
                {batch.notes && (
                  <tr>
                    <td className="font-bold">ملاحظات</td>
                    <td colSpan={3}>{batch.notes}</td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="print-signatures" style={{ marginTop: 20 }}>
              <div>
                <div>توقيع المسؤول</div>
                <div className="print-sign-line"></div>
              </div>
              <div>
                <div>توقيع المستلم</div>
                <div className="print-sign-line"></div>
              </div>
              <div>
                <div>التاريخ</div>
                <div className="print-sign-line"></div>
              </div>
            </div>
          </div>
        )}

        {/* ============ المستفيدين (الشكل العادي - مخفي في الطباعة) ============ */}
        {!isInternal && (
          <div className="print:hidden space-y-6">
            {pendingRecipients.length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b bg-yellow-50">
                  <h2 className="font-bold text-brand-green-900 flex items-center gap-2">
                    <span className="text-yellow-600">⏳</span>
                    في انتظار الاستلام ({pendingRecipients.length})
                  </h2>
                  <p className="text-xs text-gray-500 mt-1">
                    اضغط "تم الاستلام" لكل مستفيد يستلم حصته
                  </p>
                </div>
                <div className="divide-y">
                  {pendingRecipients.map((r) => (
                    <RecipientRow
                      key={r._id}
                      r={r}
                      isCash={isCash}
                      isMeals={isMeals}
                      unitPrice={unitPrice}
                      updating={updating}
                      onToggle={toggleReceive}
                    />
                  ))}
                </div>
              </div>
            )}

            {receivedCount > 0 && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b bg-brand-green-50">
                  <h2 className="font-bold text-brand-green-900 flex items-center gap-2">
                    <span>✅</span>
                    تم الاستلام ({receivedCount})
                  </h2>
                </div>
                <div className="divide-y">
                  {recipients
                    .filter((r) => r.received)
                    .map((r) => (
                      <RecipientRow
                        key={r._id}
                        r={r}
                        isCash={isCash}
                        isMeals={isMeals}
                        unitPrice={unitPrice}
                        updating={updating}
                        onToggle={toggleReceive}
                        isReceived
                      />
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ============================================================
          🖨️ CSS للطباعة
          ============================================================ */}
      <style>{`
        .print-area,
        .print-header,
        .print-section-title {
          display: none;
        }

        @media print {
          body * {
            visibility: hidden;
          }
          #print-section,
          #print-section * {
            visibility: visible;
          }
          #print-section {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 8mm;
            background: white;
            color: black;
            font-size: 11px;
          }
          .print\\:hidden {
            display: none !important;
          }
          .print-area,
          .print-header,
          .print-section-title {
            display: block !important;
          }

          /* ترويسة الطباعة */
          .print-logo-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10mm;
            margin-bottom: 6px;
          }
          .print-logo-box {
            display: flex;
            align-items: center;
            gap: 8px;
          }
          .print-logo-img {
            width: 55px;
            height: 55px;
            object-fit: contain;
          }
          .print-org {
            font-size: 16px;
            font-weight: 800;
            color: #065f46;
          }
          .print-org-sub {
            font-size: 11px;
            color: #555;
          }
          .print-batch-info {
            font-size: 10px;
            text-align: left;
            line-height: 1.6;
          }
          .print-hr {
            border: 0;
            border-top: 2px solid #065f46;
            margin: 6px 0 10px;
          }

          /* عنوان القسم */
          .print-section-title {
            font-size: 13px;
            font-weight: 800;
            color: #065f46;
            margin: 10px 0 6px;
          }

          /* بلوك المنطقة */
          .print-area-group {
            page-break-inside: avoid;
            margin-bottom: 8px;
          }
          .print-area-heading {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            padding: 4px 6px;
            border-radius: 3px;
            margin-bottom: 4px;
          }
          .print-area-name {
            font-weight: 800;
            font-size: 11px;
            color: #065f46;
          }
          .print-area-count {
            font-size: 10px;
            color: #444;
          }

          /* الجدول */
          .print-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10px;
          }
          .print-table th,
          .print-table td {
            border: 1px solid #999;
            padding: 2px 4px;
            text-align: right;
            vertical-align: middle;
          }
          .print-table th {
            background: #d1fae5;
            font-weight: 800;
            font-size: 9px;
          }
          .print-table tbody tr:nth-child(even) {
            background: #f9fafb;
          }
          .print-table tfoot td {
            background: #fef3c7;
            font-weight: 800;
            font-size: 10px;
          }
          .print-area-subtotal-label {
            text-align: left;
          }

          /* الإجمالي العام */
          .print-grand-total {
            margin-top: 8px;
            padding: 6px 8px;
            border: 2px solid #065f46;
            border-radius: 4px;
            background: #ecfdf5;
            font-size: 11px;
            display: flex;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
          }

          /* توقيعات */
          .print-signatures {
            margin-top: 14px;
            display: flex;
            justify-content: space-between;
            gap: 8mm;
          }
          .print-signatures > div {
            flex: 1;
            text-align: center;
            font-size: 10px;
          }
          .print-sign-line {
            border-bottom: 1px solid #333;
            height: 22px;
            margin-top: 2px;
          }

          .print-area-group table {
            page-break-inside: avoid;
          }

          @page {
            size: A4;
            margin: 8mm;
          }
        }
      `}</style>
    </div>
  );
}

/* ===== صف مستفيد (الشكل العادي) ===== */
function RecipientRow({
  r,
  isCash,
  isMeals,
  unitPrice,
  updating,
  onToggle,
  isReceived = false,
}) {
  const units = r.unitsCount || 1;
  const share = r.shareAmount || 0;
  const productQty = r.productQty || 0;
  const productUnit = r.productUnit || "";
  const beneficiary = r.beneficiary;

  return (
    <div className="p-4 flex items-start justify-between gap-3 hover:bg-gray-50">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {beneficiary?._id ? (
            <Link
              to={`/cases/${beneficiary._id}`}
              className="font-bold text-brand-green-900 hover:underline truncate"
            >
              {beneficiary.name || "—"}
            </Link>
          ) : (
            <span className="font-bold text-brand-green-900">—</span>
          )}
          {beneficiary?.nationalId && (
            <span className="text-xs font-mono text-gray-400">
              {beneficiary.nationalId}
            </span>
          )}
        </div>

        <div className="text-xs text-gray-500 mt-1 flex flex-wrap gap-2">
          {beneficiary?.area?.name && (
            <span>🗺️ {beneficiary.area.name}</span>
          )}
          {beneficiary?.village && <span>📍 {beneficiary.village}</span>}
          {beneficiary?.maritalStatus && (
            <span>{MARITAL_LABELS[beneficiary.maritalStatus] || ""}</span>
          )}
          {beneficiary?.maritalStatus !== "single" && (
            <span>👶 {beneficiary.childrenCount || 0} أولاد</span>
          )}
          {beneficiary?.needLevel && (
            <span className="font-bold">
              {NEED_LABELS[beneficiary.needLevel] || ""}
            </span>
          )}
        </div>

        {beneficiary?.phone && (
          <p className="text-xs text-gray-500 mt-0.5">{beneficiary.phone}</p>
        )}

        {isReceived && r.receivedAt && (
          <p className="text-xs text-brand-green-700 mt-1 font-bold">
            ✓ استلم في {new Date(r.receivedAt).toLocaleDateString("ar-EG")}
          </p>
        )}
      </div>

      <div className="text-right shrink-0 space-y-1">
        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand-green-50 text-brand-green-900 text-xs font-bold">
          {isMeals ? "🍽️" : "📦"} {units} {isMeals ? "وجبة" : "وحدة"}
        </div>

        {isCash ? (
          <p className="font-extrabold text-brand-green-900 text-base">
            {Number(share).toLocaleString()} ج
          </p>
        ) : (
          <p className="font-extrabold text-brand-green-900 text-base">
            {Number(productQty).toLocaleString()} {productUnit}
          </p>
        )}

        {isCash && units > 0 && unitPrice > 0 && (
          <p className="text-[10px] text-gray-400">
            {units} × {unitPrice.toFixed(2)} ج
          </p>
        )}

        {isReceived ? (
          <button
            onClick={() => onToggle(r._id, true)}
            disabled={updating === r._id}
            className="text-xs font-bold text-red-600 hover:text-red-700 hover:underline disabled:opacity-60"
          >
            {updating === r._id ? "⏳..." : "↩️ إلغاء الاستلام"}
          </button>
        ) : (
          <button
            onClick={() => onToggle(r._id, false)}
            disabled={updating === r._id}
            className="px-4 py-2 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 disabled:opacity-60 transition whitespace-nowrap"
          >
            {updating === r._id ? "⏳..." : "✅ تم الاستلام"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ===== كارت إحصائي ===== */
function Stat({ label, value, accent = "gray" }) {
  const styles = {
    gray: "bg-white border-gray-100",
    green: "bg-brand-green-50 border-brand-green-200 text-brand-green-900",
    yellow: "bg-brand-yellow-100 border-brand-yellow-300 text-brand-green-900",
  };
  return (
    <div className={`rounded-2xl border p-4 ${styles[accent]}`}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-extrabold text-brand-green-900 break-words">
        {value}
      </p>
    </div>
  );
}