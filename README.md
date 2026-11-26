# E-Commerce Backend API

A modular e-commerce backend built with **NestJS, TypeScript, MongoDB, and Mongoose**. The API provides authentication and session management, catalog management, carts, coupons, product reviews, order workflows, Cloudinary uploads, and Redis response caching.

> **Documentation scope:** This README describes the implementation currently present on the `main` branch. See [API Reference](./docs/API.md) for endpoint details and request examples.

## Features

### Authentication and account security
- Email/password registration with email OTP verification.
- Google ID-token sign-in.
- Role-aware access tokens for `USER` and `ADMIN`.
- Refresh-token rotation stored as an **HttpOnly cookie**.
- Database-backed device sessions, session listing, single-session logout, and logout-all.
- Forgot-password and reset-password OTP flow.
- Password hashing through a Mongoose pre-save hook.
- Access-token guards and an optional-auth guard for selected public catalog endpoints.

### Catalog
- Category and brand management with Cloudinary logos.
- Product CRUD with up to five images per product.
- Product filtering by search term, category, brand, price range, and stock availability.
- Sorting and pagination for product listings.
- Public catalog read endpoints with optional authentication.

### Shopping and promotions
- One cart per user.
- Add, update, and remove cart items.
- Backend-side cart price calculations and stock checks when editing a cart.
- Coupon creation, validation, application, removal, and administration.
- Coupon and product pricing are recalculated by the Order service when an order is created.

### Reviews and orders
- Product reviews with rating summaries and pagination.
- Order creation using current product records and saved product snapshots.
- Order confirmation and cancellation.
- MongoDB transactions for stock deduction, coupon consumption, and cancellation restoration.
- Paginated customer order history and admin order listing with status/date filters.

### Infrastructure
- MongoDB with Mongoose.
- Redis caching for selected public GET endpoints.
- Cloudinary for image storage.
- Multer in-memory uploads with file type and size validation.
- Global request validation and response transformation.
- Dockerfile and Docker Compose configuration.
- Vitest test scripts.

## Technology stack

| Area | Technology |
| --- | --- |
| Runtime | Node.js 22 |
| Framework | NestJS 12 |
| Language | TypeScript |
| Database | MongoDB, Mongoose |
| Authentication | JWT, Google ID token verification |
| Password hashing | bcrypt |
| Email | Nest Mailer, Nodemailer, EJS templates |
| File upload | Multer memory storage |
| Image storage | Cloudinary |
| Cache | Redis, ioredis |
| Validation | class-validator, class-transformer |
| Tests | Vitest, Supertest |
| Containerization | Docker, Docker Compose |

## Project structure

```text
.
├── docs/
│   └── API.md
├── src/
│   ├── DB/models/
│   ├── auth/dto/
│   ├── brand/dto/
│   ├── cart/dto/
│   ├── cashing/
│   ├── category/dto/
│   ├── common/
│   │   ├── dto/
│   │   ├── enums/
│   │   ├── guards/
│   │   ├── interceptor/
│   │   ├── middelware/
│   │   ├── schemas/
│   │   ├── security/
│   │   ├── services/
│   │   └── utils/
│   ├── config/
│   ├── coupon/dto/
│   ├── mail/templates/
│   ├── order/dto/
│   ├── product/dto/
│   ├── review/dto/
│   ├── app.module.ts
│   └── main.ts
├── Dockerfile
├── docker-compose.yml
├── package.json
└── README.md
```

Each feature module generally separates controllers, services, DTOs, and Mongoose models. Shared authentication, Cloudinary, validation, caching, and utility code lives under `src/common` and `src/cashing`.

## Getting started

### Prerequisites
- Node.js 22.
- npm.
- MongoDB.
- Redis.
- A Cloudinary account.
- SMTP credentials for the configured Gmail SMTP transport.
- Google OAuth client configuration if Google sign-in is used.

### 1. Clone and install

```bash
git clone https://github.com/wagih-2001/E-commerce-nest.git
cd E-commerce-nest
npm install
```

### 2. Configure environment variables

The current configuration loads `config/dev.env` when not running in production. Create that file locally. In production, provide environment variables through the hosting platform because `ignoreEnvFile` is enabled.

```env
# Application
NODE_ENV=development
PORT=3040

# MongoDB
DB_URI=mongodb://127.0.0.1:27017/ecommerce

# Redis
REDIS_URL=redis://127.0.0.1:6379

# Role-specific JWT secrets and expiration values
USER_ACCESS_SECRET=replace_with_a_long_random_secret
USER_ACCESS_EXPIRATION=15m
USER_REFRESH_SECRET=replace_with_a_different_long_random_secret
USER_REFRESH_EXPIRATION=7d

ADMIN_ACCESS_SECRET=replace_with_another_long_random_secret
ADMIN_ACCESS_EXPIRATION=15m
ADMIN_REFRESH_SECRET=replace_with_another_different_long_random_secret
ADMIN_REFRESH_EXPIRATION=7d

# Gmail SMTP
MAIL_USER=your_gmail_address
MAIL_PASS=your_gmail_app_password

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Google Sign-In
GOOGLE_CLIENT_ID=your_google_oauth_client_id

# Cookie policy (optional)
COOKIE_SAME_SITE=lax
```

