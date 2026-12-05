# CodeBench Performance & Navigation Speed Improvements (`FASTER.MD`)

This document explains the four non-breaking optimizations applied to make CodeBench page loads and navigation noticeably faster and smoother without altering any authentication rules, exam timer/submission integrity, API contracts, or database schema.

---

## 1. Enabled Next.js Client Router Cache (`next.config.ts`)

**What changed:**
Added `staleTimes: { dynamic: 20 }` under `experimental` in `next.config.ts`.

**Why:**
In Next.js 15/16, the client-side Router Cache defaults `staleTimes.dynamic` to `0` seconds. Even when navigating via `<Link>`, Next.js discarded the cached RSC payload immediately and re-queried PostgreSQL on every tab switch (`/recruiter` ↔ `/recruiter/assessments` ↔ `/admin` ↔ `/settings` ↔ `/practice`).

With `staleTimes.dynamic: 20`:
- Recently visited dynamic pages stay in browser memory for **20 seconds**, making back-and-forth navigation instant (`0ms` server/DB wait).
- **Safe for mutations & exams:** Every mutation still calls `router.refresh()` (which bypasses the cache immediately), and live exam attempts, validation polling, and grading polls fetch directly from `/api/...` with `cache: "no-store"`.

---

## 2. Replaced Full-Reload `<a>` Tags with Prefetched `<Link>` (`components/recruiter-v2/dashboard.tsx`)

**What changed:**
Converted the 4 KPI tile links on `/recruiter` from `motion.a` to `motion.create(Link)`.

**Why:**
Plain `<a href="...">` tags trigger a full browser document reload, wiping JavaScript memory, CSS state, and the Next.js Client Router Cache on every click. Using Next.js `<Link>` enables:
- Automatic viewport/hover prefetching of `/recruiter/assessments`.
- Instant client-side transitions without tearing down the React tree.

---

## 3. Added Instant Route Skeletons (`loading.tsx`)

**What changed:**
Added `RouteSkeleton` (`components/candidate-v2/route-skeleton.tsx` + `route-skeleton.module.css`) and wired it into:
- `app/recruiter/loading.tsx`
- `app/admin/loading.tsx`
- `app/candidate/loading.tsx`

**Why:**
Previously, there were `0` `loading.tsx` files in `app/`. When a user clicked a navigation link, the UI appeared frozen until all server-side auth and PostgreSQL queries finished. Now, Next.js streams an instant theme-matched skeleton (`<16ms`) while server data loads.

---

## 4. Eliminated 100-Row Over-Fetching on Assessment Overview (`lib/server/authoring.ts` & `app/recruiter/assessments/overview/[assessmentId]/page.tsx`)

**What changed:**
Added `getAssessmentOverview(user, assessmentId)` using `db.assessment.findFirst(...)` with the exact same organization/ownership scope rules as `listAssessments(user)`.

**Why:**
Previously, `/recruiter/assessments/overview/[assessmentId]` called `listAssessments(user)`—fetching up to **100 assessments**, up to 10 versions each, and `_count` aggregations—only to `.find()` a single assessment in JavaScript. Querying only the requested `assessmentId` cuts database work and payload size by ~99% on overview page loads.

---

## Note on Local Dev vs Production Speed

Running `npm run dev` (`next dev`) compiles routes and CSS modules on demand on first visit (1–4s overhead per route). For true production responsiveness locally, run:

```bash
npm run build
npm run start
```
