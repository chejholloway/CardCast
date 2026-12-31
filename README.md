# CardCast - Bluesky Link Card Extension

CardCast is a browser extension that enhances the [Bluesky](https://bsky.app) web client by allowing you to create and post rich "link cards" from URLs. It's built with a modern tech stack designed for security, performance, and type-safety.

The project consists of two main parts:

1.  **A Manifest V3 Browser Extension**: Built with React, TypeScript, and Vite. It injects the card composer UI into the Bluesky website.
2.  **A Next.js Backend**: A server-side application deployed to Vercel that handles fetching Open Graph metadata, processing images, and interacting with the Bluesky API.

## Tech Stack

- **Frameworks**: Next.js 16 (App Router), React 19
- **Languages**: TypeScript
- **API**: tRPC v11
- **Styling**: Tailwind CSS
- **Testing**: Vitest, React Testing Library, MSW
- **Bundler**: Vite
- **CI/CD**: GitLab CI
- **Deployment**: Vercel

## Security Considerations

- **SSRF Prevention**: Every address a user can influence goes through `server/lib/safeFetch.ts`. It looks up the name, refuses private and reserved addresses (IPv4 and IPv6), and connects to the address it checked. It repeats that on every redirect, up to 3. Only `http` and `https` on ports 80 and 443 are allowed, with limits on time and size.
- **Image Validation**: Only JPEG, PNG, WebP, and GIF images are accepted, checked by reading the file itself. The limits are 10MB and 4000x4000 pixels.
- **Rate Limiting**: Previews, posts, and logins are each limited to 10 per minute per IP address via Vercel KV. If the database is down, each running server counts in memory.
- **Bluesky Login**: The extension uses the account signed in on bsky.app and posts straight to Bluesky. The login is never stored or sent to our server.
- **The Shared Secret Is Not a Secret**: `EXTENSION_SHARED_SECRET` is built into the extension, so anyone who installs it can read it. It filters out stray traffic and nothing more. No protection here depends on it.
- **URL Size Limit**: Maximum URL length of 2MB.
- **No Hardcoded Secrets**: The `.env` file is gitignored; never commit real credentials. Use `.env.example.safe` with placeholder values.

## Features

- **Cards From the Open Tab**: Clicking CardCast on an article builds the card in the browser, which works on sites that block servers.
- **Rich Link Previews**: Automatically fetches Open Graph data (title, description, image) from a URL to generate a card preview.
- **Isolated**: The extension talks to a dedicated backend. Posting goes straight from the browser to Bluesky.
- **Type-Safe**: End-to-end type safety between the extension and the backend is guaranteed by tRPC.
- **Rate Limiting**: The backend uses Vercel KV to limit requests, and keeps working without it.
- **Image Handling**: Fetches, validates, and compresses images before uploading them to Bluesky.
- **CI/CD Pipeline**: A complete GitLab CI pipeline that runs tests, performs security scans (`npm audit`, Trivy), and deploys the backend to Vercel.

## Getting Started

### Prerequisites

- Node.js v20.11.0 or later
- npm

### 1. Installation

Clone the repository and install the dependencies:

```bash
git clone <repository-url>
cd CardCast
npm install
```

### 2. Environment Setup

Create a `.env` file in the root of the project by copying the example file. This file is required to run the backend.

```bash
cp .env.example .env
```

You will need to fill in the `EXTENSION_SHARED_SECRET` with a secure, random string.

### 3. Running the Backend

Start the Next.js development server:

```bash
npm run dev
```

The backend will be available at `http://localhost:3000`.

### 4. Building and Loading the Extension

In a separate terminal, run the build command for the extension:

```bash
npm run build:ext
```

This will compile the extension source code into the `extension/dist` directory.

To load the extension in your browser (Chrome, Edge, etc.):

1.  Navigate to `chrome://extensions`.
2.  Enable "Developer mode".
3.  Click "Load unpacked".
4.  Select the `extension/dist` directory.

## Testing

Run the full test suite, including unit and integration tests:

```bash
npm test
```

To run the type checker:

```bash
npm run typecheck
```
