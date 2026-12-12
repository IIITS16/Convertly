# FileForge --- Complete Product & Engineering Build Guide

**Purpose:** This is the master specification and step-by-step
implementation guide for building FileForge with an AI coding agent such
as Google Antigravity.

**Product:** A polished web application for converting, compressing,
optimizing, previewing, and managing supported files.

**Working name:** FileForge\
**Initial goal:** A complete local MVP that runs through Docker
Compose.\
**Approach:** Build a reliable modular monolith first. Split services
only when scale genuinely requires it.

------------------------------------------------------------------------

# 0. How to use this document

1.  Create a new folder named `fileforge`.
2.  Open that folder in Google Antigravity.
3.  Save this document in the project root as `MASTER_PLAN.md`.
4.  Give the agent the **Master Agent Prompt** in Section 2.
5.  Ask it to complete one phase at a time, following Section 12.
6.  Do not move to the next phase until the current phase's acceptance
    criteria pass.
7.  Keep this file as the source of truth. If a technical decision
    changes, ask the agent to update this document and explain why.

The agent should inspect the repository before modifying it. If the
repository already contains code, preserve useful work and report
conflicts instead of blindly overwriting files.

------------------------------------------------------------------------

# 1. Product vision

FileForge should make common file operations easy:

-   Upload a supported file.
-   See which operations and output formats are genuinely supported.
-   Convert the file.
-   Compress or optimize it.
-   Preview the result where practical.
-   Compare original and output file sizes.
-   Download the result.
-   Process multiple files in a batch.
-   See job progress and clear error messages.
-   Delete temporary files automatically.

The product must never claim that an unsupported conversion is possible.
Maintain a tested conversion compatibility registry.

## 1.1 Target users

-   Students converting documents and images.
-   Professionals preparing documents and presentations.
-   Creators optimizing images, audio, and video.
-   People who need quick file operations without installing desktop
    software.

## 1.2 Product principles

1.  **Reliability over number of formats.**
2.  **Privacy by default:** temporary files are deleted according to a
    documented retention policy.
3.  **Transparent quality:** show when compression is lossy.
4.  **Honest results:** report actual input/output sizes and actual
    processing status.
5.  **Safe processing:** treat every uploaded file as untrusted.
6.  **Good UX:** clear progress, useful errors, accessible controls,
    responsive layouts.
7.  **No fake features:** every visible tool must work and have tests.

------------------------------------------------------------------------

# 2. Master Agent Prompt

Copy the prompt below into Antigravity after placing this document in
the project root.

> You are the lead software architect, senior full-stack engineer,
> file-processing engineer, QA engineer, and DevOps engineer for
> FileForge.
>
> Read `MASTER_PLAN.md` completely before doing any work. Treat it as
> the primary product specification.
>
> First inspect the repository and installed tools. Then create:
>
> -   `IMPLEMENTATION_PLAN.md` --- architecture, milestones, decisions,
>     risks.
> -   `TASKS.md` --- checklist of concrete tasks with status.
> -   `DECISIONS.md` --- important technical decisions and reasons.
> -   `.env.example` --- names and safe example values only; never put
>     real secrets in source control.
>
> Build a production-minded local MVP using the stack in this document.
> Use current stable, mutually compatible package versions and official
> documentation. Do not invent package APIs or configuration options.
>
> Work milestone by milestone. Before each milestone, state the intended
> changes. After each milestone, run the relevant formatter, linter,
> type checker, tests, and Docker health checks. Fix failures before
> continuing.
>
> Do not claim a feature works until you have executed a test that
> demonstrates it. Do not hide errors, skip tests, or replace real
> functionality with mock responses.
>
> Keep the architecture modular. Use a conversion registry so that each
> supported input/output pair is explicit. Put expensive conversion work
> in background workers. Use safe subprocess execution with argument
> arrays, timeouts, resource limits, isolated temporary directories, and
> no shell interpolation.
>
> Security requirements are mandatory: validate actual file content as
> well as extension, enforce upload limits, generate server-side
> filenames, prevent path traversal, restrict worker network access,
> isolate processing, and clean temporary files. Do not expose internal
> filesystem paths or stack traces to users.
>
> If a requirement is ambiguous, choose the safest simple implementation
> and record the assumption in `DECISIONS.md`. Ask me only when a
> decision requires credentials, paid services, or a product choice that
> cannot reasonably be inferred.
>
> Never deploy publicly, purchase services, create paid resources, or
> use real credentials without my explicit approval.
>
> Start by inspecting the repository and creating the planning
> documents. Do not implement the whole application in one giant step.

------------------------------------------------------------------------

# 3. Recommended technology stack

Use a **modular monolith with separate background worker processes**.
This is easier to build, test, and operate than prematurely creating
many microservices.

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend                Next.js, React,         Website and user
                          TypeScript              interface

  Styling                 Tailwind CSS            Responsive design
                                                  system

  UI components           Accessible component    Consistent controls
                          library, e.g. shadcn/ui 

  API                     Python, FastAPI         Uploads, jobs,
                                                  metadata, downloads

  Database                PostgreSQL              Users, jobs, file
                                                  metadata, history

  Queue and broker        Redis                   Background task queue
                                                  and short-lived state

  Worker                  Celery                  Asynchronous processing

  Object storage          SeaweedFS locally;          Original and output
                          S3-compatible object storage   files
                          in production           

  Image engine            libvips/Sharp and       Image conversion and
                          Pillow                  optimization

  PDF tools               pypdfium2 for rendering; evaluate pypdf/pikepdf/qpdf for other PDF operations                  

  Audio/video             FFmpeg and ffprobe      Media conversion and
                                                  compression

  Office documents        LibreOffice headless    Office document
                                                  conversion

  Archives                Python `zipfile`;       Archive creation and
                          optional 7-Zip          extraction

  Migrations              Alembic                 PostgreSQL schema
                                                  migrations

  API contracts           OpenAPI generated by    Frontend/backend
                          FastAPI                 integration

  Testing                 Pytest, Vitest,         Unit, integration, and
                          Playwright              browser tests

  Containers              Docker and Docker       Repeatable local
                          Compose                 environment

  Reverse proxy           Caddy or Nginx when     TLS and request routing
                          needed                  

  Observability           Structured logs;        Diagnostics and
                          optional                monitoring
                          Sentry/Prometheus later 
  -----------------------------------------------------------------------

## 3.3 Licensing gate before monetization

Before offering paid plans or distributing a hosted/commercial product, create a dependency and codec licence inventory. Review the exact versions, build flags, linked codecs, and deployment model with qualified legal advice where appropriate.

