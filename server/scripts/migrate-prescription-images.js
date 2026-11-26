// scripts/migrate-prescription-images.js
import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import Visit from "../models/Visit.js";

async function migrate() {
  await mongoose.connect(process.env.MONGO_URI);
  const visits = await Visit.find({
    prescriptionImages: { $exists: true, $ne: [] },
  }).populate("patient", "nationalId");

  for (const v of visits) {
    const nid = v.patient?.nationalId;
    if (!nid) continue;

    const oldPaths = v.prescriptionImages || [];
    const newPaths = [];

    for (const p of oldPaths) {
      const parts = p.split("/");
      const oldFolder = parts[3]; // _id الكشف
      const filename = parts[4];

      if (oldFolder === String(v._id)) {
        // محتاج ينقل من prescriptions/<visitId>/ لـ prescriptions/<nationalId>/
        const src = path.join(process.cwd(), "uploads", "prescriptions", oldFolder, filename);
        const dstDir = path.join(process.cwd(), "uploads", "prescriptions", nid);
        if (!fs.existsSync(dstDir)) fs.mkdirSync(dstDir, { recursive: true });
        const dst = path.join(dstDir, filename);

        if (fs.existsSync(src)) {
          fs.renameSync(src, dst);
          newPaths.push(`/uploads/prescriptions/${nid}/${filename}`);
        } else {
          newPaths.push(p); // سيبها زي ما هي
        }
      } else {
        newPaths.push(p);
      }
    }

    v.prescriptionImages = newPaths;
    await v.save();
  }

  console.log("✅ Migration done");
  process.exit(0);
}

migrate().catch(console.error);