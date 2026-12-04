const crypto = require('crypto');
const { Claim, Receipt, User } = require('../models');
const { NotFoundError, ForbiddenError } = require('../utils/errors');
const { canView } = require('./claims.service');
const storage = require('./storage');

// `file` has passed receiptFile() in receipts.validator.js: its type comes from its content.
async function addReceipt(user, claimId, file) {
  const claim = await Claim.findByPk(claimId);
  if (!claim) throw new NotFoundError('Claim not found');
  if (claim.userId !== user.id) throw new ForbiddenError('Only the owner of a claim can add receipts');

  // The object is written first and the row second, so a row only appears once its file is stored.
  const storageKey = `claims/${claim.id}/${crypto.randomUUID()}.${file.extension}`;
  await storage.putObject(storageKey, file.buffer, file.contentType);

  let receipt;
  try {
    receipt = await Receipt.create({
      claimId: claim.id,
      uploadedBy: user.id,
      fileName: file.name,
      contentType: file.contentType,
      sizeBytes: file.size,
      storageKey,
    });
  } catch (err) {
    // Without its row the object would be an orphan, so it is deleted again. If that delete fails too,
    // `npm run receipts:cleanup` removes the object later.
    await storage.deleteObject(storageKey).catch(() => console.error(`Orphaned object left in the bucket: ${storageKey}`));
    throw err;
  }

  return Receipt.findByPk(receipt.id, { include: [{ model: User, as: 'uploader', attributes: ['id', 'name'] }] });
}

async function getReceiptFile(user, id) {
  const receipt = await Receipt.unscoped().findByPk(id, {
    include: [{ model: Claim, as: 'claim', attributes: ['id', 'userId'] }],
  });
  if (!receipt) throw new NotFoundError('Receipt not found');
  if (!canView(user, receipt.claim)) throw new ForbiddenError('You cannot open this receipt');

  const file = { fileName: receipt.fileName, contentType: receipt.contentType };
  if (!receipt.storageKey) return { ...file, data: receipt.data }; // not moved to the bucket yet
  return { ...file, ...(await storage.getObjectStream(receipt.storageKey)) };
}

module.exports = { addReceipt, getReceiptFile };
