# expense-claims

The expense claims app. Employees log in, create a claim for money they spent and attach the receipts. The finance team opens any claim and checks its receipts. The backend is an Express API over MySQL, the frontend a React page. Receipt files are stored in MinIO, an S3-compatible object store, and the database keeps their metadata.

## Stack

| Part | Technology | Local address |
|---|---|---|
| Frontend | React 19, Vite 8 | http://localhost:5173 |
| API | Node.js 22, Express 5 | http://localhost:4000 |
| Database | MySQL 8.4, Sequelize 6 with sequelize-cli migrations | `localhost:3310` |
| Object storage | MinIO, an S3-compatible object store | S3 API on http://localhost:9000, console on http://localhost:9001 |

Docker Compose runs MySQL and MinIO. The API and the frontend run on your machine. In development, Vite forwards every `/api` request to the API. MinIO is an object storage server that speaks the Amazon S3 API; Docker Compose creates one bucket, `receipts`, on first start. The API stores the receipt files there.

## Run it

API, from `backend/`:

```bash
cd backend
cp .env.example .env
docker compose up -d
npm install
npm run db:migrate
npm run db:seed
npm run receipts:move
npm start
```

`npm run db:seed` puts the receipts into the database, the way they were stored before; `npm run receipts:move` moves them into the bucket. [Receipt storage](#receipt-storage) explains both.

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and log in with one of the seeded accounts. The password is `password123` for all of them.

| Account | Role | Sees |
|---|---|---|
| `anna@example.com` | employee | Her own 12 claims |
| `ben@example.com` | employee | His own 12 claims |
| `clara@example.com` | finance | All claims |

The MinIO console is at http://localhost:9001; log in with `S3_ACCESS_KEY` and `S3_SECRET_KEY` from `.env`. In `backend/`, `npm run dev` restarts the API on file changes and `npm run db:reset` drops, migrates and reseeds, as long as no receipt has been moved yet ([Receipt storage](#receipt-storage) explains how to start over after the move). In `frontend/`, `npm run build` followed by `npm run preview` serves the production build on http://localhost:4173.

If port 3310, 9000 or 9001 is taken on your machine, change `DB_PORT`, `MINIO_PORT` or `MINIO_CONSOLE_PORT` in `backend/.env` before `docker compose up`.

## How the app works

- Users log in with email and password. The API returns a JWT, valid for 12 hours, which the page sends as a bearer token with every request.
- Employees see their own claims, finance sees every claim. Anyone can create a claim.
- A claim page lists its receipts: file name, type, size, who uploaded it and when. The owner of the claim uploads receipts there. Finance only views.
- An upload sends the file to the API, which checks it and stores it in the `receipts` bucket. The `receipts` table keeps the file name, type, size, uploader and the object's key.
- Opening a receipt streams it from the bucket through the API and shows it on the page: images inline, PDFs in the browser's viewer.
- A receipt can be opened by the employee who owns the claim and by finance. Nobody else.

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Database connectivity check |
| POST | `/api/auth/login` | JSON body with `email` and `password`. Returns `token` and `user` |
| GET | `/api/claims` | The caller's claims, or all claims for finance, newest first, each with its `receiptCount` |
| POST | `/api/claims` | Create a claim. JSON body with `title`, `amountCents` and `spentOn` as `YYYY-MM-DD` |
| GET | `/api/claims/:id` | One claim with its receipts, metadata only |
| POST | `/api/claims/:id/receipts` | Upload a receipt: multipart form with the file in the `file` field. PNG, JPEG or PDF, up to 50 MB. Owner of the claim only |
| GET | `/api/receipts/:id/download` | The file itself, streamed from the bucket, with `Content-Type` and `Content-Disposition` headers |

Every `/api` route except login needs an `Authorization: Bearer <token>` header.

```bash
curl -X POST http://localhost:4000/api/auth/login -H 'Content-Type: application/json' \
     -d '{"email": "anna@example.com", "password": "password123"}'
```
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": { "id": 1, "name": "Anna Adams", "email": "anna@example.com", "role": "employee" }
}
```

```bash
curl http://localhost:4000/api/claims/23 -H "Authorization: Bearer $TOKEN"
```
```json
{
  "id": 23,
  "userId": 1,
  "title": "Hotel, two nights",
  "amountCents": 35782,
  "spentOn": "2026-11-02",
  "createdAt": "2026-11-05T11:00:00.000Z",
  "employee": { "id": 1, "name": "Anna Adams" },
  "receipts": [
    {
      "id": 34,
      "claimId": 23,
      "uploadedBy": 1,
      "fileName": "receipt-2026-11-02-900.pdf",
      "contentType": "application/pdf",
      "sizeBytes": 1404,
      "storageKey": "claims/23/34.pdf",
      "createdAt": "2026-11-05T11:00:04.000Z",
      "uploader": { "id": 1, "name": "Anna Adams" }
    },
    {
      "id": 35,
      "claimId": 23,
      "uploadedBy": 1,
      "fileName": "receipt-2026-11-02-297.pdf",
      "contentType": "application/pdf",
      "sizeBytes": 1276,
      "storageKey": "claims/23/35.pdf",
      "createdAt": "2026-11-05T11:01:17.000Z",
      "uploader": { "id": 1, "name": "Anna Adams" }
    },
    {
      "id": 36,
      "claimId": 23,
      "uploadedBy": 1,
      "fileName": "IMG_5060.png",
      "contentType": "image/png",
      "sizeBytes": 6132474,
      "storageKey": "claims/23/36.png",
      "createdAt": "2026-11-05T11:02:29.000Z",
      "uploader": { "id": 1, "name": "Anna Adams" }
    }
  ]
}
```

```bash
curl -X POST http://localhost:4000/api/claims/23/receipts -H "Authorization: Bearer $TOKEN" -F 'file=@receipt.pdf'
```
```json
{
  "id": 40,
  "claimId": 23,
  "uploadedBy": 1,
  "fileName": "receipt.pdf",
  "contentType": "application/pdf",
  "sizeBytes": 1210,
  "storageKey": "claims/23/5181539f-288d-4e7b-b58b-6d6ebce2bdaa.pdf",
  "createdAt": "2026-11-09T15:08:37.000Z",
  "uploader": { "id": 1, "name": "Anna Adams" }
}
```

```bash
curl -D - -o IMG_5060.png http://localhost:4000/api/receipts/36/download -H "Authorization: Bearer $TOKEN"
```
```
HTTP/1.1 200 OK
Content-Type: image/png
Content-Disposition: inline; filename="IMG_5060.png"; filename*=UTF-8''IMG_5060.png
Content-Length: 6132474
```

Errors come back as JSON, `{"error": "...", "details": [...]}`, with status 400, 401, 403, 404, 500 or 503. For example `{"error": "Missing bearer token"}`, `{"error": "You cannot view this claim"}`, `{"error": "Only PNG, JPEG and PDF files are accepted"}` or `{"error": "Receipt storage is unavailable"}`. [Receipt storage](#receipt-storage) lists the storage errors.

## Scripts

Run them from `backend/`.

| Command | What it does |
|---|---|
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Insert test data: 3 users, `SEED_CLAIMS` claims, 24 by default, and about 1.6 receipts per claim. The receipts are generated files: photos as PNG, 3 to 6 MB each, and PDF e-receipts of about 1 KB. The data is the same on every run. Refuses on a non-empty table. Takes about 8 seconds. The receipts stay in the database until `receipts:move` runs |
| `npm run db:reset` | Drop all tables, migrate and seed again. Refuses once receipts have been moved: see [Receipt storage](#receipt-storage) |
| `SEED_CLAIMS=240 npm run db:reset` | Ten times the data: 240 claims, 335 receipts, 945 MB. Takes about a minute |
| `npm run receipts:move` | Move the receipts that are still in the database into the bucket, one at a time, each checked by size and MD5. Safe to run again |
| `npm run receipts:cleanup` | Delete objects that no receipt points to and that are older than `ORPHAN_MIN_AGE_MINUTES`. With `-- --dry-run` it only lists them |

## Environment variables

In `backend/.env`:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | HTTP port of the API |
| `JWT_SECRET` | see `.env.example` | Signs the login tokens |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | see `.env.example` | MySQL connection. Docker Compose reads the same values |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | see `.env.example` | MinIO address, bucket and credentials. Docker Compose uses the key and the secret as MinIO's root user and creates the bucket. The API and the receipt scripts use them for every bucket access |
| `ORPHAN_MIN_AGE_MINUTES` | `60` | `receipts:cleanup` only deletes unreferenced objects older than this |
| `MINIO_PORT`, `MINIO_CONSOLE_PORT` | `9000`, `9001` | Host ports of the MinIO S3 API and console |
| `SEED_CLAIMS` | `24` | How many claims `db:seed` creates |
| `SQL_LOG` | `0` | `1` prints every SQL query |

## Receipt storage

Receipt files live in the MinIO bucket `receipts`. The `receipts` table keeps each receipt's claim, uploader, file name, type, size and creation time, plus `storage_key`, the key of its object. The bucket is private: files are only read through the API, with the same ownership check as before.

### Configuration

The storage settings come from `backend/.env` only:

| Variable | Local value | Purpose |
|---|---|---|
| `S3_ENDPOINT` | `http://127.0.0.1:9000` | Address of the S3 API, MinIO's locally |
| `S3_REGION` | `us-east-1` | Region. MinIO accepts any value |
| `S3_BUCKET` | `receipts` | Bucket that holds the receipt files |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | `expenses`, `expenses123` | Credentials. Locally they are also MinIO's root user |
| `ORPHAN_MIN_AGE_MINUTES` | `60` | `receipts:cleanup` leaves younger objects alone |

