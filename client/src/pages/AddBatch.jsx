import { useEffect, useMemo, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";

const VILLAGES = ["جصفا", "ميت أبو خالد"];

const NEED_LEVELS = [
  { value: "high", label: "🔴 شديد" },
  { value: "medium", label: "🟠 متوسط" },
  { value: "low", label: "🟢 ضعيف" },
];

const NEED_LABELS = {
  high: "🔴 شديد",
  medium: "🟠 متوسط",
  low: "🟢 ضعيف",
};

const MARITAL_LABELS = {
  single: "أعزب/عزباء",
  married: "متزوج/متزوجة",
  divorced: "مطلق/مطلقة",
  widowed: "أرمل/أرملة",
};

/* خيارات فلتر الحالة الاجتماعية */
const MARITAL_OPTIONS = [
  { value: "single", label: "أعزب/عزباء" },
  { value: "married", label: "متزوج/متزوجة" },
  { value: "divorced", label: "مطلق/مطلقة" },
  { value: "widowed", label: "أرمل/أرملة" },
];

/* 🆕 خيارات فلتر عدد الأبناء */
const CHILDREN_OPTIONS = [
  { value: "0", label: "بدون أبناء" },
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: "5" },
  { value: "6", label: "6" },
  { value: "7", label: "7" },
  { value: "8", label: "8" },
  { value: "9", label: "9" },
  { value: "10+", label: "10 أو أكثر" },
];

const CATEGORY_OPTIONS = [
  { value: "general", label: "📦 توزيع عام (وحدة لكل مستفيد)" },
  { value: "meals", label: "🍽️ توزيع وجبات (حسب عدد الأفراد)" },
];

const PAYMENT_OPTIONS = [
  { value: "cash", label: "💵 صرف نقدي" },
  { value: "inKind", label: "📦 صرف عيني (منتج من الخزنة)" },
];

const ACTIVITY_SUGGESTIONS = [
  "مطبخ المؤسسة",
  "وجبات للموظفين",
  "نشاط اجتماعي",
  "نظافة وصيانة",
  "ضيافة",
  "أخرى",
];

/* helper: toggle عنصر في مصفوفة */
const toggleArr = (arr, val) =>
  arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

/* helper: حساب unitsCount من بيانات الحالة (نفس منطق السيرفر) */
const computeUnitsFromCase = (caseDoc, category) => {
  if (category !== "meals") return 1;
  const kids = Math.max(0, Number(caseDoc.childrenCount) || 0);
  const status = caseDoc.maritalStatus;
  if (status === "single") return 1;
  if (status === "married") return 2 + kids;
  if (status === "divorced" || status === "widowed") return 1 + kids;
  return 1;
};

/* helper: حساب عدد الأفراد من بيانات الحالة */
const computeIndividualsFromCase = (caseDoc) => {
  const kids = Math.max(0, Number(caseDoc.childrenCount) || 0);
  const status = caseDoc.maritalStatus;
  if (status === "single") return 1;
  if (status === "married") return 2 + kids;
  if (status === "divorced" || status === "widowed") return 1 + kids;
  return 1;
};

/* helper: تنسيق آخر صرف */
const formatLastDispense = (lastDispense) => {
  if (!lastDispense) {
    return { text: "لم يتصرف له شيء", color: "text-gray-400", icon: "—" };
  }

  const date = new Date(lastDispense.date).toLocaleDateString("ar-EG");
  const amount = Number(lastDispense.amount || 0).toLocaleString("ar-EG");
  const isCash = lastDispense.type === "cash";
  const icon = isCash ? "💵" : "📦";
  const unit = isCash ? "ج" : "";

  return {
    text: `${date} — ${icon} ${amount} ${unit}`.trim(),
    color: isCash ? "text-green-700" : "text-blue-700",
    icon,
    date,
    amount,
    isCash,
    raw: lastDispense,
  };
};

/* ============================================================
   🖨️ بلوك الطباعة
   ============================================================ */
