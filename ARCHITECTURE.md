# CardCast Architecture

CardCast consists of two main components that work together to provide rich link card previews on Bluesky:

## 1. Browser Extension (Frontend)

- **Framework**: React 19 with TypeScript
- **Bundler**: Vite
- **UI Library**: Tailwind CSS, Framer Motion for animations
- **State Management**: React Query (TanStack)
- **HTTP Client**: tRPC v11 for type-safe backend communication
- **MSW**: Mock Service Worker for testing API responses

### Extension Entry Points

- `popup.tsx` - Main popup UI with link card composer
- `contentScript.tsx` - Injected into Bluesky pages to enable card functionality
- `handlers.ts`: MSW handlers for test mocks (local development only)

### Security Model

- All API calls require `VITE_EXTENSION_SHARED_SECRET` header
- Backend validates the secret against the extension request
- Prevents unauthorized API access even if the extension is loaded

### Key Features

- Open Graph metadata fetching (title, description, image)
- Image compression and optimization before Bluesky upload
- Theme-aware card styling (dark/light mode)
- ARIA-labeled regions for accessibility

## 2. Next.js Backend (Serverless)

- **Framework**: Next.js 16 with App Router
- **Language**: TypeScript
- **Routing**: tRPC v11 for end-to-end type safety
- **Deployment**: Vercel (serverless functions)
- **Caching**: Vercel KV for rate limiting

### API Routes (tRPC Procedures)

| Procedure     | Description                                           |
| ------------- | ----------------------------------------------------- |
| `og.fetch`    | Fetch Open Graph metadata from a URL (SSRF-protected) |
| `auth.status` | Check authentication status                           |
| `post.create` | Create a Bluesky post with card embed                 |
| `profile.*`   | Profile-related queries                               |
| `auth.login`  | Authenticate with extension shared secret             |

### Security Hardening

- **SSRF Protection**: All URLs are validated to block:
  - localhost, 127.0.0.1, ::1
  - Private IP ranges (10.x, 172.16-31.x, 192.168.x)
  - `file://` and `data://` schemes
  - Maximum 3 redirect hops
  - URL size limit of 2MB
- **Image Validation**: Only JPEG, PNG, WebP accepted
  - Max dimensions: 4000x4000 pixels
  - Max decompressed size: 50MB (decompression bomb protection)
  - Content-Type must match allowed types
- **Rate Limiting**: 10 requests per minute per IP via Upstash Redis (Vercel KV)
- **Request Timeout**: 5-second maximum fetch timeout
- **HTTPS Only**: Only HTTPS URLs are accepted (HTTP is rejected)

### Environment Variables

| Variable                  | Description                                                |
| ------------------------- | ---------------------------------------------------------- |
| `NEXT_PUBLIC_BACKEND_URL` | Public URL of the backend API                              |
| `EXTENSION_SHARED_SECRET` | Secret shared between extension and backend (min 16 chars) |
| `BLUESKY_SERVICE_URL`     | Bluesky API service URL (default: bsky.social)             |
| `ALLOWED_ORIGIN`          | Optional CORS origin restriction                           |
| `SENTRY_DSN`              | Optional Sentry error tracking DSN                         |

### Data Flow

1. User enters a URL in the extension popup
2. Extension sends fetch request to `og.fetch` tRPC procedure
3. Backend validates URL (SSRF checks, scheme, redirect limits, size)
4. Backend fetches via Microlink API first (handles JS-rendered pages)
5. If Microlink fails, falls back to cheerio-based HTML parsing
6. Extracted metadata (title, description, imageUrl) is returned to extension
7. Extension displays card preview and allows user to post to Bluesky
8. When posting, extension calls `post.create` with the metadata
9. Backend validates shared secret, fetches and compresses image, uploads to Bluesky via ATP agent

## 3. Separation of Concerns

### Extension Responsibilities

- UI rendering and user interaction
- Local state management
- Client-side validation
- Secure communication via shared secret

### Backend Responsibilities

- Secure URL fetching and SSRF prevention
- Image validation, compression, and format conversion
- Bluesky API interaction (session management, posting, uploads)
- Rate limiting and abuse prevention
- Caching of OG metadata for performance

### Why This Split?

- **Security**: The backend acts as a trusted intermediary that can validate and sanitize all external requests. The extension cannot directly fetch images or interact with Bluesky API without going through the backend.
- **Type Safety**: tRPC provides end-to-end type safety between extension and backend, catching mismatches at compile time.
- **Abstraction**: The extension doesn't need to know Bluesky API details or image processing logic. The backend doesn't need to handle UI concerns.
- **Deployment**: Backend can be deployed to Vercel with serverless scaling. Extension is a static Vite build that can be loaded anywhere.

## 4. Development Workflow

### Local Development

1. Backend: `npm run dev` (Next.js on localhost:3000)
2. Extension: `npm run dev:ext` (Vite dev server)
3. Set `.env` with `NEXT_PUBLIC_BACKEND_URL=http://localhost:3000` and `EXTENSION_SHARED_SECRET=test-secret`
4. MSW handlers in `extension/src/handlers.ts` mock API responses for offline development

### Testing

- Unit tests: `npm test`
- E2E tests: `npm run test:e2e`
- Type check: `npm run typecheck`
- Lint: `npm run lint`

### CI/CD

- GitLab CI pipeline runs: lint, typecheck, test, security scan (npm audit, Trivy)
- Successful builds deploy to Vercel automatically
- Cloudflare extension build deployed via `wrangler deploy`