`backend/src/services/storage.js` is the only code that talks to the bucket. It addresses objects path-style, as `<endpoint>/<bucket>/<key>`, which MinIO needs.

### Uploads

- PNG, JPEG and PDF files are accepted, recognised by their first bytes, never by the file name or the type the browser declares. A file may be up to 50 MB, since the largest scans are 40 MB, and its name 1 to 255 characters. Anything else gets a 400 with a message that the page shows.
- The file is stored as `claims/<claimId>/<uuid>.<ext>`, never under the name the user gave it.
- The object is written first and the row second, so a receipt only appears once its file is stored. If the row can't be written, the object is deleted again.

### Opening receipts

`GET /api/receipts/:id/download` streams the file from the bucket in chunks, so the API never holds a whole file in memory. Receipts that haven't been moved yet are still sent from the database.

### When something fails

| What happens | Result |
|---|---|
| MinIO is down | Uploads, and opening receipts that are in the bucket, answer 503 "Receipt storage is unavailable" within a second. No row is written. The cause is in the API log |
| A receipt's object is missing | Opening it answers 404 "The receipt file is missing" |
| The row can't be written after the object was stored | 500, and the object is deleted again. If that delete fails too, the API log names the object and `receipts:cleanup` removes it later |
| The API stops between storing the object and writing the row | The object stays without a row until `receipts:cleanup` removes it |

