---

## ACTION PLANS (Copy/Paste Ready)

### **PROJECT 1: AMANUENSIS**
```
# Amanuensis - Ship-Ready Action Plan
## Status: READY TO SHIP (Priority 1)
## Effort: 15 hours over 2-3 weeks

### PHASE 1: DEPLOY TEMPLATE COMPILER (Week 1)
**Goal**: Get template compilation service running in production

- [ ] Remove any placeholder/demo data from README
- [ ] Verify Stalwart mail server configuration is production-safe
- [ ] Document exact environment variables needed (STALWART_ADMIN_PASSWORD, MAIL_FROM_DOMAIN, etc.)
- [ ] Run full test suite: `bun run validate` (should show 80+ tests passing)
- [ ] Create deployment guide (Docker Compose, Kubernetes, or standalone)
- [ ] Deploy to staging environment and send 1 test email end-to-end

**Deliverable**: Email template compiler service deployed and tested

---

### PHASE 2: BUILD CAMPAIGN PIPELINE (Weeks 2-3)

**Goal**: Add campaign management features to existing compiler

- [ ] Add `subscribers` table schema (SQL migrations)
- [ ] Create authenticated API endpoints:
  - POST /campaigns (create campaign)
  - GET /campaigns/:id (fetch campaign details)
  - POST /campaigns/:id/send (dispatch emails)
  - GET /webhooks/delivery-status (track delivery)
- [ ] Implement idempotency keys (prevent duplicate sends)
- [ ] Add bounce/complaint handling from Stalwart
- [ ] Add opt-out enforcement (unsubscribe list)
- [ ] Write integration tests for 1-100 subscriber sends

**Deliverable**: Complete campaign pipeline end-to-end

---

### PHASE 3: DOCUMENTATION & LAUNCH

**Goal**: Make it easy for other developers to use

- [ ] Update README with real API examples (not just template compilation)
- [ ] Create postman collection or OpenAPI spec
- [ ] Write deployment playbook
- [ ] Create "first 15 minutes" quickstart guide
- [ ] Record 2-minute demo video (optional but great for marketing)

**Deliverable**: Amanuensis is shippable and documented

---

### WHO CAN DO THIS?

- Claude: Can write Phase 1 deployment guide + Phase 2 API endpoints
- Devin: Can do full implementation end-to-end
- You: Need to test with real Stalwart instance

**Est. Timeline**: 2-3 weeks to production

```

---

### **PROJECT 2: CARDCAST**
```

# CardCast - Harden & Ship Action Plan

## Status: DEPLOYED BUT NEEDS HARDENING (Priority 2)

## Effort: 20 hours over 2-3 weeks

## Critical Issues: SSRF risks, artifact hygiene, documentation drift

### PHASE 1: SECURITY HARDENING (Days 1-5)

**Goal**: Fix SSRF, URL validation, image handling risks

- [ ] Add URL validation before fetching:
  - Reject `localhost`, `127.0.0.1`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` (private ranges)
  - Block `file://` and `data://` schemes
  - Validate redirect chains (max 3 redirects)
  - Add URL size limit (max 2MB)
- [ ] Image validation:
  - Check Content-Type (only allow image/jpeg, image/png, image/webp)
  - Validate image dimensions (max 4000x4000)
  - Add decompression bomb protection (max 50MB decompressed)
  - Verify MIME type matches file content
- [ ] Add rate limiting per user (10 requests/minute)
- [ ] Add timeout (5 second max)
- [ ] Write security tests for SSRF scenarios

**Deliverable**: SSRF vulnerability closed, image fetching hardened

---

### PHASE 2: ARTIFACT CLEANUP (Days 6-7)

**Goal**: Remove build outputs, stale configs

- [ ] Delete:
  - `dist/`, `build/`, `.next/` directories
  - `coverage/` files
  - `.env.example` (keep only `.env.example.safe` with fake values)
  - Duplicate/backup configs
