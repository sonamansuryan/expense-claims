require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const { Receipt, sequelize } = require('../src/models');
const storage = require('../src/services/storage');

// Moves the receipts whose bytes are still in MySQL to the bucket, one at a time, and is safe to re-run:
// - a receipt that already has a storage key is skipped;
// - its bytes are only removed from MySQL once the stored object has the same size and MD5;
// - a crash leaves at most an object under the receipt's own key, which the next run overwrites.
const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' };

async function moveOne(id) {
  const receipt = await Receipt.unscoped().findByPk(id);
  const key = `claims/${receipt.claimId}/${receipt.id}.${EXTENSIONS[receipt.contentType] || 'bin'}`;
  const md5 = crypto.createHash('md5').update(receipt.data).digest('hex');

  await storage.putObject(key, receipt.data, receipt.contentType);
  const stored = await storage.headObject(key);
  if (stored.contentLength !== receipt.data.length || stored.etag !== md5) {
    throw new Error(
      `Receipt ${id} was not moved: the stored object has ${stored.contentLength} bytes and MD5 ${stored.etag}, ` +
        `the database has ${receipt.data.length} bytes and MD5 ${md5}. Its bytes stay in MySQL.`
    );
  }

  const [updated] = await Receipt.unscoped().update({ storageKey: key, data: null }, { where: { id, storageKey: null } });
  const result = updated ? 'size and MD5 verified' : 'skipped, another run moved it first';
  console.log(`moved ${id} ${receipt.fileName} to ${key}: ${receipt.data.length} bytes, MD5 ${md5}, ${result}`);
}

async function main() {
  const pending = await Receipt.unscoped().findAll({
    attributes: ['id'],
    where: { storageKey: null, data: { [Op.ne]: null } },
    order: [['id', 'ASC']],
  });
  console.log(`${pending.length} receipt(s) to move`);

  for (const { id } of pending) await moveOne(id);

  if (pending.length > 0) {
    await sequelize.query('OPTIMIZE TABLE receipts'); // gives the space of the removed bytes back to the disk
    console.log('OPTIMIZE TABLE receipts done');
  }
  const [[{ n }]] = await sequelize.query('SELECT COUNT(*) AS n FROM receipts WHERE data IS NOT NULL');
  console.log(`receipts with bytes still in MySQL: ${n}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
