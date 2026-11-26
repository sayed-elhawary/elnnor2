import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import mongoose from "mongoose";
import { createRequire } from "module";
import { exec } from "child_process";
import { promisify } from "util";

const require = createRequire(import.meta.url);
const archiver = require("archiver");
const unzipper = require("unzipper");

const execAsync = promisify(exec);

export const BACKUP_DIR = path.join(process.cwd(), "backups");
export const TEMP_DIR = path.join(process.cwd(), "backups", "_temp");

if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

/* ============================================================
   موديلات مستثناة
   ============================================================ */
const EXCLUDED_MODELS = ["AuditLog"];

/* حجم الـ batch عند الاستعادة */
const RESTORE_BATCH_SIZE = 1000;

/* ============================================================
   توقيت مصر
   ============================================================ */
function getCairoTimestamp() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}_${get("hour")}-${get("minute")}-${get("second")}`;
}

function cairoDisplay() {
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "long",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date());
}

function getAllModels() {
  return Object.keys(mongoose.models).filter(
    (name) => !EXCLUDED_MODELS.includes(name)
  );
}

/* ============================================================
   helper: التحقق من المساحة
   ============================================================ */
async function getFreeSpaceGB(dir) {
  try {
    if (process.platform === "win32") {
      const { stdout } = await execAsync(
        `powershell -NoProfile -Command "(Get-PSDrive (Split-Path '${dir}' -Qualifier).TrimEnd(':')).Free"`
      );
      const bytes = parseInt(stdout.trim(), 10);
      return bytes / 1024 / 1024 / 1024;
    }
    const { stdout } = await execAsync(`df -BG --output=avail "${dir}" | tail -1`);
    const gb = parseFloat(stdout.replace(/[^\d.]/g, ""));
    return gb;
  } catch {
    return -1;
  }
}

async function hasMongorestore() {
  try {
    await execAsync("mongorestore --version");
    return true;
  } catch {
    return false;
  }
}

/* ============================================================
   helper: نسخ فولدر بأمان
   ============================================================ */
async function copyDirSafe(src, dest) {
  if (!fs.existsSync(src)) return { copied: 0, skipped: 0 };

  await fsp.mkdir(dest, { recursive: true });

  const entries = await fsp.readdir(src, { withFileTypes: true });
  let copied = 0;
  let skipped = 0;

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    try {
      if (entry.isDirectory()) {
        const sub = await copyDirSafe(srcPath, destPath);
        copied += sub.copied;
        skipped += sub.skipped;
      } else {
        await fsp.copyFile(srcPath, destPath);
        copied++;
      }
    } catch (err) {
      if (
        err.code === "EBUSY" ||
        err.code === "EPERM" ||
        err.code === "EACCES"
      ) {
        console.warn(`⚠️ تخطي ملف مقفول: ${entry.name}`);
      } else {
        console.warn(`⚠️ فشل نسخ ${entry.name}: ${err.message}`);
      }
      skipped++;
    }
  }

  return { copied, skipped };
}

async function replaceDirSafe(src, dest) {
  if (!fs.existsSync(src)) return { copied: 0, skipped: 0 };

  if (fs.existsSync(dest)) {
    const oldItems = await fsp.readdir(dest);
    for (const item of oldItems) {
      try {
        await fsp.rm(path.join(dest, item), { recursive: true, force: true });
      } catch {}
    }
  } else {
    await fsp.mkdir(dest, { recursive: true });
  }

  return await copyDirSafe(src, dest);
}

/* ============================================================
   تسلسل / فك تسلسل
   ============================================================ */
function serializeDoc(doc) {
  if (doc === null || doc === undefined) return doc;
  if (doc instanceof mongoose.Types.ObjectId) return { __oid: doc.toString() };
  if (doc instanceof Date) return { __date: doc.toISOString() };
  if (Array.isArray(doc)) return doc.map(serializeDoc);
  if (typeof doc === "object") {
    const out = {};
    for (const [k, v] of Object.entries(doc)) {
      out[k] = serializeDoc(v);
    }
    return out;
  }
  return doc;
}

function deserializeDoc(doc) {
  if (doc === null || doc === undefined) return doc;
  if (typeof doc === "object" && doc.__oid) {
    return new mongoose.Types.ObjectId(doc.__oid);
  }
  if (typeof doc === "object" && doc.__date) {
    return new Date(doc.__date);
  }
  if (Array.isArray(doc)) return doc.map(deserializeDoc);
  if (typeof doc === "object") {
    const out = {};
    for (const [k, v] of Object.entries(doc)) {
      out[k] = deserializeDoc(v);
    }
    return out;
  }
  return doc;
}

/* ============================================================
   🆕 جمع كل الملفات recursively
   ============================================================ */
async function listFilesRecursive(rootDir, currentDir = rootDir) {
  const files = [];
  const entries = await fsp.readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(rootDir, full)));
    } else {
      files.push(path.relative(rootDir, full));
    }
  }
  return files;
}

/* ============================================================
   🆕 buildZipFromGenerator: بياخد async generator DIRECTLY
   - المدخل: outputPath + AsyncGenerator (مش function!)
   - ده الحل الصح للمشكلة
   ============================================================ */
function buildZipFromGenerator(outputPath, generator) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath);
    const archive = archiver("zip", {
      zlib: { level: 6 },
      forceZip64: true,
    });

    output.on("close", () => resolve({ bytes: archive.pointer() }));
    output.on("error", reject);
    archive.on("error", reject);
    archive.on("warning", (err) => {
      if (err.code === "ENOENT") console.warn("⚠️ archiver:", err.message);
      else reject(err);
    });

    archive.pipe(output);

    (async () => {
      try {
        /* 🔑 المدخل generator جاهز — مفيش استدعاء */
        for await (const entry of generator) {
          if (entry.type === "file-from-disk") {
            if (fs.existsSync(entry.path)) {
              archive.file(entry.path, { name: entry.name });
            }
          } else if (entry.type === "buffer") {
            archive.append(entry.content, { name: entry.name });
          } else if (entry.type === "stream") {
            archive.append(entry.stream, { name: entry.name });
          }
        }
        await archive.finalize();
      } catch (err) {
        reject(err);
      }
    })();
  });
}

/* ============================================================
   🆕 كتابة collection كـ NDJSON
   ============================================================ */
async function* streamCollectionAsNDJSON(modelName, batchSize = 1000) {
  const Model = mongoose.models[modelName];
  if (!Model) return;

  const cursor = Model.find().lean().cursor({ batchSize });
  let buffer = "";
  let count = 0;

  for await (const doc of cursor) {
    const serialized = serializeDoc(doc);
    buffer += JSON.stringify(serialized) + "\n";
    count++;

    if (count % 1000 === 0) {
      yield buffer;
      buffer = "";
    }
  }

  if (buffer) yield buffer;
}

/* ============================================================
   🆕 قراءة NDJSON على batches
   ============================================================ */
async function* readNDJSONBatches(filePath, batchSize = RESTORE_BATCH_SIZE) {
  const stream = fs.createReadStream(filePath, { encoding: "utf8" });
  const rl = require("readline").createInterface({
    input: stream,
    crlfDelay: Infinity,
  });

  let batch = [];
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    try {
      const doc = deserializeDoc(JSON.parse(trimmed));
      batch.push(doc);
    } catch (e) {
      console.warn(`⚠️ سطر تالف: ${e.message}`);
    }

    if (batch.length >= batchSize) {
      yield batch;
      batch = [];
    }
  }

  if (batch.length > 0) yield batch;
}

/* ============================================================
   📦 createBackup: النسخة المصححة
   ============================================================ */
export async function createBackup() {
  const timestamp = getCairoTimestamp();
  const zipPath = path.join(BACKUP_DIR, `backup_${timestamp}.zip`);

  const startTime = Date.now();
  console.log(`\n📦 [${cairoDisplay()}] بدء إنشاء النسخة (Streaming)...`);
  console.log(`   📁 المسار: ${zipPath}`);

  try {
    if (mongoose.connection.readyState !== 1) {
      throw new Error("غير متصل بقاعدة البيانات");
    }

    const models = getAllModels();
    const exported = {};
    const uploadsDir = path.join(process.cwd(), "uploads");
    let uploadsCount = 0;

    /* ============================================================
       Generator بيولّد entries للـ zip
       ============================================================ */
    async function* entriesGenerator() {
      /* 1) meta أولي */
      const baseMeta = {
        createdAt: new Date().toISOString(),
        createdAtEgypt: cairoDisplay(),
        timestampEgypt: timestamp,
        database: mongoose.connection.name,
        version: "4.0",
        backupType: "mongoose-ndjson-stream",
        node: process.version,
        platform: process.platform,
      };

      yield {
        type: "buffer",
        name: "meta_initial.json",
        content: JSON.stringify(baseMeta, null, 2),
      };

      /* 2) كل collection كـ NDJSON */
      for (const modelName of models) {
        try {
          console.log(`   📊 ${modelName}...`);
          let buffer = "";

          for await (const chunk of streamCollectionAsNDJSON(modelName)) {
            buffer += chunk;
            if (buffer.length > 5 * 1024 * 1024) {
              yield {
                type: "buffer",
                name: `data/${modelName}.ndjson`,
                content: buffer,
                append: true,
              };
              buffer = "";
            }
          }

          if (buffer) {
            yield {
              type: "buffer",
              name: `data/${modelName}.ndjson`,
              content: buffer,
              append: true,
            };
          }

          const Model = mongoose.models[modelName];
          exported[modelName] = await Model.countDocuments();
          console.log(`   ✅ ${modelName}: ${exported[modelName]} سجل`);
        } catch (e) {
          console.warn(`   ⚠️ فشل ${modelName}: ${e.message}`);
        }
      }

      /* 3) uploads */
      if (fs.existsSync(uploadsDir)) {
        console.log(`   📂 نسخ uploads...`);
        const files = await listFilesRecursive(uploadsDir);
        uploadsCount = files.length;

        for (const relPath of files) {
          const fullPath = path.join(uploadsDir, relPath);
          yield {
            type: "file-from-disk",
            name: `uploads/${relPath.replace(/\\/g, "/")}`,
            path: fullPath,
          };
        }

        console.log(`   ✅ uploads: ${uploadsCount} ملف`);
      }

      /* 4) meta نهائي */
      const finalMeta = {
        ...baseMeta,
        models: exported,
        uploadsCount,
      };

      yield {
        type: "buffer",
        name: "meta.json",
        content: JSON.stringify(finalMeta, null, 2),
      };
    }

    /* ✅ التصحيح: نستدعي generator مرة واحدة هنا، ونبعته جاهز */
    console.log(`   🗜️ ضغط streaming...`);
    const zipResult = await buildZipFromGenerator(zipPath, entriesGenerator());

    /* تحقق */
    const stats = await fsp.stat(zipPath);
    if (stats.size === 0) throw new Error("الملف المضغوط فاضي");

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(
      `✅ [${cairoDisplay()}] النسخة: ${path.basename(zipPath)} — ${(
        stats.size /
        1024 /
        1024
      ).toFixed(2)} MB في ${duration}s\n`
    );

    return {
      filename: path.basename(zipPath),
      path: zipPath,
      size: stats.size,
      sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
      duration,
      createdAt: new Date(),
      createdAtEgypt: cairoDisplay(),
      models: exported,
    };
  } catch (e) {
    try {
      if (fs.existsSync(zipPath)) await fsp.unlink(zipPath);
    } catch {}
    console.error(`❌ [${cairoDisplay()}] فشل النسخ:`, e.message);
    console.error(e.stack);
    throw new Error(`فشل إنشاء النسخة: ${e.message}`);
  }
}

/* ============================================================
   ↩️ restoreBackup
   ============================================================ */
export async function restoreBackup(zipPath) {
  const workDir = path.join(TEMP_DIR, `restore_${Date.now()}`);
  let safetyBackup = null;

  try {
    if (!fs.existsSync(zipPath)) throw new Error("ملف النسخة غير موجود");
    if (mongoose.connection.readyState !== 1) {
      throw new Error("غير متصل بقاعدة البيانات");
    }

    /* 1) تحقق مساحة */
    const zipStats = await fsp.stat(zipPath);
    const zipSizeGB = zipStats.size / 1024 / 1024 / 1024;
    const requiredGB = zipSizeGB * 2;

    const freeGB = await getFreeSpaceGB(TEMP_DIR);
    if (freeGB > 0) {
      console.log(
        `💾 المساحة: ${freeGB.toFixed(2)} GB — المطلوب: ${requiredGB.toFixed(2)} GB`
      );
      if (freeGB < requiredGB) {
        throw new Error(
          `مساحة غير كافية. المتاح: ${freeGB.toFixed(
            2
          )} GB، المطلوب: ${requiredGB.toFixed(2)} GB`
        );
      }
    } else {
      console.warn("⚠️ مش قادر أتحقق من المساحة — تخطي");
    }

    /* 2) نسخة أمان */
    console.log(`🛡️ [${cairoDisplay()}] نسخة أمان قبل الاستعادة...`);
    try {
      const safety = await createBackup();
      safetyBackup = safety.filename;
      console.log(`✅ نسخة أمان: ${safetyBackup}`);
    } catch (e) {
      console.warn(`⚠️ فشل نسخة الأمان: ${e.message}`);
      throw new Error("فشل إنشاء نسخة أمان — لا يمكن الاستمرار بدون حماية");
    }

    /* 3) فك الضغط */
    console.log(`📂 [${cairoDisplay()}] فك ضغط...`);
    await fsp.mkdir(workDir, { recursive: true });
    await fs
      .createReadStream(zipPath)
      .pipe(unzipper.Extract({ path: workDir }))
      .promise();
    console.log(`✅ تم فك الضغط`);

    /* 4) اكتشف meta.json */
    let metaDir = workDir;
    let metaPath = path.join(workDir, "meta.json");
    if (!fs.existsSync(metaPath)) {
      const found = findFileRecursive(workDir, "meta.json", 4);
      if (found) {
        metaDir = path.dirname(found);
        metaPath = found;
      }
    }

    let meta = null;
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(await fsp.readFile(metaPath, "utf8"));
        console.log(`📋 نسخة بتاريخ: ${meta.createdAtEgypt || meta.createdAt}`);
      } catch (e) {
        console.warn("⚠️ meta.json غير صالح:", e.message);
      }
    }

    /* 5) اكتشف data/ */
    let dataDir = path.join(metaDir, "data");
    if (!fs.existsSync(dataDir)) {
      const found = findFolderRecursive(workDir, "data", 4);
      if (found) dataDir = found;
    }

    let databaseDir = path.join(metaDir, "database");
    if (!fs.existsSync(databaseDir)) {
      const found = findFolderRecursive(workDir, "database", 4);
      if (found) databaseDir = found;
    }

    /* 6) استعادة */
    let result;
    if (fs.existsSync(dataDir)) {
      result = await restoreFromNDJSON(
        workDir,
        dataDir,
        metaDir,
        meta,
        safetyBackup
      );
    } else if (fs.existsSync(databaseDir)) {
      result = await restoreFromBSON(
        workDir,
        databaseDir,
        metaDir,
        safetyBackup
      );
    } else {
      printDirTree(workDir, 0, 5);
      throw new Error(
        "الملف مش نسخة صالحة. لازم يكون فيه مجلد data/ أو database/."
      );
    }

    /* تنظيف */
    try {
      await fsp.rm(workDir, { recursive: true, force: true });
    } catch {}

    return result;
  } catch (e) {
    let rollbackInfo = "";
    if (safetyBackup) {
      rollbackInfo = `\n💾 نسخة الأمان محفوظة: ${safetyBackup}\nيمكنك استعادتها من صفحة النسخ الاحتياطي.`;
    }

    try {
      if (fs.existsSync(workDir))
        await fsp.rm(workDir, { recursive: true, force: true });
    } catch {}

    console.error("❌ فشل الاستعادة:", e.message);
    throw new Error(`فشل الاستعادة: ${e.message}${rollbackInfo}`);
  }
}

/* ============================================================
   استعادة من NDJSON
   ============================================================ */
async function restoreFromNDJSON(workDir, dataDir, metaDir, meta, safetyBackup) {
  console.log(`🔧 استعادة من NDJSON (streaming)...`);

  const dataFiles = (await fsp.readdir(dataDir)).filter((f) =>
    f.endsWith(".ndjson")
  );

  if (dataFiles.length === 0) {
    const oldJsonFiles = (await fsp.readdir(dataDir)).filter((f) =>
      f.endsWith(".json")
    );
    if (oldJsonFiles.length > 0) {
      console.log(`🔧 نسخة قديمة — استعادة من JSON...`);
      return await restoreFromOldJSON(workDir, dataDir, metaDir, meta, safetyBackup);
    }
    throw new Error("مجلد data موجود لكنه فاضي");
  }

  const restored = {};
  const models = getAllModels();

  for (const modelName of models) {
    const filePath = path.join(dataDir, `${modelName}.ndjson`);
    if (!fs.existsSync(filePath)) continue;

    try {
      const Model = mongoose.models[modelName];
      console.log(`   📊 ${modelName}...`);

      await Model.deleteMany({});

      let count = 0;
      let failed = 0;

      for await (const batch of readNDJSONBatches(filePath)) {
        if (batch.length === 0) continue;

        try {
          await Model.insertMany(batch, { ordered: false });
          count += batch.length;
        } catch (err) {
          const inserted = err.insertedDocs?.length || 0;
          const failedCount = batch.length - inserted;
          count += inserted;
          failed += failedCount;
          console.warn(
            `   ⚠️ ${modelName}: ${inserted} نجح، ${failedCount} فشل`
          );
        }
      }

      restored[modelName] = failed > 0 ? `${count} (${failed} فشل)` : count;
      console.log(
        `   ✅ ${modelName}: ${count} سجل${failed ? ` (${failed} فشل)` : ""}`
      );
    } catch (e) {
      console.warn(`   ⚠️ فشل ${modelName}: ${e.message}`);
      restored[modelName] = `فشل: ${e.message}`;
    }
  }

  await restoreUploads(workDir, metaDir);

  console.log(`✅ [${cairoDisplay()}] تمت الاستعادة`);

  return {
    success: true,
    message: "تم الاستعادة بنجاح (NDJSON streaming)",
    type: "mongoose-ndjson-stream",
    safetyBackup,
    restored,
    restoredAtEgypt: cairoDisplay(),
  };
}

/* ============================================================
   استعادة من JSON قديم
   ============================================================ */
async function restoreFromOldJSON(workDir, dataDir, metaDir, meta, safetyBackup) {
  const dataFiles = (await fsp.readdir(dataDir)).filter((f) =>
    f.endsWith(".json")
  );
  if (dataFiles.length === 0) throw new Error("مجلد data فاضي");

  const models = getAllModels();
  const restored = {};

  for (const modelName of models) {
    const filePath = path.join(dataDir, `${modelName}.json`);
    if (!fs.existsSync(filePath)) continue;

    try {
      const Model = mongoose.models[modelName];
      const raw = JSON.parse(await fsp.readFile(filePath, "utf8"));
      const docs = raw.map((doc) => deserializeDoc(doc));

      await Model.deleteMany({});

      if (docs.length > 0) {
        let count = 0;
        for (let i = 0; i < docs.length; i += RESTORE_BATCH_SIZE) {
          const batch = docs.slice(i, i + RESTORE_BATCH_SIZE);
          try {
            await Model.insertMany(batch, { ordered: false });
            count += batch.length;
          } catch (err) {
            count += err.insertedDocs?.length || 0;
          }
        }
        restored[modelName] = count;
        console.log(`  ✅ ${modelName}: ${count}`);
      }
    } catch (e) {
      console.warn(`  ⚠️ فشل ${modelName}: ${e.message}`);
    }
  }

  await restoreUploads(workDir, metaDir);

  return {
    success: true,
    message: "تم الاستعادة (JSON قديم)",
    type: "mongoose-json-legacy",
    safetyBackup,
    restored,
    restoredAtEgypt: cairoDisplay(),
  };
}

/* ============================================================
   استعادة من BSON
   ============================================================ */
async function restoreFromBSON(workDir, databaseDir, metaDir, safetyBackup) {
  console.log(`🔧 استعادة من mongodump BSON...`);

  const hasTool = await hasMongorestore();
  if (!hasTool)
    throw new Error("محتاج mongorestore — النسخة دي معمولة بـ mongodump");

  const rawEntries = await fsp.readdir(databaseDir, { withFileTypes: true });
  const dbFolders = rawEntries
    .filter((e) => e.isDirectory())
    .map((e) => e.name);

  if (dbFolders.length === 0) throw new Error("مفيش مجلد قاعدة بيانات");

  const realDbDir = path.join(databaseDir, dbFolders[0]);
  const mongoUri = process.env.MONGO_URI;

  const { stdout, stderr } = await execAsync(
    `mongorestore --uri="${mongoUri}" --drop --numInsertionWorkersPerCollection=4 "${realDbDir}"`,
    { maxBuffer: 100 * 1024 * 1024 }
  );

  if (stdout) {
    stdout
      .split("\n")
      .filter((l) => l.trim())
      .slice(-5)
      .forEach((l) => console.log("  ", l));
  }
  if (stderr) {
    stderr
      .split("\n")
      .filter((l) => l.trim())
      .slice(-3)
      .forEach((l) => console.warn("  ⚠️", l));
  }

  await restoreUploads(workDir, metaDir);

  return {
    success: true,
    message: "تم الاستعادة (BSON)",
    type: "mongodump-bson",
    safetyBackup,
    restoredAtEgypt: cairoDisplay(),
  };
}

/* ============================================================
   استعادة uploads
   ============================================================ */
async function restoreUploads(workDir, metaDir) {
  let restoredUploads = path.join(metaDir, "uploads");
  if (!fs.existsSync(restoredUploads)) {
    const found = findFolderRecursive(workDir, "uploads", 4);
    if (found) restoredUploads = found;
  }

  const serverUploadsDir = path.join(process.cwd(), "uploads");
  if (fs.existsSync(restoredUploads)) {
    console.log(`📂 استعادة uploads...`);
    const result = await replaceDirSafe(restoredUploads, serverUploadsDir);
    console.log(`  ✅ استعادة ${result.copied} ملف — تخطي ${result.skipped}`);
  }
}

/* ============================================================
   🗑️ حذف جميع البيانات
   ============================================================ */
export async function clearAllData() {
  try {
    console.log(`🛡️ [${cairoDisplay()}] نسخة أمان قبل الحذف...`);
    const safetyBackup = await createBackup();
    console.log(`✅ نسخة الأمان: ${safetyBackup.filename}`);

    const db = mongoose.connection.db;
    const collections = await db.listCollections().toArray();
    const cleared = {};

    for (const col of collections) {
      if (col.name !== "users") {
        try {
          const result = await db.collection(col.name).deleteMany({});
          cleared[col.name] = result.deletedCount;
          console.log(`🗑️ حذف ${result.deletedCount} من ${col.name}`);
        } catch (e) {
          console.warn(`⚠️ فشل حذف ${col.name}: ${e.message}`);
        }
      }
    }

    const uploadsDir = path.join(process.cwd(), "uploads");
    if (fs.existsSync(uploadsDir)) {
      const items = await fsp.readdir(uploadsDir);
      for (const item of items) {
        try {
          await fsp.rm(path.join(uploadsDir, item), {
            recursive: true,
            force: true,
          });
        } catch {}
      }
      console.log(`🗑️ حذف ${items.length} عنصر من uploads`);
    }

    console.log(`✅ [${cairoDisplay()}] تم حذف جميع البيانات`);

    return {
      success: true,
      message: "تم حذف جميع البيانات (احتفظنا بالمستخدمين)",
      safetyBackup: safetyBackup.filename,
      cleared,
      clearedAtEgypt: cairoDisplay(),
    };
  } catch (e) {
    console.error("❌ فشل الحذف:", e.message);
    throw new Error(`فشل الحذف: ${e.message}`);
  }
}

/* ============================================================
   قائمة النسخ + حذف نسخة
   ============================================================ */
export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];

  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith(".zip"))
    .map((filename) => {
      const filepath = path.join(BACKUP_DIR, filename);
      const stats = fs.statSync(filepath);
      return {
        filename,
        size: stats.size,
        sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
        createdAt: stats.mtime,
        createdAtEgypt: new Intl.DateTimeFormat("ar-EG", {
          timeZone: "Africa/Cairo",
          year: "numeric",
          month: "long",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }).format(stats.mtime),
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function deleteBackup(filename) {
  const safeName = path.basename(filename);
  const filepath = path.join(BACKUP_DIR, safeName);
  if (!fs.existsSync(filepath)) throw new Error("النسخة غير موجودة");
  fs.unlinkSync(filepath);
  return { success: true, filename: safeName };
}

/* ============================================================
   helpers
   ============================================================ */
function findFolderRecursive(
  rootDir,
  folderName,
  maxDepth = 4,
  currentDepth = 0
) {
  if (currentDepth > maxDepth) return null;
  try {
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const fullPath = path.join(rootDir, entry.name);
      if (entry.name === folderName) return fullPath;
      const found = findFolderRecursive(
        fullPath,
        folderName,
        maxDepth,
        currentDepth + 1
      );
      if (found) return found;
    }
  } catch {}
  return null;
}

function findFileRecursive(rootDir, fileName, maxDepth = 4, currentDepth = 0) {
  if (currentDepth > maxDepth) return null;
  try {
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(rootDir, entry.name);
      if (!entry.isDirectory() && entry.name === fileName) return fullPath;
      if (entry.isDirectory()) {
        const found = findFileRecursive(
          fullPath,
          fileName,
          maxDepth,
          currentDepth + 1
        );
        if (found) return found;
      }
    }
  } catch {}
  return null;
}

function printDirTree(dir, depth = 0, maxDepth = 3) {
  if (depth > maxDepth) return;
  const indent = "  ".repeat(depth);
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const icon = entry.isDirectory() ? "📁" : "📄";
      console.log(`${indent}${icon} ${entry.name}`);
      if (entry.isDirectory()) {
        printDirTree(path.join(dir, entry.name), depth + 1, maxDepth);
      }
    }
  } catch {}
}