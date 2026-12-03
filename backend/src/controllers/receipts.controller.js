const { pipeline } = require('stream/promises');
const multer = require('multer');
const service = require('../services/receipts.service');
const validate = require('../validators/claims.validator');

const upload = multer({ storage: multer.memoryStorage(), defParamCharset: 'utf8' });

function contentDisposition(fileName) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'");
  return `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

async function create(req, res) {
  res.status(201).json(await service.addReceipt(req.user, validate.id(req.params.id), req.file));
}

async function download(req, res) {
  const file = await service.getReceiptFile(req.user, validate.id(req.params.id));
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', contentDisposition(file.fileName));
  if (!file.body) return res.send(file.data);

  // Streamed from the bucket in chunks, so the API never holds the whole file.
  res.setHeader('Content-Length', file.contentLength);
  await pipeline(file.body, res);
}

module.exports = { upload: upload.single('file'), create, download };