### Moving the existing receipts

1. `npm run db:migrate` adds `storage_key` and lets `data` be empty. Receipts without a key keep opening from the database. On a large table this rebuilds the table, which needs free disk space about the size of the table.
2. `npm run receipts:move` moves the receipts one at a time. Each is stored as `claims/<claimId>/<receiptId>.<ext>`. Only when the stored object has the same size and MD5 as the database copy does one update set the key and empty `data`. A mismatch stops the run and leaves that receipt in the database. The run ends with `OPTIMIZE TABLE receipts`, which gives the space back to the disk.
3. `SELECT COUNT(*) FROM receipts WHERE data IS NOT NULL` now returns 0.

The move can be interrupted and run again: receipts that already have a key are skipped, and a receipt interrupted halfway is stored again under the same key.

Once receipts have been moved, `npx sequelize-cli db:migrate:undo` and `npm run db:reset` refuse, because undoing the migration would lose the keys of receipts that exist only in the bucket. To start over locally, remove both volumes and seed again:

```bash
docker compose down -v
docker compose up -d --wait
npm run db:migrate
npm run db:seed
```

### Removing orphaned objects

`npm run receipts:cleanup` deletes objects under `claims/` that no receipt points to and that are older than `ORPHAN_MIN_AGE_MINUTES`. The age limit keeps uploads and moves that are still running safe. Start with `npm run receipts:cleanup -- --dry-run`, which only lists what it would delete. In production it should run once a day, for example from cron.

### Before and after

Measured on a developer machine with the 39 seeded receipts:

| | Before | After the move |
|---|---|---|
| `receipts` table on disk | 151 MB (150,994,944 bytes) | 164 KB (163,840 bytes) |
| Full backup with `mysqldump` | 178 MB in 2.0 s | 11 KB in 0.1 s |
| Upload of a 64 MB file | 500 "Internal server error" | 400 "File too large" in 0.1 s |

The database backup no longer contains the receipt files, so the bucket needs its own backup or replication.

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

## Known issues

These describe the app before the receipts moved to object storage. [Receipt storage](#receipt-storage) shows what changed and the numbers after the move.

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