- Do not assume FFmpeg has one universal licence: obligations depend on the build configuration and enabled libraries/codecs.
- Ghostscript and PyMuPDF may involve AGPL or commercial licensing obligations. Do not include them by default without an explicit licence decision.
- Consider `pypdfium2` for PDF page rendering as a candidate with a more permissive licensing profile, but verify the exact package and bundled PDFium licence notices for the chosen version.
- Record each engine's licence, version, build options, notices required, and whether the intended use is compatible.
- Prefer permissively licensed components where functionality and quality are comparable.
- Add a CI check or generated inventory for third-party dependencies and licence notices.

This is an engineering due-diligence checklist, not legal advice. Re-check licences before each major release.

## 3.3 Licensing gate before monetization

Before offering paid plans or distributing a hosted/commercial product, create a dependency and codec licence inventory. Review exact versions, build flags, linked codecs, and deployment model.

- FFmpeg obligations depend on its build configuration and enabled libraries/codecs; there is no single universal answer.
- Ghostscript and PyMuPDF may involve AGPL or commercial licensing obligations. Do not include them by default without an explicit licence decision.
- Consider `pypdfium2` for PDF page rendering as a candidate with a more permissive licensing profile, but verify the exact package and bundled PDFium licence notices for the selected version.
- Record each engine's licence, version, build options, required notices, and whether the intended use is compatible.
- Prefer permissively licensed components where functionality and quality are comparable.
- Add a dependency/licence inventory to CI.

This is engineering due diligence, not legal advice. Re-check licences before each major release.

## 3.3 Licensing gate before monetization

Before offering paid plans, create a dependency and codec licence inventory. Review exact versions, build flags, linked codecs, and deployment model.

- FFmpeg obligations depend on build configuration and enabled libraries/codecs.
- Ghostscript and PyMuPDF may involve AGPL or commercial licensing obligations. Do not include them by default without an explicit licence decision.
- Consider `pypdfium2` for PDF page rendering, but verify the exact package and bundled PDFium licence notices for the selected version.
- Record each engine's licence, version, build options, required notices, and intended-use compatibility.
- Add a dependency/licence inventory to CI and re-check before major releases.

This is engineering due diligence, not legal advice.

## 3.1 Important architecture choice

Do not create a separate microservice for every file type in the MVP.
Create separate worker modules and queues, with the option to run them
as isolated containers. This gives clear boundaries without unnecessary
operational complexity.

## 3.2 Why use Python for the processing backend?

The Python ecosystem has mature libraries and wrappers for document
processing, media tooling, task queues, and file inspection. Next.js
remains responsible for the user experience; FastAPI owns file
operations and job orchestration.

------------------------------------------------------------------------

# 4. MVP scope and supported formats

Build the product in stages. Start with image processing, then PDF, then
office documents, then audio/video.

## 4.1 Phase 1 --- Images

Initial formats:

-   Input: JPEG/JPG, PNG, WebP.
-   Output: JPEG, PNG, WebP.
-   Optional after tests: AVIF, only if the installed codec build
    supports it.

Operations:

-   Convert format.
-   Resize by dimensions or percentage.
-   Compress with a quality slider for lossy formats.
-   Preserve transparency when the selected output supports it.
-   Strip metadata by default, with an explicit option to preserve safe
    metadata.
-   Batch convert.
-   Show actual before/after size and percentage change.

Do not promise that every image can be reduced in size. PNG
optimization, for example, may not produce a smaller result for every
source.

## 4.2 Phase 2 --- PDF

Operations:

-   Merge PDFs.
-   Split by page ranges.
-   Extract selected pages.
-   Rotate pages.
-   Reorder pages.
-   Render PDF pages to PNG/JPEG.
-   Create PDF from supported images.
-   Optimize PDF using safe, tested settings.

PDF compression can reduce quality if embedded images are downsampled or
recompressed. Make the selected compression mode clear.

Do not implement password removal or access-control bypass. For
password-protected files, require an authorized password where the
operation legitimately supports it.

## 4.3 Phase 3 --- Office and text documents

Initial operations, subject to integration tests:

-   DOCX to PDF using LibreOffice.
-   PPTX to PDF using LibreOffice.
-   XLSX to PDF using LibreOffice.
-   TXT to PDF.
-   Markdown to HTML/PDF if a safe renderer is configured.

Do not claim perfect fidelity. Office rendering can differ across fonts,
operating systems, and software versions. Test representative documents.

## 4.4 Phase 4 --- Audio and video

Initial formats:

-   Audio: MP3, WAV, AAC, FLAC where supported by the installed FFmpeg
    build.
-   Video: MP4 (H.264/AAC baseline), WebM where supported.

Operations:

-   Convert supported audio formats.
-   Extract audio from video.
-   Convert supported video formats.
-   Resize video resolution.
-   Set bitrate or quality presets.
-   Show duration, resolution, codec, and output size.

Use ffprobe to inspect media. Do not accept arbitrary FFmpeg command
strings from users.

## 4.5 Conversion compatibility registry

Create a registry in the backend that defines:

-   Input formats.
-   Output formats.
-   Operation name.
-   Engine.
-   Allowed options and ranges.
-   Whether conversion is lossy.
-   Whether preview is available.
-   Maximum input size.
-   Whether the operation is enabled.

The API and frontend must derive available choices from this registry.
Never show a conversion option that the backend cannot perform.

------------------------------------------------------------------------

# 5. User experience and pages

Build a premium, calm, modern interface. Avoid clutter and excessive
gradients. The application must work on desktop and mobile.

## 5.1 Pages

### Landing page `/`

-   Product name and clear value proposition.
-   Main upload/drop zone.
-   Searchable tool categories.
-   Popular tools.
-   Short explanation of privacy and temporary storage.
-   FAQ and footer.

### Tool page `/tools/[tool]`

-   Tool title and concise explanation.
-   Drag-and-drop upload.
-   File picker.
-   Format/operation selector.
-   Relevant settings.
-   Start button.
-   Progress state.
-   Result preview and download.

### Job page `/jobs/[jobId]`

-   Job status.
-   Progress percentage where available.
-   Current processing stage.
-   Error explanation if failed.
-   Download link when completed.
-   Expiration time.

### Dashboard `/dashboard`

-   Recent jobs.
-   File details.
-   Status and timestamps.
-   Download while available.
-   Delete history entry.

### Settings `/settings`

-   User preferences.
-   Account settings if authentication is implemented.
-   Privacy and retention explanation.

## 5.2 Upload interaction

Support:

