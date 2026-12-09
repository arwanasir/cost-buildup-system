# Free hosting: Vercel + Render + Supabase

| Part | Host | Notes |
|---|---|---|
| Frontend (static site) | Vercel | `apps/frontend`, config in `apps/frontend/vercel.json` |
| Backend API | Render (Docker web service) | blueprint `render.yaml` at the repo root |
| Database + file storage | Supabase | Postgres and S3-compatible Storage |
| Email | Brevo (SMTP) | free tier, optional until you need emails |

Do the steps in this order: Supabase, Render, Vercel, then connect them.

## 1. Supabase (database and files)
1. Create a project. Choose the region closest to your users and note the database password.
2. **Database connection string:** Connect > *Session pooler* (not "Direct connection": Render's free plan has no IPv6, and the direct host is IPv6 only). It looks like `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`. Put the real password in. Do not add `?sslmode=`.
3. **CA certificate:** this repository includes Supabase's public root certificate as `apps/docker/supabase-root-ca-2021.crt`. Open it in a text editor; you will paste its whole text (including the BEGIN and END lines) into Render as `DATABASE_SSL_CA`. (The Supabase dashboard also offers it under Database settings > SSL Configuration, but menus change.)
4. **File storage:** Storage > create a **private** bucket named `costbuildup-documents`. Then Storage > S3 Connection: note the endpoint and region, and create an access key (key id + secret).

## 2. Render (backend)
1. New > Blueprint, pick the repository. Render reads `render.yaml`.
2. Fill the variables it asks for:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase session pooler string |
| `DATABASE_SSL_CA` | the certificate text from step 1.3 |
| `FRONTEND_URL` | the Vercel address (set after step 3, then redeploy) |
| `SEED_ADMIN_EMAIL` | your admin email |
| `MINIO_ENDPOINT` and `MINIO_PUBLIC_ENDPOINT` | the Supabase S3 endpoint (both the same) |
| `MINIO_REGION` | the Supabase S3 region |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | the S3 access key id / secret |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | from Brevo (SMTP & API > SMTP keys). `SMTP_FROM` must be a sender you verified there |
| `ERP_BASE_URL`, `ERP_API_KEY` | leave empty to run standalone |

3. Deploy. Every start runs the migrations and the seed, then the API. Open the service's **Logs**: the first start prints the first administrator's one-time password. Copy it then; it is shown once and must be changed at first login.
4. Check `https://<service>.onrender.com/api/v1/health` returns `status: ok`.

## 3. Vercel (frontend)
1. New Project, pick the repository, set **Root Directory** to `apps/frontend`.
2. Environment variable: `VITE_API_URL` = `https://<service>.onrender.com/api/v1`
3. Deploy. Put the resulting address into Render's `FRONTEND_URL` and redeploy the backend.
4. Sign in with the admin email and the one-time password, set a new password, upload a document and download it again.

## 4. Keep the database awake
Supabase's free database pauses after about a week without activity. The workflow `.github/workflows/keep-alive.yml` calls the health endpoint daily (it runs a database query). Enable it: repository Settings > Secrets and variables > Actions > Variables > add `API_HEALTH_URL` with the health address from step 2.4.

If the project is paused anyway, click **Restore project** in the Supabase dashboard; nothing is lost.

## Free-tier limits to be aware of
- Render's free service sleeps after 15 minutes without traffic; the first request afterwards takes about a minute. The keep-alive job also wakes it once a day.
- Free tiers carry no uptime guarantee, and the 6-hourly backups, WAL archiving and recovery targets of the SRS (section 5.5) only exist on the bundled Postgres stack (`docker-compose.prod.yml`) or a paid managed database. This setup is for demonstration and pilots.
- Scheduled background jobs (such as ERP sync) only run while the service is awake.
