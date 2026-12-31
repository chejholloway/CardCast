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
- **Database**: Vercel KV for cached previews and rate limits. Previews still work without it

### API Routes (tRPC Procedures)

| Procedure      | Description                                                |
| -------------- | ---------------------------------------------------------- |
| `og.fetch`     | Fetch Open Graph metadata from a URL (SSRF-protected)      |
| `og.thumbnail` | Fetch a card's picture, sized for Bluesky (SSRF-protected) |
| `auth.status`  | Check authentication status                                |
| `post.create`  | Older posting route, no longer used by the extension       |
| `profile.*`    | Profile-related queries                                    |
| `auth.login`   | Older login route, no longer used by the extension         |

### Security Hardening

- **SSRF Protection**: `server/lib/safeFetch.ts` handles every address a user can influence: pages, images, and the server named in a user's Bluesky account record. On every hop it:
  - Allows only `http` and `https`, on ports 80 and 443
  - Looks up the name and refuses private and reserved addresses, IPv4 and IPv6 (`server/lib/addressPolicy.ts`)
  - Connects to the address it checked, not a second lookup
  - Follows at most 3 redirects, or none when sending a login token
  - Limits response size and total time
- **URL Size Limit**: 2MB
- **Image Validation**: Only JPEG, PNG, WebP, and GIF accepted
  - Type is read from the file itself, not the Content-Type header
  - Max dimensions: 4000x4000 pixels
  - Max size: 10MB
- **Rate Limiting**: 10 requests per minute per IP, separately for previews, posts, and logins, via Upstash Redis (Vercel KV)
- **Request Timeout**: 8 seconds for pages, 10 for images, 15 for Bluesky
- **HTTPS Only**: Link previews accept only HTTPS URLs
- **Shared Secret**: Built into the extension, so it is public. It filters stray traffic and is not a security control

### Environment Variables

| Variable                  | Description                                                |
| ------------------------- | ---------------------------------------------------------- |
| `NEXT_PUBLIC_BACKEND_URL` | Public URL of the backend API                              |
| `EXTENSION_SHARED_SECRET` | Secret shared between extension and backend (min 16 chars) |
| `BLUESKY_SERVICE_URL`     | Bluesky API service URL (default: bsky.social)             |
| `ALLOWED_ORIGIN`          | Optional CORS origin restriction                           |
| `SENTRY_DSN`              | Optional Sentry error tracking DSN                         |

### Data Flow

1. The user opens CardCast. The background worker finds the account signed in on bsky.app
2. If the open tab is an article, the card is read from that page in the browser and the server isn't used
3. If the user pastes a link instead, the extension calls `og.fetch`
4. The backend checks the URL, tries the Microlink API, then falls back to reading the page's HTML with cheerio
5. If the site blocks the backend, the popup offers to open the article so step 2 can be used
6. When posting, the extension uploads the picture and creates the post on the user's own Bluesky server. If the browser couldn't read the picture, `og.thumbnail` supplies it

## 3. Separation of Concerns

### Extension Responsibilities

- UI rendering and user interaction
- Local state management
- Client-side validation
- Reading cards from the open tab
- Finding the user's Bluesky account, uploading pictures and posting
- Communication with the backend

### Backend Responsibilities

- Secure URL fetching and SSRF prevention
- Image validation, compression, and format conversion
- Rate limiting and abuse prevention
- Caching of OG metadata for performance

### Why This Split?

- **Security**: The backend checks every address it contacts for the user. The user's Bluesky login stays in the browser and never reaches the backend.
- **Type Safety**: tRPC provides end-to-end type safety between extension and backend, catching mismatches at compile time.
- **Reach**: The browser can read pages that block servers. The backend can read links the user hasn't opened.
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
