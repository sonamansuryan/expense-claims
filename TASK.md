# Task: move the receipts to object storage

This is the assignment as it was handed out with the starter. "Known issues" and "Your task" are kept word for word. The problems they describe have since been solved: [README.md](README.md) documents the app as it works now, and [Result](#result) at the end summarises what changed.

## Known issues

In production:

- About 2,100 claims with 3,400 receipts so far, 11 GB of files, growing by about 300 receipts and 1 GB a month.
- Receipts are photos from phones, 3 to 6 MB each, and PDF e-receipts of a few kilobytes. The largest files are multi-page scans of 20 to 40 MB.
- Finance opens a few hundred receipts a day. Employees rarely open their own. Receipts have to be kept for seven years.
- The API runs in two containers behind a load balancer. Their disks are wiped on every deploy.

What happens today:

- The receipts table is 98% of the database. The nightly backup is 11 GB, almost all of it receipts, and takes about an hour. The last restore test took two hours. The database disk had to be enlarged twice this year.
- Every receipt that finance opens travels from MySQL through the API to the browser, and the API holds each file in memory while it is being sent.
- Scans of 64 MB and more fail with a database error, which the page shows as "Internal server error".
- Any file is accepted. Nothing checks the type or the size before it goes into the database.

Measured on a developer machine:

| | Default seed, 39 receipts | Ten times the data, 335 receipts |
|---|---|---|
| Receipt files | 140 MB | 945 MB |
| Database on disk | 145 MB | 961 MB |
| Full backup with `mysqldump` | 178 MB in 1.7 s | 1.2 GB in 10.8 s |
| Backup of everything except the file contents | 6 KB in 0.05 s | 20 KB in 0.05 s |

Ten people opening a 5.9 MB receipt at the same time raise the API's memory from 92 MB to 161 MB.

## Your task

Move the receipts out of the database into object storage. New uploads go to MinIO, and the receipts that exist today are moved there too. You may change the API, the frontend and the database.

Requirements:

1. Implement a file upload flow from the frontend.
2. Store uploaded files in an object storage service.
3. Save relevant file metadata in the application's database.
4. Associate uploaded files with the appropriate user or resource.
5. Implement a way to retrieve or download files.
6. Handle invalid files, upload failures, and unauthorized access.
7. Document the storage configuration and required environment variables.

Expected outcome:

- New receipts are stored in the `receipts` bucket, with their metadata in the database.
- The 39 receipts that exist today are moved to the bucket and still open. After the move, the database holds no file contents.
- Everything the team can do today still works: upload a receipt to your own claim, open every receipt you are allowed to see, and nobody else's.
- An invalid file or a failed upload ends with a clear error, not with a broken receipt.

How we work:

- Research freely: official documentation first, anything else that helps. Keep a note of what you relied on.
- When blocked, ask a focused question and include what you already tried.
- Commit in small steps so the path you took is visible.
- At the end we review the implementation together. Be ready to walk through the code, explain the trade-offs you made, and name what you would do differently with more time.

## Result

Added after the task was done; everything above is the original assignment.

New receipts are stored in the `receipts` bucket with their metadata in the database. The 39 seeded receipts have been moved there and still open, and the database holds no file contents. Invalid files, storage failures and unauthorized access end with clear errors. [README.md](README.md) explains the storage settings, the move procedure and the cleanup of orphaned objects.

### Before and after

Measured on one developer machine with the 39 seeded receipts. The "before" figures differ a little from those under "Known issues", which were measured on another machine.

| | Before | After the move |
|---|---|---|
| `receipts` table on disk | 151 MB (150,994,944 bytes) | 164 KB (163,840 bytes) |
| Full backup with `mysqldump` | 178 MB in 2.0 s | 11 KB in 0.1 s |
| Upload of a 64 MB file | 500 "Internal server error" | 400 "File too large" in 0.1 s |

### Sources


- [AWS SDK for JavaScript v3, S3 client](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/s3/): `PutObject`, `GetObject`, `HeadObject`, `DeleteObject`, `ListObjectsV2` and the client options.
- Amazon S3 [Object](https://docs.aws.amazon.com/AmazonS3/latest/API/API_Object.html) and [checking object integrity](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity.html): when an ETag is the MD5 of the content.
- Amazon S3 [HeadObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html) and [ListObjectsV2](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html): response fields and pagination.
- [MinIO](https://github.com/minio/minio): the S3-compatible server.
- [Multer](https://github.com/expressjs/multer): memory storage and the `fileSize` limit.
- [Express error handling](https://expressjs.com/en/guide/error-handling.html): handing errors to Express once a response has started.
- [Node.js 22 streams](https://nodejs.org/docs/latest-v22.x/api/stream.html): `pipeline`.
- [Sequelize v6 migrations](https://sequelize.org/docs/v6/other-topics/migrations/).
- MySQL 8.4 [OPTIMIZE TABLE](https://dev.mysql.com/doc/refman/8.4/en/optimize-table.html) and [online DDL](https://dev.mysql.com/doc/refman/8.4/en/innodb-online-ddl-operations.html): giving space back, and which column changes rebuild a table.
- File signatures: [PNG](https://www.w3.org/TR/png/), [JPEG, ITU-T T.81](https://www.w3.org/Graphics/JPEG/itu-t81.pdf), [PDF, ISO 32000-1](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf).