- [ ] Clean up `package.json` scripts (remove dead scripts)
- [ ] Update `.gitignore` to prevent artifacts in future

**Deliverable**: Clean source tree only

---

### PHASE 3: DOCUMENTATION UPDATE (Days 8-10)

**Goal**: Sync README with actual code

- [ ] Update README:
  - Change "Next.js 14" to "Next.js 16"
  - Update React version
  - Document exact service dependencies:
    - Vercel KV (rate limiting)
    - Microlink API (OG fetching)
    - Bluesky API (posting)
    - Cloudflare (optional CDN)
  - Document failure modes (what happens if Microlink is down?)
  - Add security considerations section
- [ ] Update package.json descriptions
- [ ] Create ARCHITECTURE.md explaining extension + backend split

**Deliverable**: Documentation matches code

---

### PHASE 4: TEST & VERIFY (Days 11-15)

**Goal**: Confirm everything still works

- [ ] Run full test suite: `npm test` (should pass)
- [ ] Run E2E tests: `npm run test:e2e` (1 clean run, no flakes)
- [ ] Manual test:
  - Create a Bluesky card from 3 real URLs
  - Verify images load correctly
  - Test with slow/broken URLs (should handle gracefully)
- [ ] Security audit checklist:
  - No secrets in source ✓
  - CORS properly restricted ✓
  - Rate limiting working ✓
  - Error messages don't leak info ✓

**Deliverable**: Hardened, tested CardCast v1.0

---

### WHO CAN DO THIS?

- Claude: Phases 1-3 (security, cleanup, docs)
- Devin: Full end-to-end (all phases)
- You: Final manual testing + Bluesky verification

**Est. Timeline**: 2-3 weeks to production release

```

---

### **PROJECT 3: FUN WITH PHONICS**
```

# Fun With Phonics - Production Hardening Action Plan

## Status: PHASE 4 (85% COMPLETE) - NEAR PRODUCTION

## Effort: 25 hours over 3-4 weeks

## CRITICAL: Remove demo credentials before ANY deployment

### PHASE 1: SECURITY (Remove Demo Credentials) - DAYS 1-2

**Goal**: Delete all development auth from codebase

- [ ] Find and remove ALL demo credentials:
  - Grep for "password" (search all files)
  - Find hardcoded login accounts
  - Remove seed data with shared passwords
  - Delete development API keys
  - Check SQLite seed scripts
- [ ] Create `.env.example` with ONLY placeholder values:
  ```
  DATABASE_URL=sqlite:./app.db
  JWT_SECRET=change-this-in-production
  ```
- [ ] Update README section "⚠️ SECURITY": "Development credentials removed. See DEPLOYMENT.md for production setup"

**Deliverable**: Zero demo credentials in codebase

---

### PHASE 2: BACKEND AUTHENTICATION (Days 3-7)

**Goal**: Move from fixtures to real server-owned accounts

- [ ] Replace hard-coded dashboard data with real API calls:
  - GET /api/admin/stats (learner count, lessons completed)
  - GET /api/admin/learners (paginated list)
  - GET /api/learners/:id/progress (individual student)
- [ ] Implement real teacher/admin authentication:
  - POST /auth/login (username + password, NOT hardcoded)
  - POST /auth/logout
  - GET /auth/me (current user)
  - Add JWT token expiry
- [ ] Move learner progress from localStorage to database:
  - POST /api/learner/progress/:lessonId
  - GET /api/learner/progress
  - Add version/sync conflict handling
- [ ] Create migration script to convert old localStorage → server

**Deliverable**: Teacher auth + learner data lives on server

---

### PHASE 3: TESTING & ACCESSIBILITY (Days 8-12)

**Goal**: Verify learning flows work, audit accessibility

- [ ] Add E2E tests with Playwright:
  - Test: Teacher login → view learner list → view learner progress
  - Test: Learner completes lesson → data saved to server
  - Test: Audio playback on desktop + mobile
  - Test: Keyboard navigation through all screens
