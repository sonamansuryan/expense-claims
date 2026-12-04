const { ValidationError } = require('../utils/errors');

// A receipt's type is decided by its first bytes, never by its name or the type the browser declares.
const TYPES = [
  { contentType: 'image/png', extension: 'png', signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { contentType: 'image/jpeg', extension: 'jpg', signature: [0xff, 0xd8, 0xff] },
  { contentType: 'application/pdf', extension: 'pdf', signature: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // "%PDF-"
];

function receiptFile(file) {
  if (!file) throw new ValidationError('A file is required in the "file" field');

  const nameLength = [...file.originalname].length; // characters, as counted by the VARCHAR(255) column
  if (nameLength < 1 || nameLength > 255) throw new ValidationError('The file name must be 1 to 255 characters');

  const type = TYPES.find(({ signature }) => signature.every((byte, i) => file.buffer[i] === byte));
  if (!type) throw new ValidationError('Only PNG, JPEG and PDF files are accepted');

  return { name: file.originalname, contentType: type.contentType, extension: type.extension, buffer: file.buffer, size: file.size };
}

module.exports = { receiptFile };