-   Drag and drop.
-   Browse files.
-   Multiple file selection where the operation supports it.
-   Upload progress.
-   Clear maximum file size.
-   Clear supported format list.
-   Cancel upload.
-   Accessible keyboard interaction.

Never trust the browser's MIME type or filename as proof of the actual
file type.

## 5.3 Result display

Show:

-   Original filename (escaped as text).
-   Detected input type.
-   Output format.
-   Original size.
-   Output size.
-   Actual size difference.
-   Percentage saved, or percentage increase if the output is larger.
-   Processing duration.
-   Download action.
-   Preview where safe and supported.

If the output is larger, say so honestly. Do not report a negative size
as a successful saving.

------------------------------------------------------------------------

# 6. System architecture and job lifecycle

## 6.1 High-level flow

1.  Browser requests an upload session or uploads to the API.
2.  API checks the signed anonymous session, rate limits, and enforces the operation-specific size limit.
3.  API stores the file in a private quarantine area (or issues a short-lived, narrowly scoped direct-upload URL for large uploads).
4.  API performs only cheap checks: byte-size limit and a minimal file-signature check. It must not parse or deeply inspect uploaded content.
5.  API creates a database file/job record owned by the anonymous session.
6.  API enqueues a task in Redis through Celery.
7.  Worker obtains the task and processes it in an isolated temporary
    directory.
8.  Worker stores the output in private object storage.
9.  Worker updates job status and output metadata in PostgreSQL.
10. Frontend polls the job endpoint or uses Server-Sent Events.
11. User downloads the output through a short-lived authorized URL or
    API endpoint.
12. Cleanup task deletes expired input/output objects and temporary
    directories.

## 6.2 Job states

Use a strict state machine:

-   `UPLOADING`
-   `QUEUED`
-   `VALIDATING`
-   `PROCESSING`
-   `FINALIZING`
-   `COMPLETED`
-   `FAILED`
-   `CANCELLED`
-   `EXPIRED`

Document legal transitions and prevent invalid transitions in the
backend.

## 6.3 Progress

Do not invent progress percentages. If an engine provides progress, use
it. Otherwise show honest stages such as "Validating", "Converting", and
"Finalizing" rather than fake precise percentages.

------------------------------------------------------------------------

# 7. Database design

Use PostgreSQL with Alembic migrations. Every job and file must have an owner from the first upload, including anonymous visitors.

Suggested initial tables:

## 7.1 `users`

-   `id` UUID primary key.
-   `email` unique, nullable for anonymous-only MVP if appropriate.
-   `password_hash` only if password authentication is implemented.
-   `created_at`.
-   `updated_at`.

Do not store plaintext passwords. Prefer a well-maintained
authentication provider or secure password hashing library if accounts
are added.

## 7.1A `anonymous_sessions` (required from v1)

- `id` UUID primary key.
- `token_hash` unique; store a hash of the random session token, not the raw token.
- `created_at`.
- `expires_at`.
- `revoked_at` nullable.

On first visit, create a cryptographically random anonymous session token and set it in a signed, HttpOnly, Secure-in-production, SameSite=Lax or Strict cookie. Store only a hash server-side. Associate every uploaded file and job with this session (or an authenticated user later). Check ownership on every read, status, cancel, delete, and download request. Never rely on an unguessable job ID as authorization.

Protect cookie-authenticated state-changing endpoints against CSRF using strict Origin checks and an appropriate CSRF strategy. Rotate/revoke sessions when needed. Anonymous sessions are the v1 ownership model; account login can be added later without redesigning ownership.


## 7.2 `files`

-   `id` UUID primary key.
-   `owner_id` nullable foreign key.
-   `storage_key` private object key.
-   `original_filename` sanitized display name.
-   `detected_mime_type`.
-   `extension`.
-   `size_bytes`.
-   `checksum_sha256`.
-   `created_at`.
-   `expires_at`.

Do not use user filenames as storage paths.

## 7.3 `jobs`

-   `id` UUID primary key.
-   `owner_id` nullable foreign key.
-   `input_file_id` foreign key.
-   `operation`.
-   `input_format`.
-   `output_format`.
-   `options_json` validated against a schema.
-   `status`.
-   `progress_stage`.
-   `progress_percent` nullable.
-   `error_code` safe public code.
-   `created_at`.
-   `started_at`.
-   `completed_at`.
-   `expires_at`.

## 7.4 `job_outputs`

-   `id` UUID primary key.
-   `job_id` foreign key.
-   `storage_key`.
-   `filename`.
-   `mime_type`.
-   `size_bytes`.
-   `checksum_sha256`.
-   `created_at`.
-   `expires_at`.

## 7.5 `job_events` (optional for MVP)

-   `id`.
-   `job_id`.
-   `event_type`.
-   `message`.
-   `created_at`.

Avoid storing unnecessary personal data. Add indexes for job lookup,
owner lookup, status, and expiration.

------------------------------------------------------------------------

# 8. API design

Use versioned routes under `/api/v1`.

Suggested endpoints:

  Method   Endpoint                       Purpose
  -------- ------------------------------ ----------------------------------
  GET      `/health/live`                 Process liveness
  GET      `/health/ready`                Dependency readiness
  GET      `/api/v1/capabilities`         Supported operations and formats
  POST     `/api/v1/uploads`              Create/upload a file
  GET      `/api/v1/uploads/{id}`         File metadata
  POST     `/api/v1/jobs`                 Create processing job
  GET      `/api/v1/jobs/{id}`            Job status
  GET      `/api/v1/jobs/{id}/events`     Optional SSE updates
  GET      `/api/v1/jobs/{id}/download`   Authorized output download
  DELETE   `/api/v1/jobs/{id}`            Cancel/delete where allowed

The agent must define exact request/response schemas and document them
in OpenAPI.

## 8.1 API rules

-   Validate all request bodies.
-   Enforce upload and output limits.
-   Use UUIDs or unguessable identifiers.
-   Authorize every job/file access.
-   Avoid exposing storage keys.
-   Return stable error codes and safe messages.
-   Use correct HTTP status codes.
-   Add rate limiting.
-   Add idempotency protection for job creation where appropriate.
-   Keep API documentation current.

------------------------------------------------------------------------

# 9. File-processing implementation rules

## 9.1 Shared processing interface

Each processing engine should implement a common internal interface,
conceptually:

-   `can_process(input_metadata, operation, output_format)`
-   `validate_options(options)`
-   `process(input_path, output_path, options, progress_callback)`
-   `inspect_output(output_path)`
-   `cleanup(work_directory)`

Use typed models for operation options. Do not pass arbitrary
command-line arguments from API requests.