- [ ] Run WCAG 2.1 AA audit (axe-core):
  - Color contrast ✓
  - Focus indicators ✓
  - Screen reader text ✓
  - Alternative text for images ✓
- [ ] Test audio on iOS Safari (critical for education market):
  - MP3 playback ✓
  - Text-to-speech fallback ✓
  - Mobile initialization ✓

**Deliverable**: 15+ E2E tests passing, accessibility audit passed

---

### PHASE 4: DOCUMENTATION & DEPLOYMENT (Days 13-18)

**Goal**: Make it deployable by schools

- [ ] Create DEPLOYMENT.md:
  - Self-hosted option (SQLite instructions)
  - Cloud option (Vercel + managed DB)
  - Backup/recovery procedures
  - Rollback procedures
- [ ] Create ADMIN.md:
  - How to create teacher accounts
  - How to add new learners
  - How to monitor progress
  - How to export reports for parents
- [ ] Create CURRICULUM.md:
  - Phonics scope & sequence (lessons 1-6)
  - Future roadmap (lessons 7-20)
  - How to add new lessons
- [ ] Update main README:
  - Remove "Phase 4-5 maturity" language
  - Add "Ready for pilot deployment"
  - Remove future work from main section (move to ROADMAP.md)

**Deliverable**: School-ready documentation

---

### PHASE 5: PILOT LAUNCH (Weeks 4+)

**Goal**: Deploy to 1-2 schools

- [ ] Choose 1 pilot school
- [ ] Deploy to staging + get teacher feedback
- [ ] Fix any reported issues
- [ ] Deploy to production
- [ ] Monitor for 2 weeks

**Deliverable**: Running in real school(s)

---

### WHO CAN DO THIS?

- **Phase 1 (Security)**: You (critical, only you know what demo data exists)
- **Phase 2 (Backend)**: Claude or Devin (backend implementation)
- **Phase 3 (Testing)**: Claude (E2E tests) + You (audio testing on iOS)
- **Phase 4 (Docs)**: Claude (templates) + You (domain knowledge)
- **Phase 5 (Pilot)**: You

**Est. Timeline**: 3-4 weeks to pilot-ready

**CRITICAL PATH**: Remove demo credentials in day 1, then everything else can happen in parallel

```

---

### **PROJECT 4: SHAKEGUARD**
```

# ShakeGuard - Safety Beta Action Plan

## Status: 145 TESTS, READY FOR BETA

## Effort: 20 hours over 3-4 weeks

## Focus: Real-device testing, privacy review, documentation

### PHASE 1: DOCUMENTATION (Days 1-3)

**Goal**: Root-level README explaining what this is

- [ ] Create root README.md:

  ```
  # ShakeGuard — Accessibility + Safety Mobile App

  When you shake your device, ShakeGuard helps you:
  - Open a quick help flow
  - Activate accessibility features
  - Connect to guarded apps/contacts

  Built with React Native. Focus: accessibility first.

  ## What it CAN do:
  - Detect device shaking
  - Trigger emergency flows
  - Support keyboard navigation
  - Work with screen readers
  - Provide haptic feedback

  ## What it CANNOT do:
  - Guarantee emergency response (not 911 replacement)
  - Work without internet (unless offline mode enabled)
  - Guarantee false-positive prevention

  ## Privacy
  - No analytics on safety events
  - See PRIVACY.md
  ```

- [ ] Create PRIVACY.md:
  - What data is collected (shake events, accessibility settings)
  - What data is NOT collected (location, mic, camera without permission)
  - PostHog/Sentry data retention (should be 30 days max for safety users)
- [ ] Create SAFETY.md:
  - Known limitations
  - False positive rates (from testing)
  - Device compatibility matrix (iOS versions, Android versions)

**Deliverable**: Clear documentation of what it is/isn't

