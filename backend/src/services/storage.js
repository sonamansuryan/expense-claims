const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const { HttpError, NotFoundError } = require('../utils/errors');

// The only module that talks to the receipts bucket. Its settings come from the S3_* variables in .env.
const bucket = process.env.S3_BUCKET;

const client = new S3Client({
  endpoint: process.env.S3_ENDPOINT || undefined,
  region: process.env.S3_REGION,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY },
  forcePathStyle: true, // MinIO addresses objects as <endpoint>/<bucket>/<key>
});

// Callers get one clear error: 404 when the object is missing, 503 for anything else. The cause goes to the log.
async function send(command) {
  try {
    return await client.send(command);
  } catch (err) {
    if (err.name === 'NoSuchKey') throw new NotFoundError('The receipt file is missing');
    console.error('Storage request failed:', err);
    throw new HttpError(503, 'Receipt storage is unavailable');
  }
}

async function putObject(key, body, contentType) {
  await send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

// Resolves when the object's headers arrive. The body is a stream, so the file is never held in memory.
async function getObjectStream(key) {
  const { Body, ContentLength } = await send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return { body: Body, contentLength: ContentLength };
}

// Size and ETag of a stored object. For a single-part, unencrypted upload the ETag is the MD5 of its bytes.
async function headObject(key) {
  const { ContentLength, ETag } = await send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  return { contentLength: ContentLength, etag: ETag.replaceAll('"', '') };
}

async function deleteObject(key) {
  await send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

// Every object under the prefix, following the pages of up to 1,000 keys that S3 returns.
async function listObjects(prefix) {
  const objects = [];
  let ContinuationToken;
  do {
    const page = await send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken }));
    for (const { Key, LastModified } of page.Contents || []) objects.push({ key: Key, lastModified: LastModified });
    ContinuationToken = page.NextContinuationToken;
  } while (ContinuationToken);
  return objects;
}

module.exports = { putObject, getObjectStream, headObject, deleteObject, listObjects };