## 9.2 Safe subprocess execution

When invoking FFmpeg, LibreOffice, Ghostscript, or other executables:

-   Use subprocess argument arrays, not shell command strings.
-   Set strict timeouts.
-   Set CPU, memory, process-count, and disk quotas at container level.
-   Use a unique temporary directory for each job.
-   Use server-generated paths.
-   Restrict worker filesystem access.
-   Disable worker network access unless a documented requirement
    exists.
-   Capture logs internally, redact sensitive details, and expose only
    safe error messages.
-   Kill child processes when a job is cancelled or times out.

## 9.3 Image processing

-   Decode and re-encode using trusted libraries.
-   Limit pixel dimensions and total pixel count to reduce
    decompression-bomb risk.
-   Apply orientation correctly.
-   Preserve transparency only when supported by the output format.
-   Validate quality and dimension ranges.
-   Avoid loading unbounded files entirely into memory.
-   Test animated images separately; do not silently discard animation.

## 9.4 PDF processing

-   Validate PDFs before processing.
-   Set page-count and resource limits.
-   Avoid executing embedded scripts or launching external actions.
-   Keep the original unchanged.
-   Validate the output opens and has expected pages.
-   Test text, fonts, images, rotation, and page ordering.

## 9.5 Media processing

-   Inspect using ffprobe.
-   Use fixed, server-defined codec profiles.
-   Validate duration, resolution, stream count, and file size.
-   Limit processing time and output size.
-   Handle missing codecs with clear errors.
-   Test audio/video synchronization and output playback.

## 9.6 Office documents

-   Run LibreOffice in a dedicated restricted worker/container.
-   Use a unique temporary user profile per job.
-   Disable macros and external network access.
-   Apply time, memory, and disk limits.
-   Validate output existence and readability.
-   Test representative documents with tables, images, fonts, and
    multiple pages.

------------------------------------------------------------------------

# 10. Security, privacy, and reliability

Security is part of the product, not a later optional feature.

## 10.1 Upload security checklist

-   Allowlist supported formats and operations.
-   Check extension, MIME type, and file signature.
-   Generate random server-side object names.
-   Enforce separate operation-specific upload limits (for example, images 20 MB, PDFs 50 MB, video 500 MB initially; tune after measurement). Do not use one universal cap.
-   Enforce maximum decompressed archive size if archive extraction is
    added.
-   Reject path traversal and malformed filenames.
-   Store uploads outside the public web root.
-   Never execute uploaded files.
-   Consider malware scanning before public launch.
-   Rate-limit anonymous uploads.
-   Apply per-user storage and job quotas if accounts exist.

## 10.2 Worker isolation

Workers process untrusted content. Run them as non-root, with:

-   Read-only root filesystem where feasible.
-   Dedicated writable temporary volume.
-   No Docker socket access.
-   No host filesystem mounts except narrowly scoped volumes.
-   No outbound network by default.
-   CPU, RAM, PID, disk, and execution-time limits.
-   Separate credentials with minimum permissions.
-   Regularly updated processing tools.

## 10.3 Privacy

Choose and document a retention policy. Suggested initial policy:

-   Anonymous uploads and outputs: delete after a short, clearly
    disclosed period, such as one hour after completion.
-   Failed job files: delete promptly after diagnostic metadata is
    recorded.
-   User history: retain metadata only as long as needed; allow
    deletion.
-   Temporary processing directories: clean after every job and through
    a periodic sweeper.

The retention period must be configurable and the UI must state the
actual policy. Do not claim "files are immediately deleted" unless that
is demonstrably true.

## 10.4 Reliability

-   Retry only transient failures.
-   Avoid duplicate processing using idempotency/job locking.
-   Use database transactions for state changes.
-   Make cleanup safe to repeat.
-   Handle worker crashes and orphaned jobs.
-   Add health checks.
-   Back up production databases and define restore procedures before
    launch.

------------------------------------------------------------------------

# 11. Repository structure

Use a structure similar to this. The agent may adjust it if it records a
good reason.

``` text
fileforge/
├── MASTER_PLAN.md
├── IMPLEMENTATION_PLAN.md
├── TASKS.md
├── DECISIONS.md
├── README.md
├── .env.example
├── .gitignore
├── docker-compose.yml
│
├── frontend/
│   ├── app/
│   ├── components/
│   ├── features/
│   ├── hooks/
│   ├── lib/
│   ├── public/
│   ├── tests/
│   ├── package.json
│   └── Dockerfile
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── db/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── storage/
│   │   ├── tasks/
│   │   └── processing/
│   │       ├── registry.py
│   │       ├── images/
│   │       ├── pdf/
│   │       ├── office/
│   │       └── media/
│   ├── migrations/
│   ├── tests/
│   ├── pyproject.toml
│   └── Dockerfile
│
├── workers/
│   ├── Dockerfile
│   └── entrypoint.sh
│
├── infrastructure/
│   ├── docker/
│   ├── scripts/
│   └── monitoring/
│
└── docs/
    ├── API.md
    ├── SECURITY.md
    ├── OPERATIONS.md
    └── SUPPORTED_FORMATS.md
```

------------------------------------------------------------------------

# 12. Phased implementation plan

Complete each phase, run its checks, and report results before
proceeding.

## Phase 0 --- Environment and planning

Tasks:

-   Inspect OS, Git, Docker, Docker Compose, Python, and Node versions.
-   Check available disk space and memory.
-   Create repository structure.
-   Create planning documents.
-   Choose compatible dependency versions.
-   Create `.env.example` and `.gitignore`.
-   Document how to start and stop the project.

Acceptance criteria:

-   The architecture and decisions are documented.
-   No secrets are committed.
-   The local machine prerequisites are known.
-   A clean Git repository exists.

## Phase 1 --- Docker infrastructure

Create services for:

-   PostgreSQL.
-   Redis.
-   SeaweedFS.
-   FastAPI.
-   Celery worker.
-   Next.js frontend.

Requirements:

-   Health checks.
-   Persistent development volumes for database and object storage.
-   Internal service networking.
-   Environment-variable configuration.
-   Non-root application containers where feasible.
-   No public exposure of database or Redis ports by default.
-   A documented local SeaweedFS setup, S3 gateway configuration, private bucket/collection setup, and cleanup behavior.

Acceptance criteria:

-   `docker compose config` succeeds.
-   `docker compose up --build` starts the services.
-   Health checks become healthy.
-   Frontend can reach the API.
-   API and workers can reach only the required internal dependencies; workers have no outbound internet access.
-   No credentials are hardcoded into source files.