**Important:**
- Never commit `config/dev.env`, `.env`, or real secrets.
- USER and ADMIN JWT secrets must be different.
- `COOKIE_SAME_SITE` currently supports `lax` (default) or `none`. With `none`, HTTPS is required and the cookie is marked Secure.
- Verify the Google client environment variable against `GoogleAuthService` before enabling Google login.

### 3. Run the application

Development:

```bash
npm run start:dev
```

Build:

```bash
npm run build
```

Production:

```bash
npm run start:prod
```

By default, the application listens on `PORT` or `3040` and binds to `0.0.0.0`.

## API conventions

- There is no global route prefix in the current `main.ts`.
- Authentication header: `Authorization: Bearer <access_token>`.
- Refresh tokens are issued in an HttpOnly cookie named `refreshToken`; browser clients must send cookies on refresh/logout requests.
- Roles: `USER` and `ADMIN`.
- Global validation uses `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`.
- Selected public GET endpoints use Redis cache for five minutes. Admin requests bypass this cache.
- The global response interceptor wraps normal successful results; see the API guide for examples.

Full routes, DTO fields, request examples, and implementation caveats: **[docs/API.md](./docs/API.md)**.

## Upload constraints

Image upload endpoints use Multer memory storage and accept:
- `image/jpg`
- `image/jpeg`
- `image/png`
- `image/webp`

The configured maximum file size is **5 MB per file**. Product creation/update accepts up to **5 files** using the `images` multipart field. Single-image category, brand, and profile-picture operations use the `file` field.

## Order and inventory behavior

- Creating an order calculates prices from current product records, merges repeated product IDs, checks available stock, and stores product-name/image/price snapshots.
- Creating an order does **not** reserve or deduct stock.
- Admin confirmation deducts stock inside a MongoDB transaction using conditional stock updates.
- Coupon usage is consumed during order confirmation, also inside the transaction.
- Cancellation restores stock and coupon usage when stock had been deducted.
- Payment method/status fields exist, but there is no payment gateway integration, payment webhook verification, or refund integration.

MongoDB transactions require a replica set or sharded cluster. A standalone MongoDB server cannot execute these multi-document transactions.

## Caching behavior

Redis is used by selected catalog GET endpoints. Cache entries have a five-minute TTL and are invalidated by the corresponding category, brand, or product write controllers. The cache layer is designed to fail open for cache read/write errors so the API can continue querying MongoDB.

## Tests and quality checks

Available scripts:

```bash
npm test
npm run test:watch
npm run test:cov
npm run test:e2e
npm run lint
```

Vitest configuration is included. Run these commands locally before deployment; this documentation does not claim that the current branch passed a test run.

## Docker

Build the image:

```bash
docker build -t ecommerce-backend .
```

Run with an environment file:

```bash
docker run --env-file ./config/dev.env -e PORT=3000 -p 3000:3000 ecommerce-backend
```

The supplied Dockerfile exposes port 3000, while the application defaults to port 3040. Set `PORT=3000` in the container environment (or map ports consistently).

Docker Compose currently references `./config/dev.env` and sets `NODE_ENV=production`. Ensure the file exists for local Compose usage and review production secret handling.

## Current limitations and operational notes

- Email delivery is synchronous through SMTP; no background mail queue is configured.
- OTP resend has no application-level rate limiter in the inspected controller/service.
- Optional authentication permits guest requests, but its current implementation does not perform the same database session validation as the required-auth guard.
- Reviews require authentication and an existing product, but do not verify a completed purchase.
- Stock is deducted on admin confirmation rather than reserved on order creation.
- Payment statuses are fields only until a payment provider and verified webhook flow are implemented.
- Cloudinary cleanup is synchronous; no durable retry worker/outbox is configured.
- Cart/coupon updates and pricing consistency have follow-up concurrency considerations.

## Documentation

- [README](./README.md)
- [API Reference](./docs/API.md)

## Author

**Wagih Ahmed**

- GitHub: [@wagih-2001](https://github.com/wagih-2001)
- Portfolio: [portfolio](https://portfolio-flax-mu-65.vercel.app/)
- LinkedIn: [wagih-ahmed12](https://www.linkedin.com/in/wagih-ahmed12/)
