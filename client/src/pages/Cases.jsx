import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import { fileUrl } from "../helpers/fileUrl";
import logo from "../../logo.png";

const MARITAL_LABELS = {
  single: "أعزب/عزباء",
  married: "متزوج/متزوجة",
  divorced: "مطلق/مطلقة",
  widowed: "أرمل/أرملة",
};

const NEED_LEVELS = {
  high: { label: "شديد", icon: "🔴", classes: "bg-red-50 text-red-700 border border-red-200" },
  medium: { label: "متوسط", icon: "🟠", classes: "bg-amber-50 text-amber-700 border border-amber-200" },
  low: { label: "ضعيف", icon: "🟢", classes: "bg-green-50 text-green-700 border border-green-200" },
};

const NEED_LABELS_TEXT = {
  high: "شديد",
  medium: "متوسط",
  low: "ضعيف",
};

const PAGE_SIZE = 12;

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

function calcAge(birthDateStr) {
  if (!birthDateStr) return null;
  const b = new Date(birthDateStr);
  if (isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  if (age < 0) return null;
  return age;
}

function formatAge(birthDateStr) {
  const age = calcAge(birthDateStr);
  if (age === null) return "";
  if (age === 0) {
    const b = new Date(birthDateStr);
    const now = new Date();
    const months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
    return `${months} شهر`;
  }
  return `${age} سنة`;
}

export default function Cases() {
  const navigate = useNavigate();

  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [areas, setAreas] = useState([]);

  const [q, setQ] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [villageFilter, setVillageFilter] = useState("");
  const [needLevelFilter, setNeedLevelFilter] = useState("");
  const [maritalFilter, setMaritalFilter] = useState("");
  const [childrenFilter, setChildrenFilter] = useState([]);

  const [page, setPage] = useState(1);

  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingA4, setExportingA4] = useState(false);

  const printRef = useRef(null);

  useEffect(() => {
    api.get("/areas").then((r) => setAreas(r.data || [])).catch(() => {});
  }, []);

  const loadCases = useCallback(
    async (resetPage = true) => {
      setLoading(true);
      const p = new URLSearchParams();
      if (q.trim()) p.append("q", q.trim());
      if (areaFilter) p.append("area", areaFilter);
      if (villageFilter) p.append("village", villageFilter);
      if (needLevelFilter) p.append("needLevel", needLevelFilter);
      if (maritalFilter) p.append("maritalStatus", maritalFilter);
      if (childrenFilter.length > 0) p.append("childrenCount", childrenFilter.join(","));

      try {
        const { data } = await api.get(`/cases?${p.toString()}`);
        setCases(Array.isArray(data) ? data : []);
        setTotalCount(Array.isArray(data) ? data.length : 0);
        if (resetPage) setPage(1);
        setHasLoaded(true);
      } catch {
        setCases([]);
        setTotalCount(0);
      } finally {
        setLoading(false);
      }
    },
    [q, areaFilter, villageFilter, needLevelFilter, maritalFilter, childrenFilter]
  );

  /* تحميل كل الحالات تلقائيًا عند فتح الصفحة */
  useEffect(() => {
    loadCases(true);
    // eslint-disable-next-line
  }, []);

  /* تحديث البحث عند تغيير أي فلتر */
  useEffect(() => {
    const timer = setTimeout(() => {
      loadCases(true);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, areaFilter, villageFilter, needLevelFilter, maritalFilter, childrenFilter, loadCases]);

  const visibleCases = cases.slice(0, page * PAGE_SIZE);
  const hasMore = visibleCases.length < cases.length;
  const loadMore = () => setPage((p) => p + 1);

  const clearFilters = () => {
    setQ(""); setAreaFilter(""); setVillageFilter(""); setNeedLevelFilter("");
    setMaritalFilter(""); setChildrenFilter([]); setPage(1);
    loadCases(true);
  };

  const hasAnyFilter = q.trim() || areaFilter || villageFilter || needLevelFilter || maritalFilter || childrenFilter.length > 0;

  const toggleChildren = (val) => {
    setChildrenFilter((prev) => prev.includes(val) ? prev.filter((v) => v !== val) : [...prev, val]);
  };
  const selectAllChildren = () => setChildrenFilter(CHILDREN_OPTIONS.map((o) => o.value));
  const clearAllChildren = () => setChildrenFilter([]);

  const groupedByArea = useMemo(() => {
    const groups = {};
    cases.forEach((c) => {
      const areaName = c.area?.name || c.village || "بدون منطقة";
      if (!groups[areaName]) groups[areaName] = [];
      groups[areaName].push(c);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b, "ar")).map(([areaName, items]) => ({ areaName, items }));
  }, [cases]);

  /* ============ فتح صفحة الحالة ============ */
  const goToCase = (id) => {
    if (!id) {
      alert("لا يمكن فتح هذه الحالة (معرّف غير موجود)");
      return;
    }
    navigate(`/cases/${id}`);
  };

  /* ============ انتظار الصور ============ */
  const waitForImages = async (root) => {
    if (!root) return;
    const images = root.querySelectorAll("img");
    await Promise.all(Array.from(images).map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; });
    }));
  };

  /* ============ تحميل html2pdf من CDN ============ */
  const loadHtml2Pdf = () => new Promise((resolve, reject) => {
    if (window.html2pdf) return resolve(window.html2pdf);
    const existing = document.querySelector('script[data-html2pdf="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.html2pdf));
      existing.addEventListener("error", reject);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
    script.async = true; script.dataset.html2pdf = "true";
    script.onload = () => resolve(window.html2pdf);
    script.onerror = () => reject(new Error("فشل تحميل html2pdf"));
    document.body.appendChild(script);
  });

  /* ============ طباعة مباشرة ============ */
  const handleDirectPrint = async () => {
    if (!printRef.current || cases.length === 0) return alert("لا توجد حالات للطباعة");
    try {
      setPrinting(true);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await waitForImages(printRef.current);
      window.print();
    } catch (err) {
      console.error(err); alert("تعذر فتح نافذة الطباعة");
    } finally { setPrinting(false); }
  };

  /* ============ تصدير PDF ============ */
  const handleExportPDF = async () => {
    if (!printRef.current || cases.length === 0) return alert("لا توجد حالات للتصدير");
    try {
      setExporting(true);
      let html2pdf = null;
      try { html2pdf = await loadHtml2Pdf(); } catch { html2pdf = null; }

      if (html2pdf) {
        const element = printRef.current;
        element.classList.add("pdf-export");
        await waitForImages(element);
        const opt = {
          margin: [8, 8, 8, 8],
          filename: `الحالات-${new Date().toLocaleDateString("en-CA")}.pdf`,
          image: { type: "jpeg", quality: 0.95 },
          html2canvas: { scale: 2, useCORS: true, letterRendering: true, backgroundColor: "#ffffff" },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
          pagebreak: { mode: ["css", "legacy"] },
        };
        try { await html2pdf().set(opt).from(element).save(); } finally { element.classList.remove("pdf-export"); }
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
      await waitForImages(printRef.current);
      window.print();
    } catch (err) {
      console.error(err); alert("تعذر تصدير PDF. جاري فتح نافذة الطباعة.");
      try { window.print(); } catch (e) { console.error(e); }
    } finally { setExporting(false); }
  };

  /* ============ تصدير Excel (كامل) ============ */
  const handleExportExcel = async () => {
    if (cases.length === 0) return alert("لا توجد حالات للتصدير");
    try {
      setExportingExcel(true);
      const loadXLSX = () => new Promise((resolve, reject) => {
        if (window.XLSX) return resolve(window.XLSX);
        const existing = document.querySelector('script[data-xlsx="true"]');
        if (existing) {
          existing.addEventListener("load", () => resolve(window.XLSX));
          existing.addEventListener("error", reject); return;
        }
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
        script.async = true; script.dataset.xlsx = "true";
        script.onload = () => resolve(window.XLSX);
        script.onerror = () => reject(new Error("فشل تحميل مكتبة Excel"));
        document.body.appendChild(script);
      });

      const XLSX = await loadXLSX();
      if (!XLSX) return alert("تعذر تحميل مكتبة Excel.");

      const rows = [];
      cases.forEach((c) => {
        const base = {
          "الاسم": c.name || "",
          "اسم الزوج/الزوجة": c.spouseName || "-",
          "الرقم القومي للزوج/الزوجة": c.spouseNationalId || "-",
          "رقم الهاتف": c.phone || "",
          "الرقم القومي": c.nationalId || "",
          "المنطقة": c.area?.name || "-",
          "القرية": c.village || "-",
          "الحالة الاجتماعية": MARITAL_LABELS[c.maritalStatus] || "-",
          "عدد الأبناء": c.childrenCount || 0,
          "درجة الاحتياج": NEED_LABELS_TEXT[c.needLevel] || "-",
          "عدد الملفات الإضافية": c.otherFiles?.length || 0,
        };

        if (Array.isArray(c.children) && c.children.length > 0) {
          c.children.forEach((child, idx) => {
            rows.push({
              ...base,
              "اسم الابن/الابنة": child.name || "",
              "الرقم القومي للابن": child.nationalId || "",
              "تاريخ ميلاد الابن": child.birthDate ? new Date(child.birthDate).toLocaleDateString("en-CA") : "",
              "سن الابن": formatAge(child.birthDate) || "",
              "ترتيب الابن": idx + 1,
            });
          });
        } else {
          rows.push({
            ...base,
            "اسم الابن/الابنة": "-", "الرقم القومي للابن": "-",
            "تاريخ ميلاد الابن": "-", "سن الابن": "-", "ترتيب الابن": "-",
          });
        }
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      worksheet["!cols"] = [{ wch: 25 }, { wch: 25 }, { wch: 20 }, { wch: 15 }, { wch: 20 }, { wch: 18 }, { wch: 15 }, { wch: 15 }, { wch: 10 }, { wch: 12 }, { wch: 15 }, { wch: 25 }, { wch: 20 }, { wch: 15 }, { wch: 12 }, { wch: 10 }];
      if (!worksheet["!views"]) worksheet["!views"] = [];
      worksheet["!views"].push({ RTL: true });
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "الحالات");
      XLSX.writeFile(workbook, `الحالات-كامل-${new Date().toLocaleDateString("en-CA")}.xlsx`);
    } catch (err) {
      console.error(err); alert("تعذر تصدير Excel.");
    } finally { setExportingExcel(false); }
  };

  /* ============ تصدير Excel (نسخة A4) ============ */
  const handleExportA4Excel = async () => {
    if (cases.length === 0) return alert("لا توجد حالات للتصدير");
    try {
      setExportingA4(true);
      const loadXLSX = () => new Promise((resolve, reject) => {
        if (window.XLSX) return resolve(window.XLSX);
        const existing = document.querySelector('script[data-xlsx="true"]');
        if (existing) {
          existing.addEventListener("load", () => resolve(window.XLSX));
          existing.addEventListener("error", reject); return;
        }
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
        script.async = true; script.dataset.xlsx = "true";
        script.onload = () => resolve(window.XLSX);
        script.onerror = () => reject(new Error("فشل تحميل مكتبة Excel"));
        document.body.appendChild(script);
      });

      const XLSX = await loadXLSX();
      if (!XLSX) return alert("تعذر تحميل مكتبة Excel.");

      const rows = cases.map((c) => ({
        "اسم الحالة": c.name || "",
        "اسم الزوج/الزوجة": c.maritalStatus === "married" ? (c.spouseName || "-") : "-",
        "الرقم القومي للحالة": c.nationalId || "",
        "عدد الأبناء": c.childrenCount || 0,
        "درجة الاحتياج": NEED_LABELS_TEXT[c.needLevel] || "-",
      }));

      const worksheet = XLSX.utils.json_to_sheet(rows);

      worksheet["!cols"] = [
        { wch: 30 }, { wch: 30 }, { wch: 20 }, { wch: 15 }, { wch: 20 },
      ];

      if (!worksheet["!views"]) worksheet["!views"] = [];
      worksheet["!views"].push({ RTL: true });

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "كشف A4");
      XLSX.writeFile(workbook, `كشف-A4-${new Date().toLocaleDateString("en-CA")}.xlsx`);
    } catch (err) {
      console.error(err); alert("تعذر تصدير Excel A4.");
    } finally { setExportingA4(false); }
  };

  return (
    <div className="cases-page space-y-6" dir="rtl">
      <style>{`
        @page { size: A4 portrait; margin: 10mm; }
        @media print {
          html, body { background: #fff !important; width: 100% !important; margin: 0 !important; padding: 0 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body * { visibility: hidden !important; }
          .cases-print-area, .cases-print-area * { visibility: visible !important; }
          .cases-print-area { position: absolute !important; top: 0 !important; right: 0 !important; width: 100% !important; padding: 0 !important; margin: 0 !important; background: #fff !important; }
          .no-print { display: none !important; }
          .print-area-group + .print-area-group { page-break-before: always !important; break-before: page !important; }
          .print-area-group { page-break-inside: auto; break-inside: auto; }
          .print-area-group-header { page-break-after: avoid; break-after: avoid; }
          .print-header { display: flex !important; }
          .print-table { width: 100% !important; border-collapse: collapse !important; font-size: 9px !important; }
          .print-table th, .print-table td { border: 1px solid #d1d5db !important; padding: 5px 6px !important; text-align: right !important; vertical-align: middle !important; }
          .print-table thead { display: table-header-group; background: #f3f4f6 !important; }
          .print-table tr { page-break-inside: avoid !important; break-inside: avoid !important; }
        }
        .cases-print-area.pdf-export .print-header { display: flex !important; }
        .cases-print-area.pdf-export .no-print { display: none !important; }
        .cases-print-area.pdf-export .print-area-group + .print-area-group { page-break-before: always !important; break-before: page !important; }
        .print-header { display: none; }
        @media screen { .print-header { display: none; } }
        .case-card { transition: box-shadow 0.2s, transform 0.2s; cursor: pointer; }
        .case-card:hover { box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1); transform: translateY(-2px); }
        .case-card:focus { outline: none; box-shadow: 0 0 0 3px rgba(21,128,61,0.25); }
        .print-area-group-header { background: linear-gradient(135deg, #14532d 0%, #166534 100%); color: #fff; padding: 10px 16px; border-radius: 10px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; font-size: 14px; font-weight: 800; }
        .print-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 10px; }
        .print-table th { background: #f0fdf4; color: #14532d; font-weight: 800; padding: 6px; text-align: right; border: 1px solid #d1d5db; font-size: 9px; }
        .print-table td { padding: 5px 6px; border: 1px solid #e5e7eb; text-align: right; color: #374151; }
        .print-table tbody tr:nth-child(even) { background: #f9fafb; }
        .spouse-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; padding: 2px 8px; border-radius: 6px; background: #fdf2f8; color: #9d174d; border: 1px solid #fbcfe8; font-weight: 700; }
        .child-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; padding: 2px 8px; border-radius: 6px; background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; font-weight: 700; max-width: 100%; }
        .child-badge .child-age { font-size: 10px; color: #6b7280; font-weight: 400; }
        .children-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 8px; border: 1px solid #e5e7eb; background: #f9fafb; cursor: pointer; user-select: none; font-size: 13px; font-weight: 700; color: #374151; transition: all 0.15s; }
        .children-chip:hover { background: #f3f4f6; }
        .children-chip.active { background: #ecfdf5; border-color: #16a34a; color: #14532d; }
        .children-chip input { accent-color: #15803d; cursor: pointer; }
        @media screen { .print-header, .print-area-group-header, .print-table { display: none; } }
      `}</style>

      {/* ============ الهيدر ============ */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div>
          <Link to="/" className="text-sm text-brand-green-700 hover:underline">← رجوع للداش بورد</Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">الحالات المسجلة</h1>
          {totalCount > 0 && (
            <p className="text-sm text-gray-500 mt-1">{totalCount} حالة مطابقة — موزعة على {groupedByArea.length} منطقة</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={handleDirectPrint} disabled={printing || exporting || exportingExcel || exportingA4 || cases.length === 0} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-white bg-green-700 hover:bg-green-800 disabled:opacity-50 transition shadow-sm">
            <span>🖨️</span> {printing ? "جاري الطباعة..." : "طباعة مباشرة"}
          </button>
          <button onClick={handleExportPDF} disabled={exporting || printing || exportingExcel || exportingA4 || cases.length === 0} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 transition shadow-sm">
            <span>📄</span> {exporting ? "جاري التجهيز..." : "تصدير PDF"}
          </button>
          <button onClick={handleExportExcel} disabled={exportingExcel || printing || exporting || exportingA4 || cases.length === 0} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition shadow-sm">
            <span>📊</span> {exportingExcel ? "جاري التصدير..." : "تصدير Excel (كامل)"}
          </button>
          <button onClick={handleExportA4Excel} disabled={exportingA4 || printing || exporting || exportingExcel || cases.length === 0} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition shadow-sm">
            <span>🖨️</span> {exportingA4 ? "جاري التجهيز..." : "تصدير Excel (A4)"}
          </button>
          <Link to="/cases/new" className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm">+ حالة جديدة</Link>
        </div>
      </div>

      {/* ============ الفلاتر ============ */}
      <div className="no-print bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <div className="relative">
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 ابحث بالاسم / اسم الزوج أو الزوجة / اسم الابن / التليفون / رقم البطاقة..." className="w-full px-4 py-3 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:bg-white focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100 transition" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
            <option value="">كل المناطق</option>
            {areas.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
          </select>
          <select value={villageFilter} onChange={(e) => setVillageFilter(e.target.value)} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
            <option value="">كل القرى</option>
            <option value="جصفا">جصفا</option>
            <option value="ميت أبو خالد">ميت أبو خالد</option>
          </select>
          <select value={needLevelFilter} onChange={(e) => setNeedLevelFilter(e.target.value)} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
            <option value="">كل درجات الاحتياج</option>
            <option value="high">🔴 شديد</option>
            <option value="medium">🟠 متوسط</option>
            <option value="low">🟢 ضعيف</option>
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={maritalFilter} onChange={(e) => setMaritalFilter(e.target.value)} className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50">
            <option value="">كل الحالات الاجتماعية</option>
            <option value="single">أعزب/عزباء</option>
            <option value="married">متزوج/متزوجة</option>
            <option value="divorced">مطلق/مطلقة</option>
            <option value="widowed">أرمل/أرملة</option>
          </select>
        </div>
        <div className="border-t border-gray-100 pt-3">
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-bold text-brand-green-900">عدد الأبناء {childrenFilter.length > 0 && <span className="text-xs font-normal text-gray-500 mr-2">(محدد: {childrenFilter.length})</span>}</label>
            <div className="flex gap-2">
              <button type="button" onClick={selectAllChildren} className="text-xs font-bold text-brand-green-700 hover:underline">تحديد الكل</button>
              <button type="button" onClick={clearAllChildren} className="text-xs font-bold text-red-600 hover:underline">مسح الكل</button>
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {CHILDREN_OPTIONS.map((opt) => {
              const checked = childrenFilter.includes(opt.value);
              return (
                <label key={opt.value} className={`children-chip ${checked ? "active" : ""}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggleChildren(opt.value)} />
                  {opt.label}
                </label>
              );
            })}
          </div>
        </div>
        {hasAnyFilter && (
          <div className="flex justify-between items-center pt-1">
            <p className="text-xs text-gray-500">{loading ? "⏳ جاري البحث..." : `تم العثور على ${totalCount} حالة`}</p>
            <button onClick={clearFilters} className="text-xs font-bold text-red-600 hover:underline">✕ مسح الفلاتر</button>
          </div>
        )}
      </div>

      {/* ============ المحتوى ============ */}
      {!hasLoaded && !hasAnyFilter ? (
        <div className="no-print bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center">
          <p className="text-5xl mb-4">🔍</p>
          <p className="text-lg font-bold text-brand-green-900 mb-2">ابحث عن حالة</p>
        </div>
      ) : loading && !hasLoaded ? (
        <div className="no-print text-center py-16 text-gray-400">جاري التحميل...</div>
      ) : cases.length === 0 ? (
        <div className="no-print bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center">
          <p className="text-gray-500 mb-4">لا توجد حالات مطابقة</p>
          {!hasAnyFilter && <Link to="/cases/new" className="inline-block px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400">أضف أول حالة</Link>}
        </div>
      ) : (
        <>
          <div className="no-print flex items-center justify-between text-sm">
            <p className="text-gray-600">عرض <b>{visibleCases.length}</b> من <b>{cases.length}</b> حالة</p>
            {loading && <span className="text-xs text-gray-400">⏳ تحديث...</span>}
          </div>
          <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleCases.map((c, index) => {
              const hasSpouse = c.maritalStatus === "married" && c.spouseName;
              const childrenList = Array.isArray(c.children) ? c.children : [];
              const caseId = c._id || c.id;
              const uniqueKey = caseId || `case-${index}-${c.nationalId || index}`;
              return (
                <div
                  key={uniqueKey}
                  onClick={() => goToCase(caseId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      goToCase(caseId);
                    }
                  }}
                  className="case-card bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col"
                >
                  {c.idCardImage ? (
                    <div className="w-full h-40 bg-gray-100 overflow-hidden">
                      <img
                        src={fileUrl(c.idCardImage)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-40 bg-brand-green-50 flex items-center justify-center text-brand-green-300 text-4xl">👤</div>
                  )}
                  <div className="p-4">
                    <h3 className="font-bold text-brand-green-900 truncate">{c.name}</h3>
                    <p className="text-xs text-gray-500 mt-1">{c.phone}</p>
                    <p className="text-xs text-gray-400 mt-0.5 font-mono">{c.nationalId}</p>
                    {hasSpouse && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        <span className="spouse-badge">💑 {c.spouseName}</span>
                        {c.spouseNationalId && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                            {c.spouseNationalId}
                          </span>
                        )}
                      </div>
                    )}
                    {childrenList.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {childrenList.slice(0, 3).map((child, i) => (
                          <span key={i} className="child-badge">
                            👶 {child.name}
                            {child.birthDate && <span className="child-age">({formatAge(child.birthDate)})</span>}
                          </span>
                        ))}
                        {childrenList.length > 3 && (
                          <span className="text-[11px] text-gray-500 font-bold px-1">+{childrenList.length - 3}</span>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {c.village && <span className="text-xs px-2 py-0.5 rounded bg-brand-green-50 text-brand-green-900 font-bold">📍 {c.village}</span>}
                      {c.area?.name && <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700">{c.area.name}</span>}
                      {c.maritalStatus && <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-700">{MARITAL_LABELS[c.maritalStatus]}</span>}
                      {c.needLevel && NEED_LEVELS[c.needLevel] && (
                        <span className={`text-xs px-2 py-0.5 rounded font-bold ${NEED_LEVELS[c.needLevel].classes}`}>
                          {NEED_LEVELS[c.needLevel].icon} {NEED_LEVELS[c.needLevel].label}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-2">{c.otherFiles?.length || 0} ملف إضافي</p>
                  </div>
                </div>
              );
            })}
          </div>
          {hasMore && (
            <div className="no-print text-center">
              <button onClick={loadMore} className="px-8 py-3 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition">
                عرض المزيد ({cases.length - visibleCases.length} متبقي)
              </button>
            </div>
          )}
        </>
      )}

      {/* ============ منطقة الطباعة ============ */}
      <div ref={printRef} className="cases-print-area">
        <div className="print-header items-center justify-between border-b-2 border-green-800 pb-4 mb-4">
          <div className="flex items-center gap-3">
            <img src={logo} alt="شعار" style={{ width: "60px", height: "60px", objectFit: "contain" }} />
            <div>
              <h2 style={{ fontSize: "20px", fontWeight: 900, color: "#14532d" }}>مؤسسة النور الخيرية</h2>
              <p style={{ fontSize: "12px", color: "#6b7280" }}>تقرير الحالات المسجلة</p>
            </div>
          </div>
          <div style={{ textAlign: "left", fontSize: "11px", color: "#6b7280" }}>
            <p>تاريخ التقرير</p>
            <p style={{ fontWeight: 900, color: "#111827", marginTop: "2px" }}>{new Date().toLocaleDateString("ar-EG")}</p>
            <p style={{ marginTop: "4px" }}>إجمالي الحالات: {cases.length}</p>
          </div>
        </div>
        {groupedByArea.map((group) => (
          <div key={group.areaName} className="print-area-group">
            <div className="print-area-group-header"><span>📍 منطقة: {group.areaName}</span><span>{group.items.length} حالة</span></div>
            <table className="print-table">
              <thead>
                <tr>
                  <th style={{ width: "3%" }}>#</th>
                  <th style={{ width: "15%" }}>الاسم</th>
                  <th style={{ width: "13%" }}>الزوج/الزوجة</th>
                  <th style={{ width: "14%" }}>الأبناء</th>
                  <th style={{ width: "11%" }}>الهاتف</th>
                  <th style={{ width: "12%" }}>الرقم القومي</th>
                  <th style={{ width: "8%" }}>القرية</th>
                  <th style={{ width: "10%" }}>الحالة</th>
                  <th style={{ width: "7%" }}>درجة</th>
                  <th style={{ width: "4%" }}>ملفات</th>
                </tr>
              </thead>
              <tbody>
                {group.items.map((c, idx) => {
                  const childrenList = Array.isArray(c.children) ? c.children : [];
                  return (
                    <tr key={c._id || c.id || `print-${idx}`}>
                      <td>{idx + 1}</td>
                      <td style={{ fontWeight: 700 }}>{c.name || "-"}</td>
                      <td style={{ color: c.maritalStatus === "married" && c.spouseName ? "#9d174d" : "#9ca3af", fontWeight: c.spouseName ? 700 : 400 }}>
                        {c.maritalStatus === "married" && c.spouseName ? `${c.spouseName}${c.spouseNationalId ? ` — ${c.spouseNationalId}` : ""}` : "-"}
                      </td>
                      <td style={{ fontSize: "9px" }}>{childrenList.length > 0 ? childrenList.map((child) => `${child.name}${child.birthDate ? ` (${formatAge(child.birthDate)})` : ""}`).join(" • ") : "-"}</td>
                      <td>{c.phone || "-"}</td>
                      <td style={{ fontFamily: "monospace", fontSize: "9px" }}>{c.nationalId || "-"}</td>
                      <td>{c.village || "-"}</td>
                      <td>{MARITAL_LABELS[c.maritalStatus] || "-"}</td>
                      <td style={{ textAlign: "center" }}>{c.needLevel && NEED_LEVELS[c.needLevel] ? `${NEED_LEVELS[c.needLevel].icon} ${NEED_LEVELS[c.needLevel].label}` : "-"}</td>
                      <td style={{ textAlign: "center" }}>{c.otherFiles?.length || 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        <div className="print-header border-t border-gray-300 pt-3 mt-6 justify-between" style={{ fontSize: "10px", color: "#9ca3af" }}>
          <span>مؤسسة النور الخيرية - تقرير الحالات</span>
          <span>تم إنشاء التقرير إلكترونياً</span>
        </div>
      </div>
    </div>
  );
}