## Phase 2 --- Backend foundation

Implement:

-   FastAPI application factory.
-   Versioned API router.
-   Configuration management.
-   PostgreSQL connection.
-   Alembic migrations.
-   SQLAlchemy models.
-   Structured logging.
-   Health and readiness endpoints.
-   Standard error response format.
-   OpenAPI documentation.

Acceptance criteria:

-   Migrations apply to a fresh database.
-   API health and readiness work.
-   Database connection failures are reported safely.
-   Backend unit tests pass.

## Phase 3 --- Frontend foundation

Implement:

-   Next.js with TypeScript.
-   Responsive design system.
-   Landing page.
-   Tool directory.
-   Upload component.
-   Job progress component.
-   Result/download component.
-   Error and empty states.
-   API client generated or typed from the backend contract.

Acceptance criteria:

-   Pages render on desktop and mobile.
-   Upload controls are keyboard accessible.
-   Loading, error, and success states are implemented.
-   No fake conversion result is displayed.

## Phase 4 --- Upload, anonymous ownership, and storage

Implement:

-   Upload endpoint.
-   Upload size limits.
-   Content-type and file-signature validation.
-   Private SeaweedFS bucket.
-   Server-generated storage keys.
-   File metadata and checksum.
-   Temporary-file handling.
-   Cancellation and cleanup behavior.

Acceptance criteria:

-   Valid supported sample files upload.
-   Unsupported and oversized files are rejected.
-   Original filenames cannot control storage paths.
-   Stored objects are private.
-   File metadata is persisted.
-   Tests cover malformed and misleading file extensions.

## Phase 5 --- Job queue and status

Implement:

-   Celery worker configuration.
-   Redis broker.
-   Job database model and state machine.
-   Job creation endpoint.
-   Status endpoint.
-   Cancellation where safely supported.
-   Retry policy for transient failures.
-   Worker crash recovery/orphan handling.

Acceptance criteria:

-   A submitted job enters the queue.
-   Worker receives and processes a test task.
-   Job state transitions are valid.
-   Frontend displays real backend status.
-   Duplicate submissions are handled safely.

## Phase 6 --- Image Studio

Implement:

-   JPEG, PNG, and WebP detection.
-   Conversion between supported pairs.
-   Resize.
-   Quality-based compression.
-   Transparency handling.
-   Batch image processing.
-   Output validation.
-   Before/after size comparison.

Acceptance criteria:

-   Convert test images between all advertised pairs.
-   Verify outputs can be opened.
-   Test transparent PNG behavior.
-   Test malformed and very large images.
-   Compare dimensions and file sizes correctly.
-   UI reflects actual output, including when output is larger.

## Phase 7 --- PDF Studio

Implement:

-   Merge.
-   Split by page range.
-   Extract pages.
-   Rotate.
-   Reorder.
-   PDF page rendering to images.
-   Images to PDF.
-   Safe optimization profiles.

Acceptance criteria:

-   Test one-page and multi-page PDFs.
-   Verify page counts and order.
-   Verify generated output opens.
-   Test malformed and encrypted PDFs.
-   Do not silently bypass access restrictions.

## Phase 8 --- Office documents

Implement tested conversions using LibreOffice:

-   DOCX to PDF.
-   PPTX to PDF.
-   XLSX to PDF.
-   TXT to PDF.

Acceptance criteria:

-   Representative documents render.
-   Output is validated.
-   Timeouts and failed conversions are handled.
-   Macros and external network access are disabled in workers.
-   Unsupported operations are not advertised.

## Phase 9 --- Audio and video

Implement tested FFmpeg profiles:

-   Audio conversion.
-   Video conversion.
-   Audio extraction.
-   Resolution changes.
-   Quality/bitrate presets.
-   Media metadata display.

Acceptance criteria:

-   Outputs play in standard players.
-   Audio/video duration and streams are checked.
-   Resource limits and timeouts are enforced.
-   Missing codecs produce useful errors.
-   Large and malformed media tests are included.

## Phase 10 --- Batch, history, and user accounts

Implement only after v1 anonymous workflows are reliable:

-   Batch job grouping.
-   ZIP download of completed outputs.
-   Optional account authentication.
-   User job history.
-   Ownership checks.
-   Usage limits.
-   Deletion controls.

Acceptance criteria:

-   Users cannot access another user's files or jobs.
-   Partial batch failures are represented accurately.
-   ZIP generation is bounded by size and time limits.
-   Account and session security are tested.

## Phase 11 --- Security verification and hardening

Core security controls must already exist in Phases 4 and 5. This phase verifies, tests, and tightens them; it must not be the first time security is implemented.

Implement:

-   Rate limiting.
-   Per-file and per-user quotas.
-   Worker isolation.
-   Dependency scanning.
-   Security headers.
-   CSRF protection where applicable.
-   Safe CORS policy.
-   Log redaction.
-   Retention cleanup.
-   Backup and restore documentation.
-   End-to-end tests.

Acceptance criteria:

-   Security checklist in `docs/SECURITY.md` is completed.
-   No known critical vulnerabilities remain unaddressed.
-   Cleanup tests pass.
-   Authorization tests pass.
-   Failure scenarios are tested.

## Phase 12 --- Deployment preparation

Prepare, but do not deploy without approval:

-   Production Docker configuration.
-   Reverse proxy and TLS configuration.
-   Production database settings.
-   Object storage configuration.
-   Secret management plan.
-   Logging and monitoring.
-   Backup plan.
-   Resource sizing estimate.
-   Domain and deployment instructions.

Acceptance criteria:

-   Production configuration is separate from development.
-   No development passwords or debug mode remain.
-   Deployment and rollback steps are documented.
-   A human has reviewed security and cost implications.

------------------------------------------------------------------------

# 13. Testing strategy

Testing is required throughout development, not only at the end.

## 13.1 Unit tests

Test:

-   Format detection.
-   Compatibility registry.
-   Option validation.
-   Size calculations.
-   Filename sanitization.
-   Job state transitions.
-   Retention/expiry calculations.
-   Error mapping.

## 13.2 Integration tests

Test:

-   PostgreSQL persistence.
-   Redis/Celery task delivery.
-   SeaweedFS upload/download.
-   Worker processing.
-   API job lifecycle.
-   Cleanup tasks.

## 13.3 End-to-end tests

Use Playwright to test:

1.  Open landing page.
2.  Select a supported image.
3.  Upload it.
4.  Choose an output format.
5.  Start conversion.
6.  Wait for actual job completion.
7.  Preview or inspect the result.
8.  Download the result.
9.  Verify downloaded file type and readability.
10. Confirm history and cleanup behavior.

