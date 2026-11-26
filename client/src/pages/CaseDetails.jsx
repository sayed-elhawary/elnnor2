import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../api";
import { fileUrl } from "../helpers/fileUrl";

const VISITS_PER_PAGE = 5;

export default function CaseDetails() {
  const { id } = useParams();

  /* ===== بيانات الحالة (خفيفة) ===== */
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  /* ===== سجل العيادة (ثقيل) — بيتحمّل بس عند الطلب ===== */
  const [visitsData, setVisitsData] = useState(null);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const [visitsLoaded, setVisitsLoaded] = useState(false);
  const [shownVisits, setShownVisits] = useState(VISITS_PER_PAGE);

  /* ===== صورة البطاقة — بتتحمل بس عند الطلب ===== */
  const [showIdCard, setShowIdCard] = useState(false);

  /* ===== الملفات — بتتحمل بس عند الطلب ===== */
  const [showFiles, setShowFiles] = useState(false);

  /* ===== تحميل بيانات الحالة فقط (سريع) ===== */
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setData(null);
    setVisitsData(null);
    setVisitsLoaded(false);
    setShowIdCard(false);
    setShowFiles(false);
    setShownVisits(VISITS_PER_PAGE);

    api
      .get(`/cases/${id}`)
      .then((r) => {
        if (mounted) setData(r.data);
      })
      .catch(() => {
        if (mounted) setData(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id]);

  /* ===== تحميل سجل العيادة — لما المستخدم يضغط بس ===== */
  const loadVisits = () => {
    if (visitsLoading) return;
    setVisitsLoading(true);
    api
      .get(`/visits/by-patient/${id}`)
      .then((r) => {
        setVisitsData(r.data);
        setVisitsLoaded(true);
      })
      .catch(() => {
        setVisitsData({ visits: [], services: [] });
        setVisitsLoaded(true);
      })
      .finally(() => setVisitsLoading(false));
  };

  if (loading)
    return (
      <div className="text-center py-16 text-gray-400">جاري التحميل...</div>
    );

  if (!data)
    return (
      <div className="text-center py-16 text-red-500">الحالة غير موجودة</div>
    );

  const servicesTotal =
    visitsData?.services?.reduce((s, x) => s + (x.cost || 0), 0) || 0;

  const displayedVisits =
    visitsData?.visits?.slice(0, shownVisits) || [];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* ============ Header ============ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <Link
            to="/cases"
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← رجوع للحالات
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            {data.name}
          </h1>
        </div>
        <div className="flex gap-2">
          <Link
            to={`/visits/new?patient=${id}`}
            className="px-4 py-2.5 rounded-lg font-bold text-brand-green-900 bg-white border border-brand-green-200 hover:bg-brand-green-50 transition"
          >
            + كشف طبي
          </Link>
          <Link
            to={`/cases/${id}/edit`}
            className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition shadow-sm"
          >
            تعديل
          </Link>
        </div>
      </div>

      {/* ============ بيانات أساسية ============ */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="h-1 bg-brand-yellow-400" />
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InfoItem label="رقم البطاقة" value={data.nationalId} mono />
          <InfoItem label="التليفون" value={data.phone} />
          <InfoItem label="العنوان" value={data.address || "-"} />
          <InfoItem
            label="تاريخ التسجيل"
            value={new Date(data.createdAt).toLocaleDateString("ar-EG")}
          />
        </div>
      </div>

      {/* ============ سجل العيادة — بزرار ============ */}
      {!visitsLoaded && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-bold text-brand-green-900">سجل العيادة</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                اضغط لعرض الكشوف الطبية والخدمات
              </p>
            </div>
            <button
              onClick={loadVisits}
              disabled={visitsLoading}
              className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 disabled:opacity-60 transition"
            >
              {visitsLoading ? "⏳ جاري التحميل..." : "📋 عرض السجل"}
            </button>
          </div>
        </div>
      )}

      {visitsLoaded && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-brand-green-900">
              سجل العيادة ({visitsData.visits.length})
            </h2>
            {servicesTotal > 0 && (
              <span className="text-xs text-gray-500">
                إجمالي الخدمات:{" "}
                <b className="text-brand-green-900">
                  {servicesTotal.toLocaleString()} ج
                </b>
              </span>
            )}
          </div>

          {visitsData.visits.length === 0 ? (
            <p className="text-center py-6 text-gray-500 text-sm">
              لا توجد كشوف طبية بعد
            </p>
          ) : (
            <>
              <div className="space-y-2">
                {displayedVisits.map((v) => {
                  const vServices = (visitsData.services || []).filter(
                    (s) => (s.visit?._id || s.visit) === v._id
                  );
                  const vTotal = vServices.reduce(
                    (s, x) => s + (x.cost || 0),
                    0
                  );
                  return (
                    <Link
                      key={v._id}
                      to={`/visits/${v._id}`}
                      className="block p-3 border rounded-lg hover:bg-brand-green-50 transition"
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-brand-green-900">
                            كشف #{v.visitNumber} —{" "}
                            {v.type === "followup" ? "إعادة" : "كشف جديد"}
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            {new Date(v.date).toLocaleDateString("ar-EG")} —{" "}
                            {v.doctor?.name}
                          </p>
                          {v.diagnosis && (
                            <p className="text-xs text-gray-600 mt-1 truncate">
                              التشخيص: {v.diagnosis}
                            </p>
                          )}
                          {vServices.length > 0 && (
                            <p className="text-xs text-gray-500 mt-1">
                              {vServices.length} خدمة —{" "}
                              {vTotal.toLocaleString()} ج
                            </p>
                          )}
                        </div>
                        <span className="text-xs text-brand-green-700 font-bold whitespace-nowrap">
                          عرض ←
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {visitsData.visits.length > shownVisits && (
                <button
                  onClick={() => setShownVisits((n) => n + VISITS_PER_PAGE)}
                  className="mt-3 w-full py-2 rounded-lg text-sm font-bold text-brand-green-700 bg-brand-green-50 hover:bg-brand-green-100 transition"
                >
                  عرض المزيد ({visitsData.visits.length - shownVisits} متبقي)
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* ============ صورة البطاقة — بزرار ============ */}
      {data.idCardImage && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-bold text-brand-green-900">صورة البطاقة</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                اضغط لعرض الصورة
              </p>
            </div>
            {!showIdCard && (
              <button
                onClick={() => setShowIdCard(true)}
                className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
              >
                🖼️ عرض الصورة
              </button>
            )}
          </div>

          {showIdCard && (
            <div className="mt-4">
              <a
                href={fileUrl(data.idCardImage)}
                target="_blank"
                rel="noreferrer"
              >
                <img
                  src={fileUrl(data.idCardImage)}
                  alt="بطاقة"
                  loading="lazy"
                  className="max-w-xs rounded-lg border hover:shadow-md transition"
                />
              </a>
              <p className="text-xs text-gray-500 mt-2">
                اضغط لفتح الصورة بالحجم الكامل
              </p>
            </div>
          )}
        </div>
      )}

      {/* ============ الملفات الأخرى — بزرار ============ */}
      {data.otherFiles?.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-bold text-brand-green-900">
                ملفات أخرى ({data.otherFiles.length})
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                اضغط لعرض الملفات
              </p>
            </div>
            {!showFiles && (
              <button
                onClick={() => setShowFiles(true)}
                className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
              >
                📎 عرض الملفات
              </button>
            )}
          </div>

          {showFiles && (
            <div className="mt-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {data.otherFiles.slice(0, 6).map((f, i) => {
                  const url = fileUrl(f);
                  const isImage = /\.(jpg|jpeg|png|webp|gif|bmp|avif)$/i.test(f);
                  return (
                    <a
                      key={i}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="block border rounded-lg overflow-hidden hover:shadow-md transition"
                    >
                      {isImage ? (
                        <img
                          src={url}
                          alt=""
                          loading="lazy"
                          className="w-full h-32 object-cover"
                        />
                      ) : (
                        <div className="w-full h-32 flex items-center justify-center bg-gray-100 text-gray-500 text-sm">
                          📄 ملف
                        </div>
                      )}
                    </a>
                  );
                })}
              </div>
              {data.otherFiles.length > 6 && (
                <p className="text-xs text-gray-500 mt-2">
                  + {data.otherFiles.length - 6} ملف تاني — افتح من صفحة
                  تعديل الحالة
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InfoItem({ label, value, mono = false }) {
  return (
    <div>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p
        className={`font-bold text-brand-green-900 ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}