function PrintBlock({
  batch,
  recipients,
  groupedByArea,
  isCash,
  isInternal,
  isSingle,
  inKindMode,
  bundleName,
  bundleItems,
  categoryLabel,
  paymentLabel,
  unitPrice,
  totalUnits,
  totalIndividuals,
  totalShareAmount,
  totalProductQty,
  singleRecipient,
  attachments,
}) {
  const isBundle = inKindMode === "bundle";

  /* حالة "مستفيد واحد" → طباعة مبسطة */
  if (isSingle && singleRecipient) {
    const b = singleRecipient.beneficiary || {};
    return (
      <div className="print-area">
        <div className="print-header">
          <div className="print-logo-row">
            <div>
              <div className="print-org">مؤسسة النور الخيرية</div>
              <div className="print-org-sub">بجصفا</div>
            </div>
            <div className="print-batch-info">
              <div>
                <b>إذن صرف:</b> لمستفيد واحد
              </div>
              <div>
                <b>الخزنة:</b> {batch.box?.name}
              </div>
              <div>
                <b>التاريخ:</b>{" "}
                {new Date(batch.date).toLocaleDateString("ar-EG")}
              </div>
              <div>
                <b>النوع:</b> {categoryLabel} — {paymentLabel}
              </div>
            </div>
          </div>
          <hr className="print-hr" />
        </div>

        <div className="print-summary">
          <div>
            <b>المستفيد:</b> {b.name || "—"}
          </div>
          <div>
            <b>التليفون:</b> {b.phone || "—"}
          </div>
          <div>
            <b>رقم البطاقة:</b> {b.nationalId || "—"}
          </div>
          <div>
            <b>القرية:</b> {b.village || "—"}
          </div>
          <div>
            <b>المبلغ:</b>{" "}
            {Number(singleRecipient.shareAmount || 0).toLocaleString()} ج
          </div>
        </div>

        {batch.notes && (
          <div className="print-bundle-info">
            <b>ملاحظات:</b> {batch.notes}
          </div>
        )}

        {attachments?.length > 0 && (
          <div className="print-summary">
            <div>
              <b>عدد المرفقات:</b> {attachments.length}
            </div>
          </div>
        )}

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
    );
  }

  return (
    <div className="print-area">
      {/* ترويسة */}
      <div className="print-header">
        <div className="print-logo-row">
          <div>
            <div className="print-org">مؤسسة النور الخيرية</div>
            <div className="print-org-sub">بجصفا</div>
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
              {isBundle ? ` — 🎁 ${bundleName}` : ""}
            </div>
          </div>
        </div>
        <hr className="print-hr" />
      </div>

      {/* ملخص سريع */}
      <div className="print-summary">
        <div>
          <b>عدد الأسر:</b> {recipients.length}
        </div>
        <div>
          <b>إجمالي الأفراد:</b> {totalIndividuals}
        </div>
        <div>
          <b>إجمالي الوحدات:</b> {totalUnits}
        </div>
        {isCash && (
          <>
            <div>
              <b>سعر الوحدة:</b> {unitPrice.toFixed(2)} ج
            </div>
            <div>
              <b>إجمالي المبلغ:</b> {totalShareAmount.toLocaleString()} ج
            </div>
          </>
        )}
        {!isCash && !isBundle && (
          <div>
            <b>إجمالي المنتج:</b> {totalProductQty.toLocaleString()}{" "}
            {batch.product?.unit || ""}
          </div>
        )}
      </div>

      {/* لو كرتونة */}
      {!isCash && isBundle && bundleItems?.length > 0 && (
        <div className="print-bundle-info">
          <b>مكونات {bundleName} (لكل وحدة):</b>
          <div className="print-bundle-items">
            {bundleItems.map((bi, i) => (
              <span key={i} className="print-bundle-item">
                {bi.product?.name || bi.name} × {bi.qty} {bi.unit || ""}
              </span>
            ))}
          </div>
        </div>
      )}

      <h2 className="print-section-title">
        المستفيدون ({recipients.length} أسرة — {totalIndividuals} فرد —{" "}
        {totalUnits} وحدة)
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
              ({group.recipients.length} أسرة — {group.totalIndividuals} فرد —{" "}
              {group.totalUnits} وحدة)
            </span>
          </div>

          <table className="print-table">
            <thead>
              <tr>
                <th>#</th>
                <th>الاسم</th>
                <th>القرية</th>
                {/* 🆕 عمود التليفون — يظهر دايمًا (نقدي وعيني) */}
                <th>التليفون</th>
                <th>أولاد</th>
                <th>الأفراد</th>
                <th>الاحتياج</th>
                <th>الوحدات</th>
                {!isCash && isBundle ? (
                  <th>الكرتونة</th>
                ) : (
                  <th>{isCash ? "الحصة (ج)" : "الكمية"}</th>
                )}
                <th>الاستلام</th>
              </tr>
            </thead>
            <tbody>
              {group.recipients.map((r, i) => {
                const b = r.beneficiary || r;
                const individuals =
                  r.individualsCount ?? computeIndividualsFromCase(b);
                return (
                  <tr key={r._id}>
                    <td>{i + 1}</td>
                    <td className="font-bold">{b?.name || "—"}</td>
                    <td>{b?.village || "—"}</td>
                    {/* 🆕 رقم التليفون — يظهر دايمًا */}
                    <td className="print-phone-cell">
                      {b?.phone || "—"}
                    </td>
                    <td>{b?.childrenCount ?? 0}</td>
                    <td>{individuals}</td>
                    <td>{NEED_LABELS[b?.needLevel] || "—"}</td>
                    <td>{r.unitsCount || 0}</td>
                    <td>
                      {isCash
                        ? `${Number(r.shareAmount || 0).toLocaleString()} ج`
                        : isBundle
                        ? `${r.unitsCount || 0} × 🎁`
                        : `${Number(r.productQty || 0).toLocaleString()} ${
                            r.productUnit || ""
                          }`}
                    </td>
                    <td>{r.received ? "✓" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={8} className="print-area-subtotal-label">
                  إجمالي {group.name}
                </td>
                <td className="font-bold">
                  {isCash
                    ? `${group.totalShareAmount.toLocaleString()} ج`
                    : isBundle
                    ? `${group.totalUnits} كرتونة`
                    : `${group.totalProductQty.toLocaleString()} ${
                        batch.product?.unit || ""
                      }`}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      ))}

      <div className="print-grand-total">
        <div>
          <b>الإجمالي العام:</b> {recipients.length} أسرة — {totalIndividuals}{" "}
          فرد — {totalUnits} وحدة
        </div>
        <div>
          <b>القيمة:</b>{" "}
          {isCash
            ? `${totalShareAmount.toLocaleString()} ج`
            : isBundle
            ? `${totalUnits} كرتونة`
            : `${totalProductQty.toLocaleString()} ${
                batch.product?.unit || ""
              }`}
        </div>
      </div>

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
  );
}

export default function AddBatch() {
  const nav = useNavigate();

  /* ===== نوع الإذن ===== */
  const [type, setType] = useState("recipients"); // recipients | internal | single

  /* ===== نوع التوزيع + نوع الصرف + وضع العيني ===== */
  const [category, setCategory] = useState("general");
  const [paymentType, setPaymentType] = useState("cash");
  const [inKindMode, setInKindMode] = useState("single");

  /* ===== خزنة وأصناف ===== */
  const [boxes, setBoxes] = useState([]);
  const [box, setBox] = useState("");
  const [items, setItems] = useState([{ name: "", qty: 1, unit: "قطعة" }]);
  const [totalValue, setTotalValue] = useState("");

  /* ===== عيني - منتج واحد ===== */
  const [boxStocks, setBoxStocks] = useState([]);
  const [loadingStocks, setLoadingStocks] = useState(false);
  const [productId, setProductId] = useState("");
  const [unitQuantity, setUnitQuantity] = useState("");

  /* ===== عيني - كرتونة ===== */
  const [bundleName, setBundleName] = useState("كرتونة");
  const [bundleItems, setBundleItems] = useState([
    { product: "", qty: 1, unit: "" },
  ]);

  /* ===== داخلي ===== */
  const [activity, setActivity] = useState("");

  /* ===== مشترك ===== */
  const [notes, setNotes] = useState("");

  /* ===== فلاتر ===== */
  const [areas, setAreas] = useState([]);
  const [areaFilter, setAreaFilter] = useState([]);
  const [villageFilter, setVillageFilter] = useState([]);
  const [needLevelFilter, setNeedLevelFilter] = useState([]);
  const [maritalFilter, setMaritalFilter] = useState([]);
  // 🆕 فلتر عدد الأبناء (متعدد)
  const [childrenFilter, setChildrenFilter] = useState([]);

  /* ===== نتائج البحث ===== */
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [search, setSearch] = useState("");

  /* ===== القائمة المختارة ===== */
  const [pickedMap, setPickedMap] = useState({});

  /* ===== مستفيد واحد ===== */
  const [singleCaseId, setSingleCaseId] = useState("");
  const [singleCaseQuery, setSingleCaseQuery] = useState("");
  const [singleAttachments, setSingleAttachments] = useState([]);
  const singleFileInputRef = useRef(null);

  /* ===== رسائل ===== */
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  /* ===== تحميل مبدئي ===== */
  useEffect(() => {
    api.get("/boxes").then((r) => setBoxes(r.data)).catch(() => {});
    api.get("/areas").then((r) => setAreas(r.data)).catch(() => {});
  }, []);

  /* ===== تحميل رصيد المنتجات ===== */
  useEffect(() => {
    if (paymentType !== "inKind" || !box) {
      setBoxStocks([]);
      setProductId("");
      return;
    }
    setLoadingStocks(true);
    api
      .get(`/batches/box-stocks/${box}`)
      .then((r) => setBoxStocks(r.data.stocks || []))
      .catch(() => setBoxStocks([]))
      .finally(() => setLoadingStocks(false));
  }, [box, paymentType]);

  /* ===== تحميل preview تلقائيًا لما type === single ===== */
  useEffect(() => {
    if (type === "single" && !preview && !loadingPreview) {
      loadPreview();
    }
    /* eslint-disable-next-line */
  }, [type]);

  /* ===== جلب المعاينة ===== */
  const loadPreview = async () => {
    setLoadingPreview(true);
    setMsg("");
    setErr("");
    try {
      const p = new URLSearchParams();
      areaFilter.forEach((a) => p.append("area", a));
      villageFilter.forEach((v) => p.append("village", v));
      needLevelFilter.forEach((n) => p.append("needLevel", n));
      maritalFilter.forEach((m) => p.append("maritalStatus", m));
      // 🆕 نرسل عدد الأبناء كقيم مفصولة بفاصلة
      if (childrenFilter.length > 0)
        p.append("childrenCount", childrenFilter.join(","));
      p.append("category", category);

      const { data } = await api.get(`/batches/preview?${p.toString()}`);
      setPreview(data);
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في جلب المستفيدين");
    } finally {
      setLoadingPreview(false);
    }
  };

  /* لما نوع التوزيع يتغير → نحدّث unitsCount */
  useEffect(() => {
    if (preview) loadPreview();
    setPickedMap((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const copy = {};
      Object.values(prev).forEach((r) => {
        copy[r._id] = {
          ...r,
          unitsCount: computeUnitsFromCase(r, category),
          individualsCount: computeIndividualsFromCase(r),
        };
      });
      return copy;
    });
    /* eslint-disable-next-line */
  }, [category]);

  /* ===== بحث محلي ===== */
  const filteredBeneficiaries = useMemo(() => {
    if (!preview) return [];
    if (!search) return preview.beneficiaries;
    return preview.beneficiaries.filter(
      (c) =>
        c.name.includes(search) ||
        (c.phone || "").includes(search) ||
        (c.nationalId || "").includes(search)
    );
  }, [preview, search]);

  /* ===== المستفيد المختار (لمستفيد واحد) ===== */
  const selectedSingleCase = useMemo(
    () => (preview?.beneficiaries || []).find((c) => c._id === singleCaseId),
    [preview, singleCaseId]
  );

  /* قائمة الحالات المفلترة بالبحث */
  const singleFilteredCases = useMemo(() => {
    const list = preview?.beneficiaries || [];
    const q = singleCaseQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const s = `${c.name || ""} ${c.phone || ""} ${c.nationalId || ""} ${
        c.village || ""
      }`.toLowerCase();
      return s.includes(q);
    });
  }, [preview, singleCaseQuery]);

  /* ===== إضافة/إزالة ===== */
  const togglePick = (row) => {
    setPickedMap((prev) => {
      const copy = { ...prev };
      if (copy[row._id]) {
        delete copy[row._id];
      } else {
        copy[row._id] = {
          ...row,
          unitsCount: computeUnitsFromCase(row, category),
          individualsCount: computeIndividualsFromCase(row),
        };
      }
      return copy;
    });
  };

  const addAllFromPreview = () => {
    if (!preview) return;
    setPickedMap((prev) => {
      const copy = { ...prev };
      preview.beneficiaries.forEach((b) => {
        copy[b._id] = {
          ...b,
          unitsCount: computeUnitsFromCase(b, category),
          individualsCount: computeIndividualsFromCase(b),
        };
      });
      return copy;
    });
  };

  const removeAllFromPreview = () => {
    if (!preview) return;
    setPickedMap((prev) => {
      const copy = { ...prev };
      preview.beneficiaries.forEach((b) => {
        delete copy[b._id];
      });
      return copy;
    });
  };

  const clearPicked = () => setPickedMap({});

  const removeOne = (id) => {
    setPickedMap((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  /* ===== أصناف ===== */
  const addItem = () =>
    setItems((prev) => [...prev, { name: "", qty: 1, unit: "قطعة" }]);

  const updateItem = (i, k, v) => {
    const copy = [...items];
    copy[i][k] = v;
    setItems(copy);
  };

  const removeItem = (i) => setItems(items.filter((_, idx) => idx !== i));

  /* ===== مرفقات المستفيد الواحد ===== */
  const handleSingleFiles = (e) => {
    const picked = Array.from(e.target.files || []);
    const maxSize = 10 * 1024 * 1024;
    const valid = picked.filter((f) => f.size <= maxSize);
    if (valid.length < picked.length) {
      setErr("بعض الملفات أكبر من 10 ميجا — تم تجاهلها");
    }
    setSingleAttachments([...singleAttachments, ...valid].slice(0, 10));
    if (singleFileInputRef.current) singleFileInputRef.current.value = "";
  };

  const removeSingleFile = (idx) => {
    setSingleAttachments(singleAttachments.filter((_, i) => i !== idx));
  };

  const clearSingleFiles = () => {
    setSingleAttachments([]);
    if (singleFileInputRef.current) singleFileInputRef.current.value = "";
  };

  /* ===== إجماليات ===== */
  const pickedRows = useMemo(() => Object.values(pickedMap), [pickedMap]);

  const totalUnitsSelected = useMemo(
    () => pickedRows.reduce((s, r) => s + (r.unitsCount || 0), 0),
    [pickedRows]
  );

  const totalIndividualsSelected = useMemo(
    () =>
      pickedRows.reduce(
        (s, r) =>
          s +
          (r.individualsCount ??
            computeIndividualsFromCase(r)),
        0
      ),
    [pickedRows]
  );

  const unitPrice = useMemo(() => {
    if (!totalValue || totalUnitsSelected <= 0) return 0;
    return Number((Number(totalValue) / totalUnitsSelected).toFixed(4));
  }, [totalValue, totalUnitsSelected]);

  const totalDistributed = useMemo(
    () =>
      Number(
        pickedRows
          .reduce((s, r) => s + unitPrice * (r.unitsCount || 1), 0)
          .toFixed(2)
      ),
    [pickedRows, unitPrice]
  );

  const selectedProduct = useMemo(
    () => boxStocks.find((s) => s.product?._id === productId)?.product || null,
    [boxStocks, productId]
  );

  const availableQty = useMemo(() => {
    const s = boxStocks.find((s) => s.product?._id === productId);
    return s?.quantity || 0;
  }, [boxStocks, productId]);

  const hasRecipe = useMemo(
    () =>
      selectedProduct?.type === "final" &&
      Array.isArray(selectedProduct?.recipe) &&
      selectedProduct.recipe.length > 0,
    [selectedProduct]
  );

  const totalProductQtyNeeded = useMemo(() => {
    if (!unitQuantity || Number(unitQuantity) <= 0) return 0;
    if (type === "internal") return Number(unitQuantity);
    return Number((totalUnitsSelected * Number(unitQuantity)).toFixed(3));
  }, [unitQuantity, totalUnitsSelected, type]);

  /* ===== ملخص الكرتونة ===== */
  const bundleSummary = useMemo(() => {
    if (inKindMode !== "bundle" || !bundleItems.length) return [];
    return bundleItems
      .filter((bi) => bi.product && Number(bi.qty) > 0)
      .map((bi) => {
        const stock = boxStocks.find((s) => s.product?._id === bi.product);
        const unitQty = Number(bi.qty);
        const totalQty = Number(
          (
            unitQty * (type === "internal" ? 1 : totalUnitsSelected)
          ).toFixed(3)
        );
        return {
          product: stock?.product,
          unitQty,
          totalQty,
          unit: bi.unit || stock?.product?.unit || "",
          available: stock?.quantity || 0,
          isEnough: (stock?.quantity || 0) >= totalQty,
        };
      });
  }, [inKindMode, bundleItems, boxStocks, totalUnitsSelected, type]);

  const bundleHasError = bundleSummary.some((b) => !b.isEnough);

  /* ===== تجميع المستفيدين حسب المنطقة (للطباعة) ===== */
  const groupedByArea = useMemo(() => {
    const groups = {};
    pickedRows.forEach((r) => {
      const key = r.area || r.village || "بدون منطقة";
      if (!groups[key]) {
        groups[key] = {
          name: key,
          recipients: [],
          totalUnits: 0,
          totalIndividuals: 0,
          totalShareAmount: 0,
          totalProductQty: 0,
        };
      }
      const shareAmount =
        unitPrice > 0
          ? Number((unitPrice * (r.unitsCount || 1)).toFixed(2))
          : 0;
      const productQty = r.productQty || 0;
      const individuals =
        r.individualsCount ?? computeIndividualsFromCase(r);

      groups[key].recipients.push({
        ...r,
        shareAmount,
        individualsCount: individuals,
      });
      groups[key].totalUnits += r.unitsCount || 0;
      groups[key].totalIndividuals += individuals;
      groups[key].totalShareAmount += shareAmount;
      groups[key].totalProductQty += productQty;
    });
    return Object.values(groups).sort((a, b) =>
      a.name.localeCompare(b.name, "ar")
    );
  }, [pickedRows, unitPrice]);

  /* ===== طباعة ===== */
  const handlePrint = () => {
    window.print();
  };

  /* ===== Submit ===== */
  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");

    if (!box) return setErr("اختر الخزنة");

    if (type === "single") {
      if (!singleCaseId) return setErr("اختر المستفيد");
      if (!totalValue || Number(totalValue) <= 0)
        return setErr("أدخل المبلغ");

      setLoading(true);
      try {
        const fd = new FormData();
        fd.append("box", box);
        fd.append("type", "single");
        fd.append("beneficiaryId", singleCaseId);
        fd.append("totalValue", totalValue);
        fd.append("category", category);
        fd.append("paymentType", "cash");
        fd.append("notes", notes || "");
        singleAttachments.forEach((f) => fd.append("attachments", f));

        const { data } = await api.post("/batches", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        setMsg(
          `✅ تم تسجيل صرف ${Number(totalValue).toLocaleString()} ج على الحالة: ${
            selectedSingleCase?.name || ""
          }`
        );

        setTimeout(() => nav(`/batches/${data.batch._id}`), 1200);
      } catch (e) {
        setErr(e.response?.data?.message || "خطأ في الحفظ");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (type === "internal") {
      if (!activity.trim()) return setErr("اكتب النشاط / الغرض");
      if (!notes.trim()) return setErr("الملاحظات إجبارية للصرف الداخلي");
    }

    if (type === "recipients" && pickedRows.length === 0)
      return setErr("اختر مستفيدين على الأقل في القائمة المختارة");

    if (paymentType === "cash") {
      if (!totalValue || Number(totalValue) <= 0)
        return setErr("أدخل القيمة الإجمالية");
    } else if (inKindMode === "single") {
      if (!productId) return setErr("اختر المنتج");
      if (!unitQuantity || Number(unitQuantity) <= 0)
        return setErr(
          type === "internal"
            ? "أدخل الكمية المطلوبة"
            : "أدخل كمية الوحدة الواحدة لكل مستفيد"
        );
      if (totalProductQtyNeeded > availableQty)
        return setErr(
          `رصيد المنتج غير كافٍ. المتاح: ${availableQty}، المطلوب: ${totalProductQtyNeeded}`
        );
    } else {
      if (!bundleItems.some((bi) => bi.product && Number(bi.qty) > 0))
        return setErr("أضف مكون واحد على الأقل للكرتونة");
      if (bundleHasError) {
        const bad = bundleSummary.find((b) => !b.isEnough);
        return setErr(
          `رصيد "${bad.product?.name}" غير كافٍ. المتاح: ${bad.available}، المطلوب: ${bad.totalQty}`
        );
      }
    }

    setLoading(true);
    try {
      const payload = {
        box,
        type,
        category,
        paymentType,
        inKindMode: paymentType === "inKind" ? inKindMode : null,
        items: items.filter((i) => i.name.trim()),
        notes: notes.trim() || undefined,
      };

      if (type === "internal") {
        payload.activity = activity.trim();
      } else {
        payload.targetCount = pickedRows.length;
        payload.beneficiaryIds = pickedRows.map((r) => r._id);
      }

      if (paymentType === "cash") {
        payload.totalValue = Number(totalValue);
      } else if (inKindMode === "single") {
        payload.product = productId;
        payload.unitQuantity = Number(unitQuantity);
        payload.useRecipe = hasRecipe;
      } else {
        payload.bundleName = bundleName.trim() || "كرتونة";
        payload.bundleItems = bundleItems
          .filter((bi) => bi.product && Number(bi.qty) > 0)
          .map((bi) => ({
            product: bi.product,
            qty: Number(bi.qty),
            unit: bi.unit,
          }));
      }

      const { data } = await api.post("/batches", payload);

      let successMsg = "";
      if (type === "internal") {
        successMsg =
          paymentType === "cash"
            ? `✅ تم تسجيل صرف داخلي نقدي — ${activity} — ${totalValue} ج`
            : inKindMode === "single"
            ? `✅ تم تسجيل صرف داخلي عيني — ${activity}`
            : `✅ تم تسجيل صرف داخلي كرتونة "${bundleName}" — ${activity}`;
      } else if (paymentType === "cash") {
        successMsg = `✅ تم إنشاء إذن صرف — ${data.recipientCount} أسرة — إجمالي ${data.totalUnits} وحدة`;
      } else if (inKindMode === "single") {
        successMsg = `✅ تم إنشاء إذن صرف عيني — ${data.recipientCount} أسرة`;
      } else {
        successMsg = `✅ تم إنشاء إذن صرف كرتونة "${bundleName}" — ${data.recipientCount} أسرة`;
      }
      setMsg(successMsg);

      setTimeout(() => nav(`/batches/${data.batch._id}`), 1200);
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحفظ");
    } finally {
      setLoading(false);
    }
  };

  const selectedBoxObj = boxes.find((b) => b._id === box);

  /* ===== متغيرات للطباعة ===== */
  const isInternal = type === "internal";
  const isSingle = type === "single";
  const isCash = paymentType === "cash";
  const categoryLabel = category === "meals" ? "🍽️ وجبات" : "📦 عام";
  const paymentLabel = isCash ? "💵 نقدي" : "📦 عيني";
  const totalShareAmount = pickedRows.reduce(
    (s, r) => s + (unitPrice > 0 ? unitPrice * (r.unitsCount || 1) : 0),
    0
  );
  const totalProductQty = pickedRows.reduce(
    (s, r) => s + (r.productQty || 0),
    0
  );

  const printBatch = {
    box: selectedBoxObj ? { name: selectedBoxObj.name } : { name: "—" },
    date: new Date(),
    activity: type === "internal" ? activity : "",
    product: selectedProduct
      ? { name: selectedProduct.name, unit: selectedProduct.unit }
      : null,
    category,
    paymentType,
    items: items.filter((i) => i.name.trim()),
    notes,
  };

  const printBundleItems =
    inKindMode === "bundle"
      ? bundleItems
          .filter((bi) => bi.product)
          .map((bi) => {
            const stock = boxStocks.find((s) => s.product?._id === bi.product);
            return {
              name: stock?.product?.name || "—",
              qty: Number(bi.qty),
              unit: bi.unit || stock?.product?.unit || "",
            };
          })
      : [];

  const singlePrintRecipient = selectedSingleCase
    ? {
        _id: selectedSingleCase._id,
        beneficiary: selectedSingleCase,
        shareAmount: Number(totalValue || 0),
        unitsCount: 1,
        received: false,
      }
    : null;

  const canShowPrint =
    (type === "single" && selectedSingleCase && totalValue) ||
    pickedRows.length > 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="print:hidden">
        <Link
          to="/batches"
          className="text-sm text-brand-green-700 hover:underline"
        >
          ← رجوع للإذون
        </Link>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            إذن صرف جديد
          </h1>
          {canShowPrint && (
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm"
            >
              🖨️ طباعة (معاينة)
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="print:hidden rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">
          {msg}
        </div>
      )}
      {err && (
        <div className="print:hidden rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
          {err}
        </div>
      )}

      <form onSubmit={submit} className="space-y-6 print:hidden">
        {/* ===== نوع الإذن ===== */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-lg font-bold text-brand-green-900 mb-3">
            نوع الإذن
          </h2>
          <div className="grid grid-cols-3 gap-2 p-1 bg-gray-100 rounded-lg">
            <button
              type="button"
              onClick={() => setType("recipients")}
              className={`py-2.5 rounded-md font-bold text-sm transition ${
                type === "recipients"
                  ? "bg-white text-brand-green-900 shadow-sm"
                  : "text-gray-600 hover:text-brand-green-900"
              }`}
            >
              👥 صرف لمستفيدين
            </button>
            <button
              type="button"
              onClick={() => setType("single")}
              className={`py-2.5 rounded-md font-bold text-sm transition ${
                type === "single"
                  ? "bg-white text-brand-green-900 shadow-sm"
                  : "text-gray-600 hover:text-brand-green-900"
              }`}
            >
              👤 مستفيد واحد
            </button>
            <button
              type="button"
              onClick={() => setType("internal")}
              className={`py-2.5 rounded-md font-bold text-sm transition ${
                type === "internal"
                  ? "bg-white text-brand-green-900 shadow-sm"
                  : "text-gray-600 hover:text-brand-green-900"
              }`}
            >
              🏢 صرف داخلي
            </button>
          </div>

          {type === "internal" && (
            <p className="mt-3 text-xs text-gray-600 bg-amber-50 border border-amber-200 rounded-lg p-3">
              الصرف الداخلي مخصص للأنشطة الداخلية (مطبخ، وجبات موظفين،
              ضيافة...). مش بيحتاج تختار مستفيدين، لكن{" "}
              <b>الملاحظات إجبارية</b>.
            </p>
          )}

          {type === "single" && (
            <p className="mt-3 text-xs text-gray-600 bg-blue-50 border border-blue-200 rounded-lg p-3">
              صرف لمستفيد واحد: تختار مستفيد، تكتب المبلغ، وتقدر ترفع
              مرفقات. هيتسجل <b>مصروف مرتبط بالحالة</b> ويظهر في صفحة
              المصروفات تلقائيًا.
            </p>
          )}
        </div>

        {/* ===== النشاط (لو داخلي) ===== */}
        {type === "internal" && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-3">
            <h2 className="text-lg font-bold text-brand-green-900">
              النشاط / الغرض
            </h2>
            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                النشاط <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                list="activity-suggestions"
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                placeholder="مثال: مطبخ المؤسسة"
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
              />
              <datalist id="activity-suggestions">
                {ACTIVITY_SUGGESTIONS.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
          </div>
        )}

        {/* ===== اختيار المستفيد (لو single) ===== */}
        {type === "single" && (
          <>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-3">
              <h2 className="text-lg font-bold text-brand-green-900">
                المستفيد
              </h2>

              {loadingPreview && (
                <p className="text-xs text-gray-500">
                  جاري تحميل قائمة المستفيدين...
                </p>
              )}

              {!loadingPreview && (preview?.beneficiaries || []).length === 0 && (
                <p className="text-xs text-orange-600 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                  ⚠️ مفيش حالات متاحة — سجّل حالات أول من صفحة الحالات.
                </p>
              )}

              {(preview?.beneficiaries || []).length > 0 && (
                <>
                  <input
                    type="text"
                    placeholder="ابحث بالاسم / التليفون / رقم البطاقة..."
                    value={singleCaseQuery}
                    onChange={(e) => setSingleCaseQuery(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-sm"
                  />

                  <select
                    value={singleCaseId}
                    onChange={(e) => setSingleCaseId(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                  >
                    <option value="">— اختر المستفيد —</option>
                    {singleFilteredCases.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} — {c.phone}
                        {c.village ? ` (${c.village})` : ""}
                      </option>
                    ))}
                  </select>

                  {singleCaseQuery && singleFilteredCases.length === 0 && (
                    <p className="text-xs text-orange-600 font-bold">
                      مفيش نتائج للبحث "{singleCaseQuery}"
                    </p>
                  )}

                  {selectedSingleCase && (
                    <div className="text-xs text-blue-700 font-bold bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 space-y-1">
                      <div>
                        ✓ المستفيد:{" "}
                        <b>{selectedSingleCase.name}</b>
                      </div>
                      <div>
                        📍 {selectedSingleCase.village || "—"}
                        {selectedSingleCase.area &&
                          ` — 🗺️ ${selectedSingleCase.area}`}
                      </div>
                      <div>📞 {selectedSingleCase.phone || "—"}</div>
                      <div>
                        👥 الأفراد:{" "}
                        <b>{computeIndividualsFromCase(selectedSingleCase)}</b>
                      </div>
                      {/* آخر صرف للمستفيد */}
                      {selectedSingleCase.lastDispense && (
                        <div className="text-orange-700">
                          🕐 آخر صرف:{" "}
                          <b>
                            {new Date(
                              selectedSingleCase.lastDispense.date
                            ).toLocaleDateString("ar-EG")}
                          </b>
                          {" — "}
                          {Number(selectedSingleCase.lastDispense.amount || 0).toLocaleString()}{" "}
                          {selectedSingleCase.lastDispense.type === "cash" ? "ج" : ""}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* المرفقات */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-brand-green-900">
                  مرفقات (اختياري)
                </h2>
                {singleAttachments.length > 0 && (
                  <button
                    type="button"
                    onClick={clearSingleFiles}
                    className="text-xs text-red-600 font-bold hover:underline"
                  >
                    إزالة الكل
                  </button>
                )}
              </div>

              <input
                ref={singleFileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                onChange={handleSingleFiles}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 file:mr-3 file:px-3 file:py-1 file:rounded file:border-0 file:bg-brand-green-100 file:text-brand-green-800 file:font-bold"
              />

              {singleAttachments.length > 0 && (
                <>
                  <p className="text-xs text-gray-500">
                    {singleAttachments.length} / 10 ملف مختار — هيتحفظ في فولدر
                    برقم بطاقة المستفيد
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {singleAttachments.map((f, i) => (
                      <div
                        key={i}
                        className="relative border border-gray-200 rounded-lg p-2 bg-gray-50 flex items-center gap-2"
                      >
                        <div className="w-8 h-8 flex items-center justify-center bg-white rounded text-lg shrink-0">
                          {f.type?.startsWith("image/") ? "🖼️" : "📄"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-[11px] text-gray-800 truncate font-bold"
                            title={f.name}
                          >
                            {f.name}
                          </p>
                          <p className="text-[10px] text-gray-500">
                            {(f.size / 1024).toFixed(0)} KB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeSingleFile(i)}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {/* ===== نوع العملية (للمستفيدين فقط) ===== */}
        {type === "recipients" && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-3">
            <h2 className="text-lg font-bold text-brand-green-900">
              نوع العملية
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  نوع الصرف
                </label>
                <select
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                >
                  {PAYMENT_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  طريقة التوزيع
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {paymentType === "inKind" && (
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  طريقة الصرف العيني
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setInKindMode("single")}
                    className={`py-2.5 rounded-md font-bold text-sm transition ${
                      inKindMode === "single"
                        ? "bg-white text-brand-green-900 shadow-sm"
                        : "text-gray-600 hover:text-brand-green-900"
                    }`}
                  >
                    📦 منتج واحد
                  </button>
                  <button
                    type="button"
                    onClick={() => setInKindMode("bundle")}
                    className={`py-2.5 rounded-md font-bold text-sm transition ${
                      inKindMode === "bundle"
                        ? "bg-white text-brand-green-900 shadow-sm"
                        : "text-gray-600 hover:text-brand-green-900"
                    }`}
                  >
                    🎁 كرتونة (مكونات)
                  </button>
                </div>
              </div>
            )}

            {category === "meals" && (
              <div className="text-xs text-gray-600 bg-brand-green-50 border border-brand-green-200 rounded-lg p-3 space-y-1">
                <p className="font-bold text-brand-green-900 mb-1">
                  قواعد حساب الوجبات (لكل أسرة):
                </p>
                <p>• أعزب/عزباء → <b>1 وجبة</b></p>
                <p>• متزوج/متزوجة → <b>2 + عدد الأولاد</b></p>
                <p>• مطلق/مطلقة → <b>1 + عدد الأولاد</b></p>
                <p>• أرمل/أرملة → <b>1 + عدد الأولاد</b></p>
              </div>
            )}

            {category === "general" && (
              <p className="text-xs text-gray-500">
                كل أسرة بتاخد <b>وحدة واحدة</b> بغض النظر عن حجمها.
              </p>
            )}
          </div>
        )}

        {/* ===== نوع الصرف لـ single (نقدي فقط) ===== */}
        {type === "single" && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-3">
            <h2 className="text-lg font-bold text-brand-green-900">
              نوع العملية
            </h2>
            <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
              صرف لمستفيد واحد = <b>نقدي فقط</b>. المبلغ هيتخصم من الخزنة
              ويتسجل كمصروف مرتبط بالحالة.
            </p>

            <div>
              <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                طريقة التوزيع
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* ===== الفلاتر + المعاينة (للمستفيدين فقط) ===== */}
        {type === "recipients" && (
          <>
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-3">
              <h2 className="text-lg font-bold text-brand-green-900">
                فلترة المستفيدين
              </h2>
              <p className="text-xs text-gray-500">
                اختار الفلاتر → جلب → ضيف اللي عايزه للقائمة المختارة. تقدر
                تعيد الفلترة وتضيف ناس تانيين بدون ما القائمة تتمسح.
              </p>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  المناطق
                </label>
                <div className="flex flex-wrap gap-2">
                  {areas.map((a) => {
                    const active = areaFilter.includes(a._id);
                    return (
                      <button
                        key={a._id}
                        type="button"
                        onClick={() =>
                          setAreaFilter(toggleArr(areaFilter, a._id))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                          active
                            ? "bg-brand-green-700 text-white"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  القرى
                </label>
                <div className="flex flex-wrap gap-2">
                  {VILLAGES.map((v) => {
                    const active = villageFilter.includes(v);
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setVillageFilter(toggleArr(villageFilter, v))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                          active
                            ? "bg-brand-green-700 text-white"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  درجات الاحتياج
                </label>
                <div className="flex flex-wrap gap-2">
                  {NEED_LEVELS.map((n) => {
                    const active = needLevelFilter.includes(n.value);
                    return (
                      <button
                        key={n.value}
                        type="button"
                        onClick={() =>
                          setNeedLevelFilter(
                            toggleArr(needLevelFilter, n.value)
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                          active
                            ? "bg-brand-green-700 text-white"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                      >
                        {n.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* فلتر الحالة الاجتماعية */}
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  الحالة الاجتماعية
                </label>
                <div className="flex flex-wrap gap-2">
                  {MARITAL_OPTIONS.map((m) => {
                    const active = maritalFilter.includes(m.value);
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() =>
                          setMaritalFilter(toggleArr(maritalFilter, m.value))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                          active
                            ? "bg-brand-green-700 text-white"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 🆕 فلتر عدد الأبناء — checkboxes */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-bold text-brand-green-900">
                    عدد الأبناء
                    {childrenFilter.length > 0 && (
                      <span className="text-xs font-normal text-gray-500 mr-2">
                        (محدد: {childrenFilter.length})
                      </span>
                    )}
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setChildrenFilter(CHILDREN_OPTIONS.map((o) => o.value))
                      }
                      className="text-xs font-bold text-brand-green-700 hover:underline"
                    >
                      تحديد الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => setChildrenFilter([])}
                      className="text-xs font-bold text-red-600 hover:underline"
                    >
                      مسح الكل
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {CHILDREN_OPTIONS.map((opt) => {
                    const checked = childrenFilter.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border cursor-pointer select-none text-sm font-bold transition ${
                          checked
                            ? "bg-brand-green-50 border-brand-green-500 text-brand-green-900"
                            : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setChildrenFilter((prev) =>
                              toggleArr(prev, opt.value)
                            )
                          }
                          className="w-4 h-4 accent-brand-green-700"
                        />
                        {opt.label}
                      </label>
                    );
                  })}
                </div>

                <p className="text-[11px] text-gray-500 mt-1.5 px-1">
                  💡 اختار أكثر من رقم — مثلاً 3 و 4 و 5 — والسيرفر هيرجّع المستفيدين اللي عندهم أي رقم منهم
                </p>
              </div>

              <button
                type="button"
                onClick={loadPreview}
                disabled={loadingPreview}
                className="w-full sm:w-auto px-6 py-2.5 rounded-lg font-bold text-white bg-brand-green-700 hover:bg-brand-green-800 transition disabled:opacity-60"
              >
                {loadingPreview ? "جاري الجلب..." : "🔍 جلب المستفيدين"}
              </button>
            </div>

            {preview && (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-brand-green-900">
                      نتائج البحث ({preview.totalBeneficiaries})
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      إجمالي الوحدات في البحث:{" "}
                      <b className="text-brand-green-800">
                        {preview.totalUnits}
                      </b>
                      {" — "}في القائمة المختارة:{" "}
                      <b className="text-brand-green-800">
                        {pickedRows.length}
                      </b>{" "}
                      أسرة
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={addAllFromPreview}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg bg-brand-green-50 text-brand-green-900 hover:bg-brand-green-100"
                    >
                      + إضافة الكل
                    </button>
                    <button
                      type="button"
                      onClick={removeAllFromPreview}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
                    >
                      − إزالة الكل
                    </button>
                  </div>
                </div>

                <div className="px-6 py-3 border-b border-gray-100">
                  <input
                    type="text"
                    placeholder="ابحث في النتائج بالاسم أو التليفون أو البطاقة"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                  />
                </div>

                {filteredBeneficiaries.length === 0 ? (
                  <div className="py-12 text-center text-gray-500">
                    لا توجد حالات مطابقة
                  </div>
                ) : (
                  <div className="max-h-[400px] overflow-y-auto divide-y">
                    {filteredBeneficiaries.map((b) => {
                      const isPicked = !!pickedMap[b._id];
                      const displayUnits = isPicked
                        ? pickedMap[b._id].unitsCount
                        : computeUnitsFromCase(b, category);
                      const displayIndividuals = isPicked
                        ? pickedMap[b._id].individualsCount ??
                          computeIndividualsFromCase(b)
                        : computeIndividualsFromCase(b);
                      const lastDispense = b.lastDispense;
                      const lastDispenseInfo = formatLastDispense(lastDispense);

                      return (
                        <label
                          key={b._id}
                          className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition ${
                            isPicked
                              ? "bg-brand-green-50"
                              : "hover:bg-gray-50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isPicked}
                            onChange={() => togglePick(b)}
                            className="w-5 h-5 accent-brand-green-700 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-brand-green-900 truncate">
                                {b.name}
                              </span>
                              <span className="text-xs font-mono text-gray-400">
                                {b.nationalId}
                              </span>
                              {isPicked && (
                                <span className="text-[10px] font-bold text-white bg-brand-green-700 px-1.5 py-0.5 rounded">
                                  ✓ في القائمة
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap gap-2">
                              {b.village && <span>📍 {b.village}</span>}
                              {b.area && <span>🗺️ {b.area}</span>}
                              <span>
                                {MARITAL_LABELS[b.maritalStatus] || ""}
                              </span>
                              {b.maritalStatus !== "single" && (
                                <span>👶 {b.childrenCount || 0} أولاد</span>
                              )}
                              <span className="font-bold">
                                {NEED_LABELS[b.needLevel] || ""}
                              </span>
                              <span
                                className={`font-bold ${lastDispenseInfo.color}`}
                                title={
                                  lastDispense
                                    ? `آخر صرف: ${lastDispenseInfo.date} — ${lastDispenseInfo.amount} ${
                                        lastDispenseInfo.isCash ? "ج" : "وحدة"
                                      }`
                                    : "لم يتصرف له شيء"
                                }
                              >
                                🕐 {lastDispenseInfo.text}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 space-y-0.5">
                            <div>
                              <div className="text-[10px] text-gray-500">
                                الأفراد
                              </div>
                              <div className="font-extrabold text-blue-700 text-sm">
                                {displayIndividuals}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-gray-500">
                                الوحدات
                              </div>
                              <div className="font-extrabold text-brand-green-900 text-sm">
                                {displayUnits}
                              </div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ===== القائمة المختارة + ملخص إجمالي ===== */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-brand-green-50">
                <div>
                  <h2 className="text-lg font-bold text-brand-green-900">
                    القائمة المختارة ({pickedRows.length} أسرة)
                  </h2>
                  <p className="text-xs text-gray-600 mt-0.5">
                    {paymentType === "cash" && unitPrice > 0 && (
                      <>
                        سعر الوحدة:{" "}
                        <b className="text-brand-green-800">
                          {unitPrice.toFixed(2)} ج
                        </b>
                      </>
                    )}
                  </p>
                </div>
                {pickedRows.length > 0 && (
                  <button
                    type="button"
                    onClick={clearPicked}
                    className="text-xs font-bold px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                  >
                    🗑️ مسح الكل
                  </button>
                )}
              </div>

              {/* بطاقة الإجماليات */}
              {pickedRows.length > 0 && (
                <div className="grid grid-cols-3 gap-2 px-4 py-3 bg-white border-b border-gray-100">
                  <div className="rounded-xl bg-brand-green-50 border border-brand-green-100 px-3 py-2.5 text-center">
                    <p className="text-[10px] text-gray-500 font-bold">
                      عدد الأسر
                    </p>
                    <p className="text-xl font-extrabold text-brand-green-900">
                      {pickedRows.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-blue-50 border border-blue-100 px-3 py-2.5 text-center">
                    <p className="text-[10px] text-gray-500 font-bold">
                      إجمالي الأفراد
                    </p>
                    <p className="text-xl font-extrabold text-blue-700">
                      {totalIndividualsSelected}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-100 px-3 py-2.5 text-center">
                    <p className="text-[10px] text-gray-500 font-bold">
                      إجمالي الوحدات
                    </p>
                    <p className="text-xl font-extrabold text-amber-700">
                      {totalUnitsSelected}
                    </p>
                  </div>
                </div>
              )}

              {pickedRows.length === 0 ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  لم تختر أي مستفيدين بعد — استخدم الفلاتر فوق وضيف من
                  النتائج
                </div>
              ) : (
                <div className="max-h-[400px] overflow-y-auto divide-y">
                  {pickedRows.map((r) => {
                    const individuals =
                      r.individualsCount ?? computeIndividualsFromCase(r);
                    const lastDispenseInfo = formatLastDispense(r.lastDispense);
                    return (
                      <div
                        key={r._id}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-brand-green-900 truncate">
                              {r.name}
                            </span>
                            <span className="text-xs font-mono text-gray-400">
                              {r.nationalId}
                            </span>
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap gap-2">
                            {r.village && <span>📍 {r.village}</span>}
                            {r.area && <span>🗺️ {r.area}</span>}
                            <span>
                              {MARITAL_LABELS[r.maritalStatus] || ""}
                            </span>
                            {r.maritalStatus !== "single" && (
                              <span>👶 {r.childrenCount || 0} أولاد</span>
                            )}
                            <span className="font-bold">
                              {NEED_LABELS[r.needLevel] || ""}
                            </span>
                            <span
                              className={`font-bold ${lastDispenseInfo.color}`}
                            >
                              🕐 {lastDispenseInfo.text}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <div>
                            <div className="text-[10px] text-gray-500">
                              الأفراد
                            </div>
                            <div className="font-extrabold text-blue-700">
                              {individuals}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-gray-500">
                              الوحدات
                            </div>
                            <div className="font-extrabold text-brand-green-900">
                              {r.unitsCount}
                            </div>
                          </div>
                          {paymentType === "cash" && unitPrice > 0 && (
                            <div className="text-xs text-brand-green-700 font-bold">
                              {(unitPrice * (r.unitsCount || 1)).toFixed(2)} ج
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeOne(r._id)}
                          className="px-2 py-1 rounded text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {paymentType === "cash" &&
                pickedRows.length > 0 &&
                totalValue &&
                Number(totalValue) > 0 && (
                  <div className="px-6 py-3 bg-brand-green-100 border-t border-brand-green-200 text-sm text-brand-green-900 space-y-1">
                    <div className="flex justify-between">
                      <span>إجمالي المبلغ:</span>
                      <b>{Number(totalValue).toLocaleString()} ج</b>
                    </div>
                    <div className="flex justify-between">
                      <span>إجمالي الموزع (حسب الوحدات):</span>
                      <b>{totalDistributed.toLocaleString()} ج</b>
                    </div>
                    <div className="flex justify-between text-xs text-brand-green-800 pt-1 border-t border-brand-green-200/60">
                      <span>
                        {pickedRows.length} أسرة — {totalIndividualsSelected}{" "}
                        فرد — {totalUnitsSelected} وحدة
                      </span>
                      <span>سعر الوحدة: {unitPrice.toFixed(2)} ج</span>
                    </div>
                  </div>
                )}
            </div>
          </>
        )}

        {/* ===== بيانات الإذن ===== */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <h2 className="text-lg font-bold text-brand-green-900">
            بيانات الإذن
          </h2>

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              الخزنة <span className="text-red-500">*</span>
            </label>
            <select
              value={box}
              onChange={(e) => setBox(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
            >
              <option value="">— اختر —</option>
              {boxes.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} (نقدي:{" "}
                  {Number(b.currentBalance).toLocaleString()} ج)
                </option>
              ))}
            </select>
            {selectedBoxObj && (
              <p className="mt-1 text-xs text-gray-500">
                الرصيد النقدي الحالي:{" "}
                <b className="text-brand-green-800">
                  {Number(selectedBoxObj.currentBalance).toLocaleString()} ج
                </b>
              </p>
            )}
          </div>

          {(paymentType === "cash" || type === "single") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                  {type === "single" ? "المبلغ (ج)" : "القيمة الإجمالية (ج)"}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={totalValue}
                  onChange={(e) => setTotalValue(e.target.value)}
                  placeholder="مثال: 2000"
                  className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
                />
              </div>

              {type === "recipients" && (
                <div>
                  <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                    عدد الأسر المختارة
                  </label>
                  <input
                    type="number"
                    value={pickedRows.length}
                    readOnly
                    className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-100 text-gray-700 cursor-not-allowed"
                  />
                </div>
              )}

              {type === "recipients" &&
                totalValue &&
                pickedRows.length > 0 && (
                  <div className="sm:col-span-2 rounded-lg bg-brand-green-50 px-4 py-2.5 text-sm text-brand-green-800 space-y-1">
                    <div>
                      <b>{pickedRows.length}</b> أسرة —{" "}
                      <b>{totalIndividualsSelected}</b> فرد —{" "}
                      <b>{totalUnitsSelected}</b> وحدة
                      {" — "}سعر الوحدة:{" "}
                      <b>{unitPrice.toFixed(2)} ج</b>
                    </div>
                    <div className="text-xs">
                      المبلغ هيتوزع حسب عدد وحدات كل أسرة (مش بالتساوي).
                    </div>
                  </div>
                )}

              {type === "single" && selectedSingleCase && totalValue && (
                <div className="sm:col-span-2 rounded-lg bg-blue-50 border border-blue-200 px-4 py-2.5 text-sm text-blue-800 space-y-1">
                  <div>
                    المستفيد: <b>{selectedSingleCase.name}</b>
                  </div>
                  <div>
                    الأفراد:{" "}
                    <b>{computeIndividualsFromCase(selectedSingleCase)}</b>
                  </div>
                  <div>
                    المبلغ: <b>{Number(totalValue).toLocaleString()} ج</b>
                  </div>
                  <div className="text-xs">
                    هيتسجل مصروف مرتبط بالحالة + يظهر في صفحة المصروفات.
                  </div>
                </div>
              )}
            </div>
          )}

          {paymentType === "inKind" && type === "recipients" && (
            <div className="space-y-3">
              {!box && (
                <p className="text-xs text-gray-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  اختر الخزنة الأول عشان تشوف المنتجات المتاحة.
                </p>
              )}

              {box && loadingStocks && (
                <p className="text-xs text-gray-500">
                  جاري تحميل المنتجات...
                </p>
              )}

              {box && !loadingStocks && boxStocks.length === 0 && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  ⚠️ الخزنة دي مفيهاش رصيد منتجات.
                </p>
              )}

              {box && boxStocks.length > 0 && inKindMode === "single" && (
                <div className="space-y-3 p-4 bg-brand-green-50 border border-brand-green-200 rounded-lg">
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                      المنتج <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={productId}
                      onChange={(e) => setProductId(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white"
                    >
                      <option value="">— اختر المنتج —</option>
                      {boxStocks.map((s) => (
                        <option key={s.product?._id} value={s.product?._id}>
                          {s.product?.name} — متاح{" "}
                          {Number(s.quantity).toLocaleString()}{" "}
                          {s.product?.unit}
                          {s.product?.type === "final" ? " (نهائي)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                        كمية الوحدة الواحدة لكل مستفيد{" "}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={unitQuantity}
                        onChange={(e) => setUnitQuantity(e.target.value)}
                        placeholder="مثال: 0.5"
                        className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                        المتاح في الخزنة
                      </label>
                      <input
                        type="text"
                        value={`${availableQty} ${
                          selectedProduct?.unit || ""
                        }`}
                        readOnly
                        className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-100 text-gray-700 cursor-not-allowed"
                      />
                    </div>
                  </div>

                  {unitQuantity &&
                    Number(unitQuantity) > 0 &&
                    pickedRows.length > 0 && (
                      <div
                        className={`rounded-lg px-4 py-2.5 text-sm font-bold ${
                          totalProductQtyNeeded > availableQty
                            ? "bg-red-50 text-red-700 border border-red-200"
                            : "bg-white text-brand-green-800 border border-brand-green-200"
                        }`}
                      >
                        الإجمالي المطلوب: {totalProductQtyNeeded}{" "}
                        {selectedProduct?.unit || ""} ({totalUnitsSelected} وحدة
                        × {unitQuantity})
                        {totalProductQtyNeeded > availableQty && (
                          <> — ⚠️ أعلى من المتاح ({availableQty})</>
                        )}
                      </div>
                    )}
                </div>
              )}

              {box && boxStocks.length > 0 && inKindMode === "bundle" && (
                <div className="space-y-3 p-4 bg-brand-green-50 border border-brand-green-200 rounded-lg">
                  <div>
                    <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
                      اسم الكرتونة
                    </label>
                    <input
                      type="text"
                      value={bundleName}
                      onChange={(e) => setBundleName(e.target.value)}
                      placeholder="مثال: كرتونة رمضان"
                      className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-bold text-brand-green-900">
                        مكونات الكرتونة (لكل وحدة)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setBundleItems([
                            ...bundleItems,
                            { product: "", qty: 1, unit: "" },
                          ])
                        }
                        className="text-xs font-bold text-brand-green-700 hover:underline"
                      >
                        + إضافة مكوّن
                      </button>
                    </div>

                    {bundleItems.map((bi, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-[1fr_100px_120px_auto] gap-2"
                      >
                        <select
                          value={bi.product}
                          onChange={(e) => {
                            const pid = e.target.value;
                            const stock = boxStocks.find(
                              (s) => s.product?._id === pid
                            );
                            const unit = stock?.product?.unit || "";
                            const copy = [...bundleItems];
                            copy[idx] = { ...copy[idx], product: pid, unit };
                            setBundleItems(copy);
                          }}
                          className="px-3 py-2 rounded-lg border border-gray-200 bg-white"
                        >
                          <option value="">— اختر المنتج —</option>
                          {boxStocks.map((s) => (
                            <option key={s.product?._id} value={s.product?._id}>
                              {s.product?.name} — متاح {s.quantity}{" "}
                              {s.product?.unit}
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
                          value={bi.qty}
                          onChange={(e) => {
                            const copy = [...bundleItems];
                            copy[idx].qty = e.target.value;
                            setBundleItems(copy);
                          }}
                          placeholder="الكمية"
                          className="px-3 py-2 rounded-lg border border-gray-200 bg-white"
                        />

                        <input
                          type="text"
                          value={bi.unit}
                          onChange={(e) => {
                            const copy = [...bundleItems];
                            copy[idx].unit = e.target.value;
                            setBundleItems(copy);
                          }}
                          placeholder="الوحدة"
                          className="px-3 py-2 rounded-lg border border-gray-200 bg-white"
                        />

                        <button
                          type="button"
                          onClick={() => {
                            const copy = bundleItems.filter(
                              (_, i) => i !== idx
                            );
                            setBundleItems(copy);
                          }}
                          disabled={bundleItems.length <= 1}
                          className="px-3 py-2 rounded-lg text-red-600 bg-red-50 hover:bg-red-100 disabled:opacity-40"
                        >
                          ✕
                        </button>
                      </div>
                    ))}

                    {bundleSummary.length > 0 && pickedRows.length > 0 && (
                      <div className="rounded-lg bg-white border border-brand-green-200 p-3 space-y-1 text-sm">
                        <p className="font-bold text-brand-green-900 mb-1">
                          💡 ملخص الصرف المتوقع ({totalUnitsSelected} وحدة ×
                          الكرتونة):
                        </p>
                        {bundleSummary.map((b, i) => (
                          <div
                            key={i}
                            className={`flex justify-between ${
                              b.isEnough ? "text-gray-700" : "text-red-600"
                            }`}
                          >
                            <span>
                              {b.product?.name || "—"} × {b.unitQty} ×{" "}
                              {totalUnitsSelected} = {b.totalQty} {b.unit}
                            </span>
                            <span className="font-bold">
                              {b.isEnough
                                ? `متاح: ${b.available} ✓`
                                : `⚠️ متاح: ${b.available}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              الأصناف (اختياري)
            </label>
            <div className="space-y-2">
              {items.map((it, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_100px_120px_auto] gap-2"
                >
                  <input
                    placeholder="اسم الصنف"
                    value={it.name}
                    onChange={(e) => updateItem(i, "name", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                  <input
                    type="number"
                    min="1"
                    placeholder="الكمية"
                    value={it.qty}
                    onChange={(e) => updateItem(i, "qty", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                  <input
                    placeholder="الوحدة"
                    value={it.unit}
                    onChange={(e) => updateItem(i, "unit", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50"
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(i)}
                    className="px-3 py-2 rounded-lg text-red-600 bg-red-50 hover:bg-red-100"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addItem}
              className="mt-2 text-sm font-bold text-brand-green-700 hover:underline"
            >
              + إضافة صنف
            </button>
          </div>

          <div>
            <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
              ملاحظات{" "}
              {type === "internal" && <span className="text-red-500">*</span>}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                type === "internal" ? "اكتب الغرض بالتفصيل" : "اختياري"
              }
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50"
            />
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 py-3 rounded-lg font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
          >
            {loading
              ? "جاري الحفظ..."
              : type === "single"
              ? "حفظ صرف المستفيد"
              : type === "internal"
              ? "حفظ الصرف الداخلي"
              : `حفظ الإذن (${pickedRows.length} أسرة — ${totalIndividualsSelected} فرد)`}
          </button>
          <Link
            to="/batches"
            className="flex-1 py-3 rounded-lg font-bold text-center text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
          >
            إلغاء
          </Link>
        </div>
      </form>

      {canShowPrint && (
        <div id="print-section">
          <PrintBlock
            batch={printBatch}
            recipients={pickedRows}
            groupedByArea={groupedByArea}
            isCash={isCash}
            isInternal={isInternal}
            isSingle={isSingle}
            inKindMode={inKindMode}
            bundleName={bundleName}
            bundleItems={printBundleItems}
            categoryLabel={categoryLabel}
            paymentLabel={paymentLabel}
            unitPrice={unitPrice}
            totalUnits={totalUnitsSelected}
            totalIndividuals={totalIndividualsSelected}
            totalShareAmount={totalShareAmount}
            totalProductQty={totalProductQty}
            singleRecipient={singlePrintRecipient}
            attachments={singleAttachments}
          />
        </div>
      )}

      <style>{`
        .print-area { display: none; }

        @media print {
          body * { visibility: hidden; }
          #print-section, #print-section * { visibility: visible; }
          #print-section {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 10mm;
            background: white;
            color: black;
            font-size: 11px;
          }
          .print\\:hidden { display: none !important; }
          .print-area { display: block !important; }

          .print-logo-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 10mm;
            margin-bottom: 6px;
          }
          .print-org { font-size: 16px; font-weight: 800; color: #065f46; }
          .print-org-sub { font-size: 11px; color: #555; }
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

          .print-summary {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            padding: 6px 8px;
            border-radius: 4px;
            font-size: 10px;
            margin-bottom: 8px;
          }
          .print-summary > div { white-space: nowrap; }

          .print-bundle-info {
            background: #fef9c3;
            border: 1px solid #fde047;
            padding: 6px 8px;
            border-radius: 4px;
            font-size: 10px;
            margin-bottom: 8px;
          }
          .print-bundle-items {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 3px;
          }
          .print-bundle-item {
            background: white;
            border: 1px solid #999;
            padding: 2px 6px;
            border-radius: 3px;
            font-size: 9px;
          }

          .print-section-title {
            font-size: 13px;
            font-weight: 800;
            color: #065f46;
            margin: 10px 0 6px;
          }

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
          .print-area-name { font-weight: 800; font-size: 11px; color: #065f46; }
          .print-area-count { font-size: 10px; color: #444; }

          .print-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10px;
          }
          .print-table th, .print-table td {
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
          .print-table tbody tr:nth-child(even) { background: #f9fafb; }
          .print-table tfoot td {
            background: #fef3c7;
            font-weight: 800;
            font-size: 10px;
          }
          .print-area-subtotal-label { text-align: left; }

          /* 🆕 خلية التليفون — تنسيق أصغر شوية عشان تتسع */
          .print-phone-cell {
            font-family: inherit;
            font-size: 10px;
	    font-weight: 800;
            direction: ltr;
            text-align: center;
            white-space: nowrap;
            color: #000;
          }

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

          .print-area-group table { page-break-inside: avoid; }

          @page { size: A4; margin: 8mm; }
        }
      `}</style>
    </div>
  );
}