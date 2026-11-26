import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import api from "../api";
import logo from "../../logo.png";

const NEED_LEVELS = [
  { value: "", label: "كل درجات الاحتياج" },
  { value: "high", label: "🔴 شديد" },
  { value: "medium", label: "🟠 متوسط" },
  { value: "low", label: "🟢 ضعيف" },
];

const NEED_LABELS = {
  high: "شديد",
  medium: "متوسط",
  low: "ضعيف",
};

const MARITAL_LABELS = {
  single: "أعزب / عزباء",
  married: "متزوج / متزوجة",
  divorced: "مطلق / مطلقة",
  widowed: "أرمل / أرملة",
};

const money = (value) =>
  `${Number(value || 0).toLocaleString("ar-EG")} ج.م`;

const dateFormat = (value) => {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("ar-EG");
};

export default function BoxStatement() {
  const { id } = useParams();
  const location = useLocation();
  const printRef = useRef(null);

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [needLevel, setNeedLevel] = useState("");
  const [area, setArea] = useState("");
  const [village, setVillage] = useState("");
  const [q, setQ] = useState("");

  const [areas, setAreas] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const [expandedBatches, setExpandedBatches] = useState({});

  /* 🆕 حالة مودال التسوية */
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [settlementLoading, setSettlementLoading] = useState(false);
  const [settlementSubmitting, setSettlementSubmitting] = useState(false);
  const [settlementSystemBalance, setSettlementSystemBalance] = useState(0);
  const [settlementActual, setSettlementActual] = useState("");
  const [settlementReason, setSettlementReason] = useState("");
  const [settlementNote, setSettlementNote] = useState("");
  const [settlementError, setSettlementError] = useState("");

  const toggleBatch = (batchId) => {
    setExpandedBatches((prev) => ({
      ...prev,
      [batchId]: !prev[batchId],
    }));
  };

  // تحميل كشف الحساب
  const load = useCallback(async (filters = null) => {
    setLoading(true);
    setError("");

    const values = filters || {
      from,
      to,
      needLevel,
      area,
      village,
      q,
    };

    const params = new URLSearchParams();

    Object.entries(values).forEach(([key, value]) => {
      if (value) params.append(key, value);
    });

    try {
      const response = await api.get(
        `/boxes/${id}/statement?${params.toString()}`,
        {
          headers: {
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          },
        }
      );

      setData(response.data);
    } catch (err) {
      console.error("Statement loading error:", err);
      setError(
        err.response?.data?.message ||
        "حدث خطأ أثناء تحميل كشف الحساب"
      );
    } finally {
      setLoading(false);
    }
  }, [id, from, to, needLevel, area, village, q]);

  // تحميل المناطق
  useEffect(() => {
    api.get("/areas")
      .then((response) => setAreas(response.data || []))
      .catch((err) => console.error("Areas error:", err));
  }, []);

  // تحميل أولي عند فتح الخزنة أو تغييرها
  useEffect(() => {
    load();
  }, [id]);

  // تحديث البيانات عند الرجوع للتطبيق
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") load();
    };

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  // تحديث عند تغيير المسار
  useEffect(() => {
    if (location.pathname === `/boxes/${id}/statement`) {
      load();
    }
  }, [location.pathname]);

  // مسح الفلاتر
  const clearFilters = () => {
    const empty = {
      from: "",
      to: "",
      needLevel: "",
      area: "",
      village: "",
      q: "",
    };

    setFrom("");
    setTo("");
    setNeedLevel("");
    setArea("");
    setVillage("");
    setQ("");

    load(empty);
  };

  // تصدير PDF باستخدام نافذة الطباعة
  const handleExportPDF = async () => {
    if (!printRef.current || !data) {
      alert("لا توجد بيانات جاهزة للتصدير");
      return;
    }

    try {
      setExporting(true);

      // انتظار اكتمال تحديث واجهة الطباعة
      await new Promise((resolve) => setTimeout(resolve, 300));

      const images = printRef.current.querySelectorAll("img");

      await Promise.all(
        Array.from(images).map((img) => {
          if (img.complete) return Promise.resolve();

          return new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
          });
        })
      );

      window.print();
    } catch (err) {
      console.error("PDF export error:", err);
      alert("تعذر فتح نافذة الطباعة");
    } finally {
      setExporting(false);
    }
  };

  /* ============================================
     🆕 دوال التسوية
     ============================================ */
  const openSettlementModal = async () => {
    setSettlementError("");
    setSettlementSubmitting(false);
    setSettlementActual("");
    setSettlementReason("");
    setSettlementNote("");
    setSettlementLoading(true);

    try {
      // نجيب الرصيد الدفتري الحقيقي (من غير فلاتر)
      const response = await api.get(`/boxes/${id}/statement`);
      setSettlementSystemBalance(response.data.closingBalance || 0);
      setShowSettlementModal(true);
    } catch (err) {
      alert(
        err.response?.data?.message || "تعذر جلب الرصيد الحالي للخزنة"
      );
    } finally {
      setSettlementLoading(false);
    }
  };

  const closeSettlementModal = () => {
    if (settlementSubmitting) return;
    setShowSettlementModal(false);
    setSettlementActual("");
    setSettlementReason("");
    setSettlementNote("");
    setSettlementError("");
  };

  const submitSettlement = async () => {
    const actual = Number(settlementActual);
    if (!Number.isFinite(actual) || actual < 0) {
      setSettlementError("الرجاء إدخال رصيد فعلي صحيح (رقم موجب)");
      return;
    }

    setSettlementSubmitting(true);
    setSettlementError("");

    try {
      await api.post(`/boxes/${id}/settle`, {
        actualBalance: actual,
        reason: settlementReason.trim(),
        note: settlementNote.trim(),
      });

      setShowSettlementModal(false);
      setSettlementActual("");
      setSettlementReason("");
      setSettlementNote("");
      await load();
    } catch (err) {
      setSettlementError(
        err.response?.data?.message || "تعذر حفظ التسوية"
      );
    } finally {
      setSettlementSubmitting(false);
    }
  };

  // إحصائيات أذون الصرف
  const batchStats = useMemo(() => {
    if (!data?.statement) {
      return {
        batchesWithRecipients: 0,
        totalRecipients: 0,
      };
    }

    let batchesWithRecipients = 0;
    let totalRecipients = 0;

    data.statement.forEach((item) => {
      if (
        item.type === "إذن صرف جماعي" &&
        item.recipients?.length > 0
      ) {
        batchesWithRecipients++;
        totalRecipients += item.recipients.length;
      }
    });

    return {
      batchesWithRecipients,
      totalRecipients,
    };
  }, [data]);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="w-12 h-12 border-4 border-green-100 border-t-green-700 rounded-full animate-spin" />
        <p className="mt-4 font-bold text-gray-500">
          جاري تحميل كشف الحساب...
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white rounded-2xl p-10 text-center shadow-sm">
        <div className="text-5xl mb-4">⚠️</div>
        <h2 className="text-xl font-bold text-red-600">
          تعذر تحميل كشف الحساب
        </h2>
        <p className="text-gray-500 mt-2">
          {error || "تأكد من اتصال الإنترنت وحاول مرة أخرى"}
        </p>
        <button
          onClick={() => load()}
          className="mt-5 px-6 py-3 bg-green-700 text-white rounded-xl font-bold"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const {
    box,
    openingBalance,
    totalIn,
    totalOut,
    closingBalance,
    statement = [],
    settlementsCount = 0,
    settlementsNet = 0,
  } = data;

  const hasAnyFilter =
    from || to || needLevel || area || village || q;

  const selectedArea = areas.find((a) => a._id === area);

  /* 🆕 حساب الفرق في المودال */
  const computedDiff =
    (Number(settlementActual) || 0) - (Number(settlementSystemBalance) || 0);

  return (
    <div className="box-statement-page space-y-6" dir="rtl">

      {/* CSS خاص بالطباعة والتصميم المتجاوب */}
      <style>{`
        @page {
          size: A4 landscape;
          margin: 10mm;
        }

        @media print {
          html, body {
            background: #fff !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body * {
            visibility: hidden !important;
          }

          .statement-print-area,
          .statement-print-area * {
            visibility: visible !important;
          }

          .statement-print-area {
            position: absolute !important;
            top: 0 !important;
            right: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
            box-shadow: none !important;
            border: none !important;
          }

          .no-print {
            display: none !important;
          }

          .print-header {
            display: flex !important;
          }

          .print-stats {
            display: grid !important;
            grid-template-columns: repeat(4, 1fr) !important;
          }

          .statement-table {
            width: 100% !important;
            min-width: 0 !important;
            border-collapse: collapse !important;
          }

          .statement-table th,
          .statement-table td {
            border: 1px solid #d1d5db !important;
            padding: 7px 8px !important;
            font-size: 10px !important;
          }

          .statement-table thead {
            display: table-header-group;
          }

          .statement-table tr {
            break-inside: avoid;
          }

          .statement-table tfoot {
            display: table-row-group;
          }

          .recipient-print-details {
            display: table-row !important;
          }

          .print-break {
            break-inside: avoid;
          }

          .print-stat-card {
            color: #14532d !important;
            background: #f0fdf4 !important;
            border: 1px solid #bbf7d0 !important;
            box-shadow: none !important;
          }

          .print-stat-card.yellow {
            background: #fffbeb !important;
            border-color: #fde68a !important;
          }

          .statement-table .text-red-600 {
            color: #b91c1c !important;
          }
        }

        .print-header {
          display: none;
        }

        @media screen {
          .print-header {
            display: none;
          }
        }

        /* ===== التصميم المتجاوب للتلفون ===== */

        /* بطاقات الحركات على الموبايل */
        .statement-mobile-card {
          display: none;
        }

        @media (max-width: 767px) {
          .statement-table {
            display: none;
          }

          .statement-mobile-card {
            display: block;
          }

          .mobile-action-btn {
            flex: 1 1 auto;
            min-width: 0;
            justify-content: center;
            padding: 12px 10px;
            font-size: 13px;
          }

          .mobile-stats-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }

          .mobile-filter-grid {
            grid-template-columns: 1fr !important;
          }
        }

        @media (max-width: 400px) {
          .mobile-stats-grid {
            grid-template-columns: 1fr !important;
          }

          .mobile-action-btn {
            width: 100%;
            flex: 1 1 100%;
          }
        }

        .mobile-card {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 14px;
          padding: 14px;
          margin-bottom: 12px;
          box-shadow: 0 1px 2px rgba(0,0,0,0.03);
        }

        .mobile-card:last-child {
          margin-bottom: 0;
        }

        .mobile-card-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 0;
          border-bottom: 1px dashed #f1f5f9;
        }

        .mobile-card-row:last-child {
          border-bottom: none;
        }

        .mobile-card-label {
          font-size: 12px;
          color: #6b7280;
          font-weight: 700;
        }

        .mobile-card-value {
          font-size: 13px;
          font-weight: 800;
          color: #111827;
          text-align: left;
        }

        .mobile-balance-box {
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 10px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .recipient-mobile-item {
          background: #ffffff;
          border: 1px solid #d1fae5;
          border-radius: 10px;
          padding: 10px;
          margin-bottom: 8px;
          font-size: 12px;
          line-height: 1.8;
        }

        .recipient-mobile-item:last-child {
          margin-bottom: 0;
        }

        .recipient-chip {
          display: inline-block;
          background: #f3f4f6;
          color: #374151;
          border-radius: 6px;
          padding: 2px 8px;
          margin: 2px 3px 2px 0;
          font-size: 11px;
          font-weight: 700;
        }

        .filter-input {
          width: 100%;
          padding: 12px 14px;
          border: 1px solid #e5e7eb;
          background: #f9fafb;
          border-radius: 12px;
          outline: none;
          transition: all .2s;
          color: #1f2937;
          font-size: 14px;
        }

        .filter-input:focus {
          border-color: #15803d;
          background: white;
          box-shadow: 0 0 0 3px rgba(21,128,61,.08);
        }
      `}</style>

      {/* رأس الصفحة */}
      <div className="no-print bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 sm:gap-5">

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 bg-green-50 rounded-2xl flex items-center justify-center p-2 shrink-0">
              <img
                src={logo}
                alt="مؤسسة النور"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="min-w-0">
              <Link
                to="/"
                className="text-xs sm:text-sm font-bold text-green-700 hover:underline"
              >
                ← العودة للوحة التحكم
              </Link>

              <h1 className="text-lg sm:text-2xl font-extrabold text-gray-900 mt-1 truncate">
                كشف حساب الخزنة
              </h1>

              <p className="text-xs sm:text-sm text-gray-500 mt-1 truncate">
                {box?.name || "الخزنة"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 w-full xl:w-auto">
            <button
              onClick={handleExportPDF}
              disabled={exporting || loading}
              className="mobile-action-btn inline-flex items-center gap-2 px-4 sm:px-5 py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold shadow-sm transition"
              aria-label="طباعة كشف الحساب أو حفظه PDF"
              title="طباعة كشف الحساب أو حفظه PDF"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="shrink-0"
              >
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" rx="1" />
                <path d="M18 12h.01" />
              </svg>
              <span>
                {exporting ? "جاري التجهيز..." : "طباعة / حفظ PDF"}
              </span>
            </button>

            {/* 🆕 زر التسوية */}
            <button
              onClick={openSettlementModal}
              disabled={loading || settlementLoading}
              className="mobile-action-btn inline-flex items-center gap-2 px-4 sm:px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold shadow-sm transition"
              title="تسوية الخزنة: مطابقة الرصيد الدفتري مع الفعلي"
            >
              <span className="text-lg">⚖️</span>
              <span>
                {settlementLoading ? "جاري التحضير..." : "تسوية الخزنة"}
              </span>
            </button>

            <button
              onClick={() => load()}
              disabled={loading}
              className="mobile-action-btn inline-flex items-center gap-2 px-4 sm:px-5 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold transition"
            >
              <span>🔄</span>
              تحديث
            </button>

            <Link
              to="/transfers/new"
              className="mobile-action-btn inline-flex items-center justify-center px-4 sm:px-5 py-3 rounded-xl border border-green-200 bg-green-50 hover:bg-green-100 text-green-800 font-bold transition"
            >
              ↔ تحويل
            </Link>

            <Link
              to="/donations/new"
              className="mobile-action-btn inline-flex items-center justify-center px-4 sm:px-5 py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-green-950 font-bold transition"
            >
              + تبرع جديد
            </Link>
          </div>
        </div>
      </div>

      {/* محتوى التقرير القابل للطباعة */}
      <div
        ref={printRef}
        className="statement-print-area bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-5 md:p-6 space-y-5 sm:space-y-6"
      >

        {/* ترويسة PDF */}
        <div className="print-header items-center justify-between border-b-2 border-green-800 pb-5">
          <div className="flex items-center gap-4">
            <img
              src={logo}
              alt="شعار المؤسسة"
              className="w-20 h-20 object-contain"
            />
            <div>
              <h2 className="text-2xl font-extrabold text-green-900">
                مؤسسة النور الخيرية
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                كشف حساب مالي للخزنة
              </p>
              <p className="text-sm font-bold text-green-800 mt-1">
                الخزنة: {box?.name}
              </p>
            </div>
          </div>

          <div className="text-left text-sm text-gray-600">
            <p>تاريخ التقرير</p>
            <p className="font-bold text-gray-900 mt-1">
              {new Date().toLocaleDateString("ar-EG")}
            </p>
            <p className="mt-2">عدد الحركات: {statement.length}</p>
            {settlementsCount > 0 && (
              <p className="mt-1">عدد التسويات: {settlementsCount}</p>
            )}
          </div>
        </div>

        {/* عنوان التقرير على الشاشة */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-800">
              الملخص المالي
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              نظرة عامة على الوضع المالي للخزنة
            </p>
          </div>

          <span className="bg-green-50 text-green-800 border border-green-100 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold">
            {statement.length} حركة مالية
          </span>
        </div>

        {/* الإحصائيات */}
        <div className="print-stats mobile-stats-grid grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">

          <Stat
            label="الرصيد الافتتاحي"
            value={money(openingBalance)}
            icon="💼"
            accent="green"
          />

          <Stat
            label="إجمالي المبالغ الداخلة"
            value={money(totalIn)}
            icon="📥"
            accent="yellow"
          />

          <Stat
            label="إجمالي المبالغ الخارجة"
            value={money(totalOut)}
            icon="📤"
            accent="red"
          />

          <Stat
            label="الرصيد الحالي"
            value={money(closingBalance)}
            icon="💰"
            accent="dark"
            highlight
          />
        </div>

        {/* 🆕 ملخص التسويات */}
        {settlementsCount > 0 && (
          <div className="print-break rounded-xl bg-amber-50 border border-amber-200 p-3 sm:p-4">
            <h3 className="font-extrabold text-amber-900 mb-2 text-sm sm:text-base flex items-center gap-2">
              ⚖️ ملخص التسويات
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div>
                <p className="text-[11px] sm:text-xs text-amber-800">عدد التسويات</p>
                <p className="text-lg sm:text-xl font-extrabold text-amber-900 mt-1">
                  {settlementsCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] sm:text-xs text-amber-800">صافي التسويات</p>
                <p
                  className={`text-lg sm:text-xl font-extrabold mt-1 ${
                    settlementsNet >= 0 ? "text-green-700" : "text-red-700"
                  }`}
                >
                  {settlementsNet >= 0 ? "+" : ""}
                  {money(settlementsNet)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* جدول الحركات - سطح المكتب */}
        <div className="rounded-2xl border border-gray-200 overflow-hidden">

          <div className="no-print px-4 sm:px-5 py-4 bg-green-50 border-b border-green-100 flex items-center justify-between">
            <div>
              <h2 className="font-extrabold text-green-950 text-base sm:text-lg">
                سجل الحركات المالية
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-500 mt-1">
                جميع عمليات الإيداع والصرف والتحويل والتسويات
              </p>
            </div>

            <span className="bg-white text-green-800 border border-green-200 rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold shrink-0">
              {statement.length} حركة
            </span>
          </div>

          {/* جدول سطح المكتب */}
          <table className="statement-table w-full text-sm">
            <thead className="bg-gray-100 text-gray-800">
              <tr>
                <th className="text-right font-extrabold px-4 py-4">
                  التاريخ
                </th>
                <th className="text-right font-extrabold px-4 py-4">
                  نوع الحركة
                </th>
                <th className="text-right font-extrabold px-4 py-4">
                  التفاصيل
                </th>
                <th className="text-right font-extrabold px-4 py-4">
                  وارد
                </th>
                <th className="text-right font-extrabold px-4 py-4">
                  صادر
                </th>
                <th className="text-right font-extrabold px-4 py-4">
                  الرصيد
                </th>
              </tr>
            </thead>

            <tbody>
              {statement.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-gray-500">
                    لا توجد حركات مالية في هذه الفترة
                  </td>
                </tr>
              ) : (
                statement.map((s, i) => {
                  const hasRecipients =
                    Array.isArray(s.recipients) &&
                    s.recipients.length > 0;

                  const isExpanded =
                    s.batchId && expandedBatches[s.batchId];

                  return (
                    <FragmentRow
                      key={s._id || s.batchId || s.settlementId || i}
                      s={s}
                      hasRecipients={hasRecipients}
                      isExpanded={isExpanded}
                      toggleBatch={toggleBatch}
                    />
                  );
                })
              )}
            </tbody>

            {statement.length > 0 && (
              <tfoot>
                <tr className="bg-green-50 font-extrabold border-t-2 border-green-200">
                  <td colSpan={3} className="px-4 py-4 text-green-950">
                    الإجمالي النهائي
                  </td>

                  <td className="px-4 py-4 text-green-800 whitespace-nowrap">
                    {money(totalIn)}
                  </td>

                  <td className="px-4 py-4 text-red-600 whitespace-nowrap">
                    {money(totalOut)}
                  </td>

                  <td className="px-4 py-4 text-green-950 whitespace-nowrap">
                    {money(closingBalance)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>

          {/* بطاقات الحركات - الموبايل */}
          <div className="statement-mobile-card p-3 sm:p-4 bg-gray-50">
            {statement.length === 0 ? (
              <div className="text-center py-12 text-gray-500 text-sm font-bold">
                لا توجد حركات مالية في هذه الفترة
              </div>
            ) : (
              <>
                {statement.map((s, i) => {
                  const hasRecipients =
                    Array.isArray(s.recipients) &&
                    s.recipients.length > 0;

                  const isExpanded =
                    s.batchId && expandedBatches[s.batchId];

                  return (
                    <MobileStatementCard
                      key={s._id || s.batchId || s.settlementId || i}
                      s={s}
                      hasRecipients={hasRecipients}
                      isExpanded={isExpanded}
                      toggleBatch={toggleBatch}
                    />
                  );
                })}

                <div className="mt-3 rounded-xl bg-green-50 border-2 border-green-200 p-4">
                  <p className="text-sm font-extrabold text-green-950 mb-3">
                    الإجمالي النهائي
                  </p>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-600">
                        إجمالي الوارد
                      </span>
                      <span className="text-sm font-extrabold text-green-800">
                        {money(totalIn)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-600">
                        إجمالي الصادر
                      </span>
                      <span className="text-sm font-extrabold text-red-600">
                        {money(totalOut)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-green-200">
                      <span className="text-xs font-bold text-gray-600">
                        الرصيد الحالي
                      </span>
                      <span className="text-base font-extrabold text-green-950">
                        {money(closingBalance)}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* إحصائيات المستفيدين */}
        {batchStats.batchesWithRecipients > 0 && (
          <div className="print-break rounded-xl bg-blue-50 border border-blue-100 p-3 sm:p-4">
            <h3 className="font-extrabold text-blue-900 mb-3 text-sm sm:text-base">
              إحصائيات أذون الصرف الجماعي
            </h3>

            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div>
                <p className="text-[11px] sm:text-xs text-gray-500">
                  عدد أذون الصرف
                </p>
                <p className="text-lg sm:text-xl font-extrabold text-blue-900 mt-1">
                  {batchStats.batchesWithRecipients}
                </p>
              </div>

              <div>
                <p className="text-[11px] sm:text-xs text-gray-500">
                  إجمالي المستفيدين
                </p>
                <p className="text-lg sm:text-xl font-extrabold text-blue-900 mt-1">
                  {batchStats.totalRecipients}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* التذييل */}
        <div className="print-header border-t border-gray-300 pt-4 justify-between text-xs text-gray-500">
          <span>مؤسسة النور الخيرية - كشف حساب مالي</span>
          <span>تم إنشاء التقرير إلكترونياً</span>
        </div>
      </div>

      {/* الفلاتر */}
      <div className="no-print bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 md:p-6">

        <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">
              تصفية كشف الحساب
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              حدد المعايير المطلوبة لعرض الحركات
            </p>
          </div>

          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-green-50 flex items-center justify-center text-lg sm:text-xl shrink-0">
            🔎
          </div>
        </div>

        <div className="mobile-filter-grid grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 mb-3 sm:mb-4">

          <Field label="من تاريخ">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="filter-input"
            />
          </Field>

          <Field label="إلى تاريخ">
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="filter-input"
            />
          </Field>
        </div>

        <div className="mobile-filter-grid grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 mb-3 sm:mb-4">

          <Field label="درجة الاحتياج">
            <select
              value={needLevel}
              onChange={(e) => setNeedLevel(e.target.value)}
              className="filter-input"
            >
              {NEED_LEVELS.map((n) => (
                <option key={n.value} value={n.value}>
                  {n.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="المنطقة">
            <select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="filter-input"
            >
              <option value="">كل المناطق</option>

              {areas.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="القرية">
            <select
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              className="filter-input"
            >
              <option value="">كل القرى</option>
              <option value="جصفا">جصفا</option>
              <option value="ميت أبو خالد">ميت أبو خالد</option>
            </select>
          </Field>
        </div>

        <Field label="بحث بالاسم أو رقم الهاتف أو الرقم القومي">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="اكتب اسم المستفيد أو رقم الهاتف أو البطاقة..."
            className="filter-input"
          />
        </Field>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:gap-3 mt-4 sm:mt-5">

          <button
            onClick={() => load()}
            disabled={loading}
            className="w-full sm:w-auto px-6 sm:px-8 py-3 rounded-xl bg-green-700 hover:bg-green-800 text-white font-bold shadow-sm transition disabled:opacity-50"
          >
            {loading ? "جاري البحث..." : "✓ تطبيق الفلاتر"}
          </button>

          {hasAnyFilter && (
            <button
              onClick={clearFilters}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold transition"
            >
              ↺ مسح الفلاتر
            </button>
          )}
        </div>

        {hasAnyFilter && (
          <div className="mt-4 sm:mt-5 bg-green-50 border border-green-100 rounded-xl p-3 sm:p-4">
            <p className="font-extrabold text-green-900 text-xs sm:text-sm mb-2">
              الفلاتر الحالية
            </p>

            <div className="flex flex-wrap gap-2 text-xs">
              {from && <FilterTag>من: {from}</FilterTag>}
              {to && <FilterTag>إلى: {to}</FilterTag>}
              {needLevel && (
                <FilterTag>
                  درجة الاحتياج: {NEED_LABELS[needLevel]}
                </FilterTag>
              )}
              {selectedArea && (
                <FilterTag>المنطقة: {selectedArea.name}</FilterTag>
              )}
              {village && <FilterTag>القرية: {village}</FilterTag>}
              {q && <FilterTag>بحث: {q}</FilterTag>}
            </div>

            <p className="text-[11px] sm:text-xs text-green-800 mt-3 leading-relaxed">
              عدد الحركات المعروضة: {statement.length}
              {" — "}
              عدد أذون الصرف: {batchStats.batchesWithRecipients}
              {" — "}
              إجمالي المستفيدين: {batchStats.totalRecipients}
            </p>
          </div>
        )}
      </div>

      {/* ============================================
          🆕 مودال التسوية
          ============================================ */}
      {showSettlementModal && (
        <div
          className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSettlementModal();
          }}
        >
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">

            {/* رأس المودال */}
            <div className="bg-amber-500 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-2xl">⚖️</span>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg">
                    تسوية الخزنة
                  </h3>
                  <p className="text-xs text-amber-50">
                    مطابقة الرصيد الدفتري مع الفعلي
                  </p>
                </div>
              </div>
              <button
                onClick={closeSettlementModal}
                disabled={settlementSubmitting}
                className="text-white/90 hover:text-white text-2xl leading-none disabled:opacity-50"
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            <div className="p-5 space-y-4">

              {/* الرصيد الدفتري */}
              <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 flex items-center justify-between">
                <span className="text-xs font-bold text-gray-600">
                  الرصيد الدفتري الحالي
                </span>
                <span className="text-lg font-extrabold text-gray-900">
                  {money(settlementSystemBalance)}
                </span>
              </div>

              {/* الرصيد الفعلي */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-gray-800 mb-2">
                  الرصيد الفعلي المعدود <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={settlementActual}
                  onChange={(e) => setSettlementActual(e.target.value)}
                  placeholder="0"
                  autoFocus
                  className="filter-input text-lg font-extrabold"
                />
                <p className="mt-1 text-[11px] text-gray-500">
                  اعدّ النقود الفعلية الموجودة في الخزنة دلوقتي واكتب الإجمالي
                </p>
              </div>

              {/* الفرق */}
              {settlementActual !== "" && (
                <div
                  className={`rounded-xl p-3 border flex items-center justify-between ${
                    computedDiff === 0
                      ? "bg-green-50 border-green-200"
                      : computedDiff > 0
                      ? "bg-blue-50 border-blue-200"
                      : "bg-red-50 border-red-200"
                  }`}
                >
                  <span className="text-xs font-bold text-gray-700">
                    الفرق
                  </span>
                  <span
                    className={`text-lg font-extrabold ${
                      computedDiff === 0
                        ? "text-green-700"
                        : computedDiff > 0
                        ? "text-blue-700"
                        : "text-red-700"
                    }`}
                  >
                    {computedDiff === 0
                      ? "مطابق ✓"
                      : `${computedDiff > 0 ? "+" : ""}${money(
                          computedDiff
                        )}`}
                  </span>
                </div>
              )}

              {/* سبب التسوية */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-gray-800 mb-2">
                  سبب التسوية (اختياري)
                </label>
                <input
                  type="text"
                  value={settlementReason}
                  onChange={(e) => setSettlementReason(e.target.value)}
                  placeholder="مثال: عجز بسبب خطأ في عدّ سابق"
                  className="filter-input"
                />
              </div>

              {/* ملاحظات */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-gray-800 mb-2">
                  ملاحظات إضافية (اختياري)
                </label>
                <textarea
                  value={settlementNote}
                  onChange={(e) => setSettlementNote(e.target.value)}
                  rows={2}
                  placeholder="أي تفاصيل تحب تضيفها..."
                  className="filter-input resize-none"
                />
              </div>

              {/* رسالة خطأ */}
              {settlementError && (
                <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2">
                  {settlementError}
                </div>
              )}

              {/* أزرار */}
              <div className="flex gap-2 pt-2">
                <button
                  onClick={submitSettlement}
                  disabled={settlementSubmitting}
                  className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-extrabold transition"
                >
                  {settlementSubmitting ? "جاري الحفظ..." : "✓ حفظ التسوية"}
                </button>
                <button
                  onClick={closeSettlementModal}
                  disabled={settlementSubmitting}
                  className="px-5 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 font-bold transition"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================
   صف الحركة المالية
================================ */

function FragmentRow({
  s,
  hasRecipients,
  isExpanded,
  toggleBatch,
}) {
  const isSettlement = s.type === "تسوية خزنة";

  return (
    <>
      <tr className="border-b border-gray-100 hover:bg-gray-50 print-break">

        <td className="px-4 py-3 whitespace-nowrap text-gray-700">
          {dateFormat(s.date)}
        </td>

        <td className="px-4 py-3">
          <TypeBadge type={s.type} />
        </td>

        <td className="px-4 py-3 text-gray-700">
          {s.type === "تبرع" ? (
            s.donor || "-"
          ) : isSettlement ? (
            /* 🆕 عرض تفاصيل التسوية */
            <div>
              <p className="font-bold text-amber-900">
                {s.settlementReason || s.note || "تسوية خزنة"}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                الدفتري:{" "}
                <span className="font-bold">{money(s.systemBalance)}</span>
                {" ← "}
                الفعلي:{" "}
                <span className="font-bold">{money(s.actualBalance)}</span>
              </p>
              {s.settlementNote && (
                <p className="text-xs text-gray-400 mt-1">
                  {s.settlementNote}
                </p>
              )}
            </div>
          ) : s.relatedBox ? (
            <div>
              <span className="text-xs text-gray-400">
                {s.type === "تحويل وارد" ? "من:" : "إلى:"}
              </span>
              <span className="font-bold text-green-900 mr-1">
                {s.relatedBox}
              </span>
            </div>
          ) : (
            <div>
              <p>{s.note || "-"}</p>

              {hasRecipients && (
                <button
                  onClick={() => toggleBatch(s.batchId)}
                  className="text-xs font-bold text-green-700 hover:underline mt-2 no-print"
                >
                  {isExpanded
                    ? "▲ إخفاء المستفيدين"
                    : `▼ عرض المستفيدين (${s.recipients.length})`}
                </button>
              )}
            </div>
          )}
        </td>

        <td className="px-4 py-3 font-bold text-green-700 whitespace-nowrap">
          {s.in ? money(s.in) : "—"}
        </td>

        <td className="px-4 py-3 font-bold text-red-600 whitespace-nowrap">
          {s.out ? money(s.out) : "—"}
        </td>

        <td className="px-4 py-3 font-extrabold text-green-900 whitespace-nowrap">
          {money(s.balance)}
        </td>
      </tr>

      {hasRecipients && isExpanded && (
        <tr className="recipient-print-details">
          <td colSpan={6} className="bg-green-50/50 px-4 py-3">

            <div className="rounded-lg border border-green-200 overflow-hidden">

              <div className="px-3 py-2 bg-green-100 flex items-center justify-between">
                <span className="text-xs font-bold text-green-900">
                  تفاصيل المستفيدين ({s.recipients.length})
                </span>

                <span className="text-xs text-gray-600">
                  {s.paymentType === "cash" ? "صرف نقدي" : "صرف عيني"}
                  {s.category === "meals" ? " — وجبات" : " — عام"}
                </span>
              </div>

              <div className="divide-y bg-white">
                {s.recipients.map((r, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-2 text-xs flex flex-wrap items-center gap-3"
                  >
                    <span className="font-extrabold text-green-900">
                      {r.name}
                    </span>

                    {r.nationalId && (
                      <span className="font-mono text-gray-500">
                        البطاقة: {r.nationalId}
                      </span>
                    )}

                    {r.village && (
                      <span className="text-gray-500">
                        القرية: {r.village}
                      </span>
                    )}

                    {r.area && (
                      <span className="text-gray-500">
                        المنطقة: {r.area}
                      </span>
                    )}

                    {r.maritalStatus && (
                      <span className="text-gray-500">
                        {MARITAL_LABELS[r.maritalStatus] || ""}
                      </span>
                    )}

                    {r.maritalStatus !== "single" && (
                      <span className="text-gray-500">
                        الأبناء: {r.childrenCount || 0}
                      </span>
                    )}

                    {r.needLevel && (
                      <span className="font-bold text-orange-700">
                        الاحتياج: {NEED_LABELS[r.needLevel] || ""}
                      </span>
                    )}

                    <span className="font-bold text-green-700">
                      {r.unitsCount || 0} وحدة
                    </span>

                    {s.paymentType === "cash" ? (
                      <span className="font-bold text-green-700">
                        {money(r.shareAmount)}
                      </span>
                    ) : (
                      <span className="font-bold text-green-700">
                        {Number(r.productQty || 0).toLocaleString("ar-EG")}
                        {" "}
                        {r.productUnit || ""}
                      </span>
                    )}

                    {r.received && (
                      <span className="text-green-700 font-bold">
                        ✓ تم الاستلام
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ================================
   بطاقة الحركة المالية للموبايل
================================ */

function MobileStatementCard({
  s,
  hasRecipients,
  isExpanded,
  toggleBatch,
}) {
  const isSettlement = s.type === "تسوية خزنة";

  return (
    <div className="mobile-card">
      <div className="flex items-center justify-between gap-2 mb-2">
        <TypeBadge type={s.type} />
        <span className="text-[11px] font-bold text-gray-500">
          {dateFormat(s.date)}
        </span>
      </div>

      <div className="mobile-card-row">
        <span className="mobile-card-label">التفاصيل</span>
        <span className="mobile-card-value text-left">
          {s.type === "تبرع" ? (
            s.donor || "-"
          ) : isSettlement ? (
            <span className="text-amber-900">
              {s.settlementReason || "تسوية خزنة"}
            </span>
          ) : s.relatedBox ? (
            <>
              {s.type === "تحويل وارد" ? "من: " : "إلى: "}
              <span className="text-green-900">{s.relatedBox}</span>
            </>
          ) : (
            s.note || "-"
          )}
        </span>
      </div>

      {isSettlement && (
        <>
          <div className="mobile-card-row">
            <span className="mobile-card-label">الرصيد الدفتري</span>
            <span className="mobile-card-value">
              {money(s.systemBalance)}
            </span>
          </div>
          <div className="mobile-card-row">
            <span className="mobile-card-label">الرصيد الفعلي</span>
            <span className="mobile-card-value">
              {money(s.actualBalance)}
            </span>
          </div>
        </>
      )}

      <div className="mobile-card-row">
        <span className="mobile-card-label">وارد</span>
        <span className="mobile-card-value text-green-700">
          {s.in ? money(s.in) : "—"}
        </span>
      </div>

      <div className="mobile-card-row">
        <span className="mobile-card-label">صادر</span>
        <span className="mobile-card-value text-red-600">
          {s.out ? money(s.out) : "—"}
        </span>
      </div>

      <div className="mobile-balance-box">
        <span className="text-xs font-bold text-gray-600">الرصيد</span>
        <span className="text-sm font-extrabold text-green-900">
          {money(s.balance)}
        </span>
      </div>

      {hasRecipients && (
        <button
          onClick={() => toggleBatch(s.batchId)}
          className="w-full mt-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-800 text-xs font-extrabold"
        >
          {isExpanded
            ? "▲ إخفاء المستفيدين"
            : `▼ عرض المستفيدين (${s.recipients.length})`}
        </button>
      )}

      {hasRecipients && isExpanded && (
        <div className="mt-3">
          <div className="rounded-lg border border-green-200 overflow-hidden">
            <div className="px-3 py-2 bg-green-100 flex items-center justify-between">
              <span className="text-[11px] font-bold text-green-900">
                المستفيدون ({s.recipients.length})
              </span>
              <span className="text-[11px] text-gray-600">
                {s.paymentType === "cash" ? "نقدي" : "عيني"}
                {s.category === "meals" ? " — وجبات" : ""}
              </span>
            </div>

            <div className="bg-gray-50 p-2">
              {s.recipients.map((r, idx) => (
                <div key={idx} className="recipient-mobile-item">
                  <p className="font-extrabold text-green-900 text-sm mb-1">
                    {r.name}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {r.nationalId && (
                      <span className="recipient-chip">
                        بطاقة: {r.nationalId}
                      </span>
                    )}

                    {r.village && (
                      <span className="recipient-chip">
                        {r.village}
                      </span>
                    )}

                    {r.area && (
                      <span className="recipient-chip">
                        {r.area}
                      </span>
                    )}

                    {r.maritalStatus && (
                      <span className="recipient-chip">
                        {MARITAL_LABELS[r.maritalStatus] || ""}
                      </span>
                    )}

                    {r.maritalStatus !== "single" && (
                      <span className="recipient-chip">
                        أبناء: {r.childrenCount || 0}
                      </span>
                    )}

                    {r.needLevel && (
                      <span className="recipient-chip text-orange-700">
                        احتياج: {NEED_LABELS[r.needLevel] || ""}
                      </span>
                    )}

                    <span className="recipient-chip text-green-700">
                      {r.unitsCount || 0} وحدة
                    </span>

                    {s.paymentType === "cash" ? (
                      <span className="recipient-chip text-green-700">
                        {money(r.shareAmount)}
                      </span>
                    ) : (
                      <span className="recipient-chip text-green-700">
                        {Number(r.productQty || 0).toLocaleString("ar-EG")}{" "}
                        {r.productUnit || ""}
                      </span>
                    )}

                    {r.received && (
                      <span className="recipient-chip text-green-700">
                        ✓ استلام
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================
   شارة نوع الحركة
================================ */

function TypeBadge({ type }) {
  const styles = {
    "تحويل صادر": "bg-red-50 text-red-700 border-red-100",
    "تحويل وارد": "bg-yellow-50 text-yellow-800 border-yellow-100",
    "إذن صرف جماعي": "bg-blue-50 text-blue-700 border-blue-100",
    "صرف داخلي": "bg-purple-50 text-purple-700 border-purple-100",
    "مصروف": "bg-orange-50 text-orange-700 border-orange-100",
    "تبرع": "bg-green-50 text-green-700 border-green-100",
    "تسوية خزنة": "bg-amber-50 text-amber-800 border-amber-200",
  };

  const icons = {
    "تحويل صادر": "↗",
    "تحويل وارد": "↙",
    "إذن صرف جماعي": "📦",
    "صرف داخلي": "🏢",
    "مصروف": "💸",
    "تبرع": "❤️",
    "تسوية خزنة": "⚖️",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-extrabold whitespace-nowrap ${
        styles[type] || "bg-gray-50 text-gray-700 border-gray-100"
      }`}
    >
      <span>{icons[type] || "•"}</span>
      {type}
    </span>
  );
}

/* ================================
   كارت الإحصائيات
================================ */

function Stat({
  label,
  value,
  icon,
  accent = "green",
}) {
  const styles = {
    green: "bg-green-50 border-green-100 text-green-900",
    yellow: "bg-yellow-50 border-yellow-100 text-yellow-900 yellow",
    red: "bg-red-50 border-red-100 text-red-900",
    dark: "bg-green-800 border-green-900 text-white",
  };

  return (
    <div
      className={`print-stat-card rounded-2xl border p-4 sm:p-5 shadow-sm transition hover:shadow-md ${styles[accent]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs sm:text-sm font-bold opacity-80 leading-tight">
          {label}
        </p>

        <span className="text-xl sm:text-2xl shrink-0">
          {icon}
        </span>
      </div>

      <p className="mt-3 sm:mt-4 text-base sm:text-2xl font-extrabold whitespace-nowrap">
        {value}
      </p>
    </div>
  );
}

/* ================================
   عناصر مساعدة
================================ */

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-xs sm:text-sm font-bold text-gray-800 mb-2">
        {label}
      </label>
      {children}
    </div>
  );
}

function FilterTag({ children }) {
  return (
    <span className="bg-white border border-green-200 text-green-800 rounded-lg px-3 py-1.5 font-bold text-[11px] sm:text-xs">
      {children}
    </span>
  );
}