---

### PHASE 2: REAL-DEVICE TESTING (Days 4-10)

**Goal**: Prove it works on real phones

- [ ] iOS (iPhone 12+):
  - Install via TestFlight
  - Test: Shake detection accuracy
  - Test: Audio/haptic feedback
  - Test: Screen reader (VoiceOver)
  - Test: Keyboard navigation
  - Measure: False positive rate over 100 test shakes
- [ ] Android (Pixel 6+):
  - Build debug APK
  - Test: Shake detection accuracy
  - Test: TalkBack (screen reader)
  - Test: Keyboard navigation
  - Test: Haptics
  - Measure: False positive rate over 100 test shakes
- [ ] Document results in TEST_RESULTS.md:
  - Device OS versions tested
  - False positive rate %
  - Known issues
  - Recommended minimum phone

**Deliverable**: TEST_RESULTS.md with real-device evidence

---

### PHASE 3: PRIVACY AUDIT (Days 11-13)

**Goal**: Verify safety user data is protected

- [ ] Review Sentry configuration:
  - Disable collection of shake events
  - Disable collection of emergency flow details
  - Set data retention to 7 days max
- [ ] Review PostHog configuration:
  - Same: disable safety event tracking
  - Only track feature discovery (what user turned on), not usage
- [ ] Update Privacy Policy:
  - Clear: "We do not track emergency events"
  - Clear: "Data deleted after 7 days"
  - Clear: "No location/camera/mic without permission"
- [ ] Get reviewed by:
  - Accessibility advocate (optional but good)
  - Privacy lawyer (if you plan to distribute broadly)

**Deliverable**: PRIVACY.md approved + Sentry/PostHog configured safely

---

### PHASE 4: BETA LAUNCH (Days 14-20)

**Goal**: Release as "Safety Beta" to test users

- [ ] Create TestFlight invite link (iOS)
- [ ] Create Google Play internal testing (Android)
- [ ] Write release notes:

  ```
  ShakeGuard v1.0 - Safety Beta

  This is a beta release. We're testing:
  - Shake detection accuracy
  - Accessibility features
  - Integration with other apps

  Known limitations:
  - [List from testing]

  Please report issues here: [GitHub]
  ```

- [ ] Recruit 10-20 testers from:
  - Accessibility community
  - Disability advocates
  - Accessibility engineers
- [ ] Monitor for 2-4 weeks
- [ ] Fix critical bugs
- [ ] Release v1.0 to App Store/Play Store

**Deliverable**: ShakeGuard beta in hands of real users

---

### WHO CAN DO THIS?

- **Phase 1**: Claude (documentation templates)
- **Phase 2**: You + 1 tester (device testing requires physical phones)
- **Phase 3**: Claude (privacy audit template) + You (decisions)
- **Phase 4**: You (community outreach)

**Est. Timeline**: 3-4 weeks to beta launch

**Most Important**: Phases 1-2 (clear docs + real-device proof)

```

---

### **PROJECT 5: ENTERPRISE-ELYSIA RESTRUCTURE**
```

# Enterprise-Elysia - Modular Restructuring Plan

## Status: OVERSCHOPED (needs restructuring)

## Effort: 20 hours

## Goal: Split from monolith → modular platform

### THE PROBLEM

Currently: 200+ files trying to be "everything a frontend engineer needs"

- Framework detection ✓
- AI middleware ✓
- Mail ✓
- Dashboard 🧪
- Voice commands 🧪
- Honeypot 🧪
- Observability ✓

Result: Unmaintainable, marketing over-promises, hard to test.

### THE SOLUTION

Create: 1 production core + modular opt-ins

---

### PHASE 1: SPLIT INTO MODULES (Week 1-2)

**Goal**: Restructure folders to separate concerns

```
synapse-core/                    ← NEW: core production server
├── src/
│   ├── server.ts               (Elysia HTTP server)
│   ├── middleware/
│   │   ├── auth.ts             (JWT + API key auth)
│   │   ├── logging.ts
│   │   ├── health.ts
│   │   └── errors.ts           (Result type error handling)
│   ├── routes/
│   │   ├── health.ts
│   │   ├── status.ts
│   │   └── admin.ts (basic admin, not dashboard)
│   └── observability/          (Prometheus, OpenTelemetry only)
└── package.json (minimal deps)

synapse-modules/                 ← EXPERIMENTAL: opt-in features
├── framework-detection/
│   ├── 3-tier detector
│   ├── route generator
│   └── schema generator
├── ai-middleware/              (6 AI services)
├── dashboard/                  (UI admin panel)
├── voice/                      (voice commands)
└── honeypot/                   (integration with Nietzschean)

amanuensis/                      ← MOVE email here (already solid)
├── (move from enterprise-elysia/src/services/mail)
```

**Actions**:

- [ ] Create new folder structure
- [ ] Move core files to `synapse-core/src`
- [ ] Move experimental to `synapse-modules/`
- [ ] Move email to `amanuensis/` (separate repo)
- [ ] Update all imports

**Deliverable**: Modular folder structure

---

### PHASE 2: UPDATE README (Week 2)

**Goal**: Clear messaging about what's what

Replace "110% production-ready everything" with:

```
# Synapse Server

Backend platform for frontend engineers.

## Core (Production)
- HTTP server + auth + observability
- Zero external dependencies (Redis, DB optional)
- ~200 LOC, easy to understand

## Modules (Experimental)
- Framework detection (auto-generate routes)
- AI middleware (optional security features)
- Dashboard (admin UI)
- Voice control (experimental)
- Honeypot (security integration)

**Choose your own adventure**: Use core only, or add modules.
```

- [ ] Remove "110% production-ready" claim
- [ ] Add matrix:
  - Feature | Status | Production? | Docs
- [ ] Document optional dependencies clearly
- [ ] Add "getting started with just core" guide

**Deliverable**: Honest README

---

### PHASE 3: SPLIT TESTS (Week 2-3)

**Goal**: Test each module independently

Move from monolithic test suite → module-specific tests:

```
synapse-core/tests/
├── auth.test.ts
├── health.test.ts
└── observability.test.ts

synapse-modules/framework-detection/tests/
├── dependency-detection.test.ts
├── structure-detection.test.ts
└── route-generation.test.ts
```

- [ ] Run core tests: `bun test tests/unit` (should be ~100 tests, all passing)
- [ ] Run module tests: `cd synapse-modules/framework-detection && bun test`
- [ ] Add CI matrix:
  ```
  test-core:
    runs-on: ubuntu-latest
  test-framework-detection:
    runs-on: ubuntu-latest
  test-ai-middleware:
    runs-on: ubuntu-latest
  ```

**Deliverable**: Modular test suites, CI matrix

---

### PHASE 4: DOCUMENTATION (Week 3)

**Goal**: Make each module independently understandable

Create per-module docs:

```
synapse-modules/framework-detection/README.md
└─ What it does
   How to use it
   What it currently detects
   Known limitations
   Examples
   Tests passing

synapse-modules/ai-middleware/README.md
└─ 6 AI services explained
   How to disable each
   Performance impact
   Configuration
   Examples
```

- [ ] Write README for each module
- [ ] Add ARCHITECTURE.md at root explaining module boundaries
- [ ] Add migration guide (if someone has old Enterprise-Elysia code)

**Deliverable**: Module-level documentation

---

### PHASE 5: OPTIONAL - SPLIT REPOS

**Goal**: Separate concerns into own repos (optional)

If you want full separation:

- `synapse-core` (main repo)
- `amanuensis` (email, separate)
- `synapse-modules/` as monorepo reference or separate repos

This is optional. Can stay as one repo with clear module boundaries.

**Deliverable**: Decision made + implemented

---

