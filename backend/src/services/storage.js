const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');

// The only module that talks to the receipts bucket. Its settings come from the S3_* variables in .env.
const bucket = process.env.S3_BUCKET;

const client = new S3Client({
  endpoint: process.env.S3_ENDPOINT || undefined,
  region: process.env.S3_REGION,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY },
  forcePathStyle: true, // MinIO addresses objects as <endpoint>/<bucket>/<key>
});

async function putObject(key, body, contentType) {
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

// Resolves when the object's headers arrive. The body is a stream, so the file is never held in memory.
async function getObjectStream(key) {
  const { Body, ContentLength } = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return { body: Body, contentLength: ContentLength };
}

module.exports = { putObject, getObjectStream };