## 13.4 Test fixture library

Create a controlled set of small test fixtures:

-   JPEG photograph.
-   PNG with transparency.
-   WebP image.
-   Multi-page PDF.
-   DOCX with text, table, and image.
-   PPTX with multiple slides.
-   XLSX with multiple sheets.
-   Short audio file.
-   Short video with audio.

Use legally distributable fixtures or generate your own. Do not commit
huge or copyrighted sample media.

## 13.5 Definition of done

A feature is done only when:

-   It is implemented.
-   It is exposed in the UI and API where appropriate.
-   It has validation and error handling.
-   It has automated tests.
-   It has been tested with real sample files.
-   It is documented.
-   It is safe under the defined resource limits.

------------------------------------------------------------------------

# 14. Local development instructions

The agent should produce exact commands for the user's operating system
in `README.md`.

Expected workflow, subject to the generated configuration:

``` bash
# Clone or open the repository, then copy environment template
cp .env.example .env

# Build and start local services
docker compose up --build -d

# Inspect service status
docker compose ps

# Follow logs
docker compose logs -f

# Stop services
docker compose down
```

On Windows PowerShell, use:

``` powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose ps
docker compose logs -f
docker compose down
```

Do not delete persistent volumes when stopping the project.
`docker compose down -v` can erase local database and object-storage
data. Use it only when intentionally resetting development data.

The agent must document the actual frontend URL, API URL, API docs URL,
and SeaweedFS console URL after configuration. Do not assume default ports
if the generated configuration uses different ones.

------------------------------------------------------------------------

# 15. Environment variables

Create `.env.example` with placeholders, for example:

``` dotenv
APP_ENV=development
APP_SECRET_KEY=replace-with-local-random-secret

POSTGRES_DB=fileforge
POSTGRES_USER=fileforge
POSTGRES_PASSWORD=replace-me
DATABASE_URL=postgresql+psycopg://fileforge:replace-me@postgres:5432/fileforge

REDIS_URL=redis://redis:6379/0
CELERY_BROKER_URL=redis://redis:6379/1
CELERY_RESULT_BACKEND=redis://redis:6379/2

S3_ENDPOINT_URL=http://minio:9000
S3_ACCESS_KEY=replace-me
S3_SECRET_KEY=replace-me
S3_BUCKET=fileforge-private
S3_REGION=us-east-1

MAX_IMAGE_UPLOAD_BYTES=20971520
MAX_PDF_UPLOAD_BYTES=52428800
MAX_VIDEO_UPLOAD_BYTES=524288000
MAX_UPLOAD_BYTES=52428800
MAX_IMAGE_UPLOAD_BYTES=20971520
MAX_PDF_UPLOAD_BYTES=52428800
MAX_VIDEO_UPLOAD_BYTES=524288000
JOB_TIMEOUT_SECONDS=600
FILE_RETENTION_SECONDS=3600

NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

The agent must ensure the frontend does not receive database, Redis, or
object-storage secrets. Use separate development credentials and never
commit the real `.env` file.

------------------------------------------------------------------------

# 16. Operational requirements

Document:

-   How to start and stop services.
-   How to inspect logs.
-   How to run migrations.
-   How to run tests.
-   How to reset local development data.
-   How to back up and restore PostgreSQL.
-   How to inspect SeaweedFS objects.
-   How to retry or investigate failed jobs.
-   How cleanup works.
-   How to update conversion engines safely.

Add a periodic cleanup task for expired objects and stale temporary
directories. Make cleanup idempotent and observable.

------------------------------------------------------------------------

# 17. Performance and scaling principles

Do not optimize prematurely. Establish measurements first.

-   Stream large uploads rather than reading entire files into
    application memory.
-   Use object storage for file contents, not PostgreSQL blobs.
-   Run conversion work outside API request handlers.
-   Limit concurrent jobs per worker.
-   Use separate worker queues for CPU-heavy image/PDF jobs and media
    jobs if measurements justify it.
-   Use bounded temporary storage.
-   Avoid keeping completed outputs forever.
-   Add metrics for queue wait time, processing duration, failure rate,
    and output size.
-   Scale workers horizontally only after observing resource usage.

A 2 GB video is not automatically supported just because the application
uses FFmpeg. Set realistic upload, duration, memory, disk, and
processing limits based on the deployment environment.

------------------------------------------------------------------------

# 18. Product analytics and success criteria

Track privacy-conscious operational metrics:

-   Upload success rate.
-   Conversion success rate by operation.
-   Median and 95th-percentile processing time.
-   Queue wait time.
-   Failure reason categories.
-   Average size reduction by operation.
-   Storage used and cleanup success.
-   User return rate only if analytics and consent policy justify it.

Do not store file contents or sensitive filenames in analytics events.

------------------------------------------------------------------------

# 19. Future features --- not part of the first MVP

Only consider these after the core application is stable:

-   OCR for scanned PDFs.
-   Advanced PDF editing.
-   Image background removal.
-   Watermarking.
-   Video trimming and thumbnail extraction.
-   Archive extraction and conversion.
-   Cloud-drive integrations.
-   Desktop application.
-   API keys for developers.
-   Paid plans and usage quotas.
-   AI-assisted document summaries.

AI is not required for core file conversion. Use deterministic
processing engines for conversion and compression. Add AI only where it
creates a clear user benefit.

------------------------------------------------------------------------

# 20. Antigravity execution workflow

Use these prompts one at a time.

## Prompt A --- Planning only

> Read `MASTER_PLAN.md`. Inspect the repository and local development
> environment. Create `IMPLEMENTATION_PLAN.md`, `TASKS.md`, and
> `DECISIONS.md`. Identify missing prerequisites and risks. Do not
> implement application features yet. Present the proposed architecture
> and wait for my review.

## Prompt B --- Infrastructure

> Implement Phase 1 from `MASTER_PLAN.md`. Configure Docker Compose for
> PostgreSQL, Redis, SeaweedFS (S3 gateway), FastAPI, Celery worker, and Next.js. Add
> health checks, private networking, persistent development volumes,
> environment templates, and documentation. Run `docker compose config`,
> build, start, and verify health. Do not continue to the next phase.

## Prompt C --- Backend foundation

> Implement Phase 2. Create the FastAPI foundation, PostgreSQL
> integration, SQLAlchemy models, Alembic migrations, health endpoints,
> logging, and tests. Run migrations against a fresh database and run
> all backend checks.

## Prompt D --- Frontend foundation

> Implement Phase 3. Create a polished, responsive Next.js application
> with landing page, tool directory, upload UI, job status, and result
> components. Use typed API contracts. Do not show fake processing
> results. Run lint, type checks, and browser tests.

## Prompt E --- Upload and jobs

> Implement Phases 4 and 5. Add secure uploads, private object storage,
> database job lifecycle, Celery queue, real worker execution, status
> endpoints, and frontend progress. Test valid, invalid, oversized,
> duplicate, and failed jobs.

## Prompt F --- Image Studio

> Implement Phase 6. Add real image conversion, resizing, compression,
> batch processing, output inspection, and size comparison. Use actual
> image fixtures. Test transparency, malformed files, large dimensions,
> and all advertised format pairs.

## Prompt G --- PDF Studio

> Implement Phase 7. Add the specified PDF operations using appropriate
> libraries. Validate output documents and page order. Test encrypted
> and malformed files and enforce resource limits.

## Prompt H --- Office documents

> Implement Phase 8 using an isolated LibreOffice worker. Add the
> supported office-to-PDF conversions, validation, timeouts, and tests
> with representative documents.

## Prompt I --- Audio and video

> Implement Phase 9 using FFmpeg and ffprobe. Use fixed, validated
> conversion profiles, resource limits, real progress where available,
> output inspection, and media playback tests.

## Prompt J --- Production hardening

> Implement Phases 10 and 11 as appropriate to the current product
> scope. Review authentication, authorization, upload security, worker
> isolation, rate limiting, retention, logging, dependency security, and
> end-to-end tests. Produce a security review with remaining risks. Do
> not deploy.

## Prompt K --- Release preparation

> Implement Phase 12. Prepare production configuration, deployment
> instructions, backup/restore steps, monitoring, cost assumptions, and
> rollback documentation. Do not create paid resources or deploy
> publicly without my explicit approval.

------------------------------------------------------------------------

# 21. Rules for working with the AI agent

-   Do not ask the agent to build all phases in one prompt.
-   Review its plan before infrastructure changes.
-   Review dependency and Docker changes.
-   Keep Git commits at completed milestones.
-   Never paste production credentials into chat or commit them.
-   Ask the agent to explain unfamiliar commands before approving
    destructive operations.
-   Never approve commands that delete volumes or project files without
    understanding their effect.
-   Do not expose SeaweedFS, PostgreSQL, or Redis publicly.
-   Test downloaded files independently, not only the UI success
    message.
-   Ask the agent to report exactly which tests ran and their results.
-   If the agent cannot verify something, it must say so.

## Suggested Git milestones

``` text
chore: initialize project and engineering docs
chore: add local Docker infrastructure
feat: add FastAPI and database foundation
feat: add Next.js application shell
feat: add secure uploads and private storage
feat: add asynchronous job processing
feat: add image conversion and compression
feat: add PDF tools
feat: add office document conversion
feat: add audio and video conversion
test: add end-to-end and security tests
docs: add local and production operations guide
```

------------------------------------------------------------------------

# 22. Final acceptance checklist

FileForge MVP is ready for a controlled release only when the following
are true:

-   [ ] Fresh setup works from documented instructions.
-   [ ] Docker Compose starts all required services.
-   [ ] PostgreSQL migrations work from an empty database.
-   [ ] Redis and Celery process real jobs.
-   [ ] SeaweedFS stores files privately.
-   [ ] Frontend communicates with the real backend.
-   [ ] Supported formats are driven by the backend registry.
-   [ ] Image conversion and compression work on real files.
-   [ ] PDF operations advertised in the UI work on real files.
-   [ ] Office and media features are only advertised after their tests
    pass.
-   [ ] Batch jobs report partial failures accurately.
-   [ ] Users cannot access files belonging to other users.
-   [ ] Upload validation and resource limits are enforced.
-   [ ] Workers are isolated and run with least privilege.
-   [ ] Temporary files and expired objects are cleaned up.
-   [ ] Errors are useful without leaking internal details.
-   [ ] Automated unit, integration, and end-to-end tests pass.
-   [ ] Security and operational documentation is complete.
-   [ ] Backup, restore, and rollback procedures are documented.
-   [ ] A human has reviewed the release configuration.

------------------------------------------------------------------------

# 23. First action --- start here

Do these steps now:

1.  Install Git and Docker Desktop.
2.  Install Google Antigravity.
3.  Create an empty folder called `fileforge`.
4.  Save this document as `MASTER_PLAN.md` inside it.
5.  Open the folder in Antigravity.
6.  Paste **Prompt A --- Planning only** from Section 20.
7.  Review the generated architecture and plan.
8.  Once satisfied, ask it to execute Prompt B.

**Do not start with all converters.** First get the infrastructure, API,
database, queue, storage, and frontend communicating reliably. Then
build the Image Studio as the first complete end-to-end feature.

**Definition of success:** A user can upload a real image, select a
supported output format, submit a background job, see its actual status,
preview/download a valid output, and have temporary files cleaned up ---
all running locally through Docker Compose.


---

# 24. Review amendments — authoritative v1 decisions

This section incorporates the engineering review dated **12 December 2026**. If an earlier section conflicts with this section, this section takes precedence. The implementation plan and task checklist must be updated to match it before coding begins.

## 24.1 Storage: SeaweedFS, not MinIO

- Use **SeaweedFS** for local development, configured through its S3-compatible gateway.
- Keep a storage adapter/interface so the application can later use another S3-compatible provider without changing processing logic.
- Do not add MinIO to Docker Compose, documentation, environment variables, or prompts.
- Document SeaweedFS services, private bucket/collection setup, credentials, health checks, and cleanup.
- Verify the selected SeaweedFS release and S3 API compatibility during Phase 0/1.

## 24.2 V1 scope is deliberately smaller

V1 includes only:
- Image upload, conversion, resize, and compression for tested formats.
- Basic PDF merge.
- Basic PDF split/page extraction.
- Images-to-PDF.

V1 does **not** include:
- User accounts or password authentication.
- Full user dashboard/history.
- Office document conversion.
- Audio or video conversion.
- Advanced PDF editing or OCR.

Keep these later features out of the main navigation until implemented and tested. The conversion registry must expose only the v1 operations that actually work.

## 24.3 Anonymous ownership from the first upload

Anonymous ownership is mandatory in Phase 4; it is not postponed until account support.

- Create a cryptographically random anonymous session token on first visit.
- Set it in a signed `HttpOnly` cookie, `Secure` in production, with `SameSite=Lax` or stricter as appropriate.
- Store only a hash of the token in PostgreSQL.
- Associate every file and job with that anonymous session.
- Check ownership on every file metadata, job status, cancel, delete, preview, and download endpoint.
- An unguessable UUID is not an authorization mechanism.
- Protect cookie-authenticated state-changing requests against CSRF using strict Origin validation and an appropriate CSRF control.
- Add expiry, revocation, and session rotation behavior.
- When accounts are added later, use a common owner abstraction for anonymous sessions and authenticated users.

## 24.4 API performs only cheap upload checks

The API may:
- Enforce request and file byte-size limits.
- Check a small file-signature/header allowlist.
- Generate storage keys and create upload/job records.
- Issue short-lived, single-object, size-bounded signed upload URLs when direct-to-storage upload is used.

The API must **not** decode images, parse PDFs, inspect media streams, extract archives, or perform deep document inspection. Deep inspection happens inside the isolated worker after the file has been placed in quarantine.

For large uploads, prefer direct upload to private SeaweedFS through a short-lived signed URL. The URL must be scoped to one generated object key, one method, a short expiry, and an enforced size/checksum policy where supported. The API must verify the resulting object metadata before queueing work.

## 24.5 Concrete worker isolation and network design

Use separate Docker networks:
- An ingress/application network for the reverse proxy and API.
- An internal data/worker network for PostgreSQL, Redis, SeaweedFS, and workers.

The worker must reach only the internal services required to fetch inputs, receive jobs, and store outputs. It must have no internet route and no public port. Do not attach processing workers to a general-purpose internet-connected network.

The worker supervisor may need narrowly scoped credentials to communicate with Redis and object storage. However, **do not pass those credentials into FFmpeg, LibreOffice, PDF tools, image decoders, or other processing subprocesses**. Launch each processing subprocess with a minimal sanitized environment, a dedicated working directory, and no network access. Do not mount the Docker socket or host home directory into workers.

Document the actual Docker network topology and verify the no-egress property with a test from inside the worker container. Do not assume that naming a network `internal` is sufficient without checking the effective Compose configuration.

## 24.6 Security moves into Phases 4 and 5

The following controls must exist before v1 is considered functional:
- Anonymous session ownership and authorization.
- Per-session and per-IP rate limits.
- Separate file-size limits for images and PDFs.
- Worker CPU, memory, PID, disk, decoded-pixel/page-count, and timeout limits.
- Private storage and short-lived download access.
- Expiration and cleanup of uploads, outputs, and temporary directories.
- Worker network isolation.
- Safe subprocess invocation and sanitized child-process environment.

Phase 11 is a security verification and hardening phase. It must test and tighten controls already implemented; it must not be the first phase where they are introduced.

Use independent configurable limits, not a single universal upload cap. Initial development defaults may be:
- Images: 20 MB.
- PDFs: 50 MB.
- Video, only if added in a later phase: 500 MB.

These are starting values, not promises. Also enforce decoded image pixel limits, PDF page limits, processing duration, temporary disk usage, and output size.

## 24.7 CI and dependency lockfiles in Phase 0

Before feature development:
- Commit the Python dependency lockfile (for example, `uv.lock` if using uv).
- Commit the Node package-manager lockfile.
- Add GitHub Actions for formatting, linting, type checking, unit tests, and Docker Compose configuration/build checks.
- Run CI on pushes and pull requests.
- Pin or constrain tool versions and update them deliberately.

## 24.8 Celery delivery and worker-loss behavior

For long-running tasks, explicitly evaluate and configure:
- `task_acks_late=True`.
- `task_reject_on_worker_lost=True`.
- `worker_prefetch_multiplier=1`.

Confirm exact semantics for the selected Celery and Redis versions. Late acknowledgement can cause redelivery, so all tasks must be idempotent. Use a database-backed job state machine and unique output keys/attempt identifiers to prevent duplicate or corrupt results.

Required test: start a real conversion job, forcibly kill the worker during processing, and verify that the job is safely redelivered or reaches a documented terminal failure. Confirm that no partial output is exposed as completed and no duplicate result is created.

## 24.9 Polling first; SSE only if justified

Start with ordinary job-status polling using a modest interval and backoff. Add Server-Sent Events only if measured UX or scale needs justify the extra complexity. Never fabricate precise progress; use stage labels when the engine cannot provide reliable progress.

## 24.10 Licensing review before monetization

Create and maintain a licence inventory for every direct and transitive dependency, processing engine, and enabled codec:
- Record package/tool version, licence, build flags, linked libraries/codecs, required notices, and intended distribution/deployment model.
- FFmpeg obligations depend on the exact build configuration and enabled components.
- Ghostscript and PyMuPDF can create AGPL or commercial licensing considerations; do not select them without a documented decision.
- `pypdfium2` is a candidate for PDF page rendering with a more permissive licensing profile, but verify the exact package, bundled PDFium notices, and version-specific terms.
- Prefer permissively licensed alternatives when quality and functionality are suitable.
- Run a licence inventory/check in CI and review it before commercial launch.

This is a technical due-diligence checklist, not legal advice. Obtain qualified legal review before monetization or redistribution.

## 24.11 V1 differentiators to prioritize

After the core image workflow works, prioritize:
1. Target-size compression (for example, aim for an image under 200 KB and clearly report if the target cannot be reached).
2. Photo and signature presets with editable dimensions and target size.
3. Before/after comparison slider.
4. Paste image from clipboard.
5. A visible “Delete my files now” action that confirms success only after deletion is verified.
6. HEIC-to-JPG only after codec support and licensing have been checked.

Saved processing chains and in-browser image processing are future enhancements.

## 24.12 Revised implementation order

1. Phase 0: planning, environment checks, lockfiles, GitHub Actions CI, dependency/licence inventory.
2. Phase 1: Docker Compose with PostgreSQL, Redis, SeaweedFS, API, worker, and frontend; verify network isolation.
3. Phase 2: backend foundation, migrations, job state machine, owner abstraction.
4. Phase 3: frontend shell and upload/job/result experience.
5. Phase 4: anonymous sessions, authorization, private storage, size/signature-only API checks, signed direct uploads if needed, rate limits, quotas, and cleanup.
6. Phase 5: Celery processing, worker sandbox, resource limits, idempotency, retries, and worker-kill recovery test.
7. Phase 6: complete image studio end-to-end, including target-size compression and real output validation.
8. Phase 7: only PDF merge, split/page extraction, and images-to-PDF for v1.
9. Phase 11: security verification and hardening.
10. Phase 12: deployment preparation. Do not deploy publicly or create paid resources without explicit approval.

Office, audio/video, account, dashboard, and advanced features remain deferred until v1 usage and operational measurements justify them.
