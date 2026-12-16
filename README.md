# PMI Solutions · HR & Payroll Management System

Production-ready React + TypeScript + Vite + Supabase HR & Payroll Management System expanded from the original `HR Payslip Calculator.html`.

## Key Features

- **Preserved Payslip Calculator**: Exact integer-paise calculation engine, Hamilton remainder distribution, Indian currency amount-in-words, live PMI Solutions letterhead preview, print support, `.docx` Word slip generation, and Supabase persistence.
- **Dashboard**: Live workforce KPIs, monthly payroll totals, department-wise net payroll chart, monthly trend, recent employees, and recent payslip activity.
- **Employee Management**: Server-side paginated directory with search, department/status filters, column sorting, create/edit modals, and Employee Profile pages with salary revision history.
- **Salary Structures**: Configurable 100% earnings split and percentage/fixed deduction templates.
- **Payroll Processing & Payslip Management**: Batch monthly payroll runs, server-side paginated payslip search/filtering, status tracking, preview modal, and `.docx` downloads.
- **Resumable Bulk Employee Upload**:
  - Supports `.xlsx`, `.xls`, and `.csv` with downloadable sample Excel template.
  - Non-blocking Web Worker parsing & validation.
  - Chunked staging upload (`upload_sessions`, `upload_chunks`, `upload_staging_records`, `upload_errors`) with IndexedDB persistence for interruption recovery.
  - Idempotent chunk retries with exponential backoff and `AbortController` cancellation.
  - Atomic PostgreSQL RPC (`finalize_bulk_upload_session`) that inserts valid records into `employees` in a single transaction only after 100% of chunks are staged.
- **Reports & Settings**: Formula-injection-safe Excel/CSV exports, company settings, department management, and Role-Based Access Control (`super_admin`, `hr_admin`, `payroll_manager`, `hr_executive`, `viewer`).

## Setup Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and set your Supabase project credentials:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

3. **Run Supabase SQL Migrations**:
   Execute the migration files in order in your Supabase SQL Editor:
   - `supabase/migrations/001_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_bulk_upload_rpc.sql`
   - `supabase/migrations/004_seed_defaults.sql`

4. **Start local development**:
   ```bash
   npm run dev
   ```

## Deployment (Vercel / Netlify)

- `vercel.json` is preconfigured for SPA routing.
- Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in your hosting provider's environment variables.
- Add your production URL to Supabase **Authentication -> URL Configuration -> Redirect URLs**.
- Build command: `npm run build` | Output directory: `dist`.

