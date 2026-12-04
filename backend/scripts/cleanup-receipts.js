require('dotenv').config({ quiet: true });
const { Op } = require('sequelize');
const { Receipt, sequelize } = require('../src/models');
const storage = require('../src/services/storage');

// Deletes objects under claims/ that no receipt points to. They are left behind when an upload's insert failed
// and deleting the object failed as well, or when the process died between writing the object and the row.
// Only objects older than ORPHAN_MIN_AGE_MINUTES (default 60) are touched, so uploads and moves still in
// progress are safe. With --dry-run it only reports what it would delete.
const DRY_RUN = process.argv.includes('--dry-run');
const MIN_AGE_MINUTES = Number(process.env.ORPHAN_MIN_AGE_MINUTES || 60);

async function main() {
  if (!Number.isFinite(MIN_AGE_MINUTES) || MIN_AGE_MINUTES < 0) throw new Error('ORPHAN_MIN_AGE_MINUTES must be a number of minutes');

  // The bucket is listed before the rows are read, so a row written in between is still seen.
  const objects = await storage.listObjects('claims/');
  const rows = await Receipt.unscoped().findAll({ attributes: ['storageKey'], where: { storageKey: { [Op.ne]: null } } });
  const referenced = new Set(rows.map((row) => row.storageKey));
  const cutoff = Date.now() - MIN_AGE_MINUTES * 60 * 1000;

  const counts = { referenced: 0, orphans: 0, tooNew: 0 };
  for (const { key, lastModified } of objects) {
    if (referenced.has(key)) {
      counts.referenced += 1;
    } else if (lastModified.getTime() > cutoff) {
      counts.tooNew += 1;
      console.log(`left alone, younger than ${MIN_AGE_MINUTES} minutes: ${key} (stored ${lastModified.toISOString()})`);
    } else {
      if (!DRY_RUN) await storage.deleteObject(key);
      counts.orphans += 1;
      console.log(`${DRY_RUN ? 'would delete' : 'deleted'}: ${key} (stored ${lastModified.toISOString()})`);
    }
  }

  console.log(
    `${objects.length} object(s): ${counts.referenced} referenced, ` +
      `${counts.orphans} orphaned ${DRY_RUN ? 'to delete (dry run, nothing deleted)' : 'deleted'}, ${counts.tooNew} too new to touch`
  );
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