### WHO CAN DO THIS?

- Claude: Phases 1-2 (restructuring, docs)
- Devin: Full end-to-end (all phases)
- You: Validation that everything still works

**Est. Timeline**: 1-2 weeks to split complete

**Most Important**: Phase 2 (fix messaging) so you stop promising "everything"

```

---

### **QUICK PLANS FOR REMAINING PROJECTS**

**NIETZSCHEAN** (Keep as tool, clean up docs):
- Write project-specific README (not just upstream HellPot docs)
- Add tests for routing/config
- Verify licensing for Nietzsche text
- Document resource limits
- **Est. 5 hours**

**CSS-ONLY PAYWALL** (Repurpose as reference):
- Write blog post: "CSS Paywalls: What Works and What Doesn't"
- Archive active development
- Keep as educational reference
- **Est. 3 hours**

**PRIVACY-MASK & DAZZLE** (Archive with postmortems):
- Write 500-word postmortem each (what we learned)
- Document lessons learned
- Archive repos with README pointing to postmortem
- **Est. 4 hours total**

---

## SHOULD YOU BUILD A PORTFOLIO SITE?

**SHORT ANSWER: YES, absolutely.**

**WHY:**
- You have 15+ projects across multiple domains (backend, frontend, education, mobile, security, accessibility)
- Plus 2 published books
- This is a portfolio worth showcasing
- You didn't make much money, but you built A LOT
- Portfolio site costs ~0$ and takes ~6-8 hours

**WHAT TO INCLUDE:**
1. **Landing page** ("Che' Holloway — Backend Engineer, Writer, Accessibility Advocate")
2. **Project grid** (cards with:)
   - Project name + 1-line description
   - Tech stack (TypeScript, Rust, etc.)
   - Status (🚀 Production / 🧪 Beta / 📚 Reference / 🗂️ Archived)
   - Link to GitHub + live demo (if exists)
   - 2-3 sentence "why I built this"

3. **Featured projects** (deep dives):
   - Amanuensis (email infrastructure)
   - CardCast (Bluesky extension)
   - ShakeGuard (accessibility mobile app)
   - Fun With Phonics (education)

4. **Books section** (link to both)

5. **Blog** (optional but great):
   - "CSS Paywalls: What Works and What Doesn't"
   - Postmortems on failed projects
   - Technical deep dives

**TECH RECOMMENDATION:**
- **Option A** (Easiest): Use a static site generator (Astro, 11ty, Next.js static)
  - Deploy to Vercel or Netlify (free tier)
  - Takes 4-6 hours
  - Looks professional

- **Option B** (Medium): Next.js + Tailwind
  - Full control, looks great
  - Takes 6-8 hours
  - Deploy to Vercel (free)

- **Option C** (Simple): GitHub Pages + jekyll
  - Free tier, easy
  - Takes 3-4 hours
  - Looks basic but works

**MY RECOMMENDATION**:
Go with **Option A (Astro)** or **Option B (Next.js)**. Both are fast, look professional, and you can showcase your work immediately.

**WHAT IT SAYS ABOUT YOU**:
- Professional: "I ship things and show my work"
- Humble: Includes archived projects with lessons learned
- Diverse: Backend, frontend, accessibility, education, security, books
- Honest: Shows what's production vs experimental vs reference

**SEO BONUS**:
- Google will rank it → people find your work
- Shows up in search when recruiters/clients search your name
- GitHub doesn't have good SEO; portfolio site does

---

## NEXT STEPS

**Pick one:**

1. **If you want to get projects shipped**: Start with action plans above
2. **If you want to showcase your work**: Build portfolio site first (foundation)
3. **If you want to do both**: Build portfolio site (3-4 hours) while Claude/Devin work on action plans in parallel

Which direction appeals to you most?

Show less
Tokens: 11 | 2,433 cache created | 121,577 cache read
1m 12s
1.8K tokens
3.53
```
