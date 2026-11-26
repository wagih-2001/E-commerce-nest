# E-Commerce API Reference

This document describes the HTTP API implemented on the repository's `main` branch.

- **Repository:** https://github.com/wagih-2001/E-commerce-nest
- **Base URL:** `{{BASE_URL}}`
- **Global route prefix:** None
- **Default local port:** `3040` (overridable with `PORT`)
- **Content types:** `application/json` for normal requests; `multipart/form-data` for image uploads.
- **Authentication:** Bearer access token; refresh token is an HttpOnly cookie.

> Replace `{{BASE_URL}}` with your deployed API origin, for example `http://localhost:3040`. This guide documents the source code currently in the repository. Examples show the response structure after the global response interceptor unless explicitly described otherwise. Dynamic IDs and URLs are placeholders.

---

## 1. Global API behavior

### 1.1 Authentication

Protected endpoints expect this header:

```http
Authorization: Bearer <ACCESS_TOKEN>
```

The access token is role-specific and carries the user's ID, role, and session ID. The required `AuthGuard` verifies the JWT, loads the current user, checks the token role against the database role, and confirms that the token's session still exists and has not expired.

Roles:

| Role | Description |
| --- | --- |
| `USER` | Normal customer account |
| `ADMIN` | Administrative account |

Access labels used below:

- **Public:** no access token required.
- **Optional Auth:** guest requests are allowed. When an Authorization header is supplied, it must be valid.
- **Authenticated:** valid USER or ADMIN access token required.
- **ADMIN:** authenticated user must have the ADMIN role.

**Important implementation note:** the current `OptionalAuthGuard` validates the access JWT and role but does not check that the referenced session still exists in the database. The required `AuthGuard` does perform that session check.

### 1.2 Refresh-token cookie

Login and Google login return an access token in JSON and set a refresh token in a cookie:

| Property | Current setting |
| --- | --- |
| Cookie name | `refreshToken` |
| HttpOnly | `true` |
| Path | `/auth` |
| SameSite | `lax` by default; configurable to `none` |
| Secure | Enabled in production or when SameSite is `none` |

The frontend must send credentials/cookies when calling refresh and logout endpoints. With Axios, use `withCredentials: true`; with Fetch, use `credentials: "include"`. The API CORS configuration enables credentials and reads allowed origins from `CORS_ORIGIN`.

### 1.3 Validation

The global ValidationPipe is configured with:

- `transform: true`
- `whitelist: true`
- `forbidNonWhitelisted: true`

DTO-backed requests are transformed and validated. Unknown properties are rejected. Query pagination uses `page` (default `1`) and `limit` (default `10`, maximum `100`) unless a more specific query DTO is documented.

### 1.4 Success response envelope

The global `TransformInterceptor` wraps ordinary successful results. The exact envelope depends on the object returned by the controller/service.

A plain returned value/document is wrapped as:

```json
{
  "success": true,
  "statusCode": 200,
  "data": {}
}
```

When the returned object has `data` or `pagination`, these known properties are promoted into the envelope:

```json
{
  "success": true,
  "statusCode": 200,
  "data": [],
  "pagination": {
    "total": 24,
    "page": 1,
    "limit": 10,
    "totalPages": 3
  }
}
```

A returned `message` is also promoted when present:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Operation completed",
  "data": {}
}
```

If the controller returns an object without `data` or `pagination` (for example, `{ "message": "Logged out" }` or a coupon validation result), that entire object is placed inside the envelope's `data` property.

If a handler already returns an object containing a boolean `success`, the interceptor preserves its properties and replaces/adds `statusCode`.

**Do not assume every endpoint has identical nesting.** Follow the example for the specific endpoint below.

### 1.5 HTTP status codes

Nest's default status codes apply unless the controller explicitly overrides them:

| Operation | Typical status |
| --- | --- |
| POST without explicit HttpCode | `201 Created` |
| POST with `@HttpCode(200)` | `200 OK` |
| GET | `200 OK` |
| PATCH | `200 OK` |
| DELETE | `200 OK` |

Login, Google login, refresh-token, logout, logout-all, forgot-password, reset-password, and delete-session explicitly use HTTP 200 where indicated by the controller. Signup and create-resource endpoints use Nest's default POST status (201).

### 1.6 Common errors

The following HTTP status codes are used by Nest exceptions in the current services/guards:

| Status | Meaning |
| --- | --- |
| `400` | Invalid DTO, invalid ID/input, expired/invalid OTP, invalid state, or insufficient stock |
| `401` | Missing/invalid/expired access token, invalid session, or authentication failure |
| `403` | Authenticated user lacks permission or does not own the requested resource |
| `404` | Requested user/resource/product/order/coupon not found |
| `409` | Duplicate review or coupon conflict where explicitly handled |

The global validation pipe returns a 400 response for DTO validation errors. Exact error message text can vary by failing validation/service branch.

### 1.7 File upload rules

Multer uses memory storage. Supported image MIME types:

- `image/jpg`
- `image/jpeg`
- `image/png`
- `image/webp`

Maximum file size: **5 MB per file**.

| Feature | Multipart field | Limit |
| --- | --- | --- |
| Profile picture | `file` | One image |
| Category logo | `file` | One image |
| Brand logo | `file` | One image |
| Product images | `images` | Up to 5 images |

For brand create/update, the `categories` multipart field is transformed from JSON text to an array. Send it as:

```text
["CATEGORY_ID_1","CATEGORY_ID_2"]
```

---

## 2. Endpoint index

### Authentication

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/auth/signup` | Public |
| PATCH | `/auth/verify-email` | Public |
| PATCH | `/auth/resend-otp` | Public |
| POST | `/auth/login` | Public |
| POST | `/auth/google` | Public |
| POST | `/auth/refresh-token` | Refresh cookie |
| POST | `/auth/logout` | Refresh cookie if available |
| GET | `/auth/sessions` | Authenticated |
| DELETE | `/auth/sessions/:sessionId` | Authenticated |
| POST | `/auth/logout-all` | Authenticated |
| POST | `/auth/forgot-password` | Public |
| POST | `/auth/reset-password` | Public |
| GET | `/auth/profile` | Authenticated |
| PATCH | `/auth/profile-pic` | Authenticated |

### Catalog

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/category/create-category` | ADMIN |
| GET | `/category` | Optional Auth |
| GET | `/category/:id` | Optional Auth |
| PATCH | `/category/update-category/:id` | ADMIN |
| DELETE | `/category/delete-category/:id` | ADMIN |
| POST | `/brand/create-brand` | ADMIN |
| GET | `/brand` | Optional Auth |
| GET | `/brand/:id` | Optional Auth |
| PATCH | `/brand/update-brand/:id` | ADMIN |
| DELETE | `/brand/delete-brand/:id` | ADMIN |
| POST | `/product/create-product` | ADMIN |
| GET | `/product` | Optional Auth |
| GET | `/product/:id` | Optional Auth |
| PATCH | `/product/update-product/:id` | ADMIN |
| DELETE | `/product/delete-product/:id` | ADMIN |

### Shopping, coupons, reviews, and orders

| Method | Endpoint | Access |
| --- | --- | --- |
| POST | `/cart/add-to-cart` | Authenticated |
| GET | `/cart` | Authenticated |
| PATCH | `/cart/update-cart/:productId` | Authenticated |
| DELETE | `/cart/remove-item/:productId` | Authenticated |
| POST | `/coupon/create-coupon` | ADMIN |
| POST | `/coupon/validate-coupon` | Authenticated |
| POST | `/coupon/apply-coupon` | Authenticated |
| DELETE | `/coupon/remove-coupon` | Authenticated |
| GET | `/coupon` | ADMIN |
| GET | `/coupon/:id` | ADMIN |
| PATCH | `/coupon/update-coupon/:id` | ADMIN |
| DELETE | `/coupon/delete-coupon/:id` | ADMIN |
| POST | `/review/create-review` | Authenticated |
| GET | `/review` | Public |
| GET | `/review/product/:productId` | Public |
| GET | `/review/product/:productId/summary` | Public |
| GET | `/review/:id` | Public |
| PATCH | `/review/update-review/:id` | Authenticated; owner only |
| DELETE | `/review/delete-review/:id` | Authenticated; owner only |
| POST | `/order/create-order` | Authenticated |
| POST | `/order/confirm-order/:id` | ADMIN |
| PATCH | `/order/cancel/:id` | Authenticated; owner/admin rules |
| GET | `/order/my-orders` | Authenticated |
| GET | `/order` | ADMIN |
| GET | `/order/:id` | Authenticated; owner or ADMIN |

### Application

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/` | Public |

---

## 3. Authentication module

Base path: `{{BASE_URL}}/auth`.

### 3.1 Sign up

`POST /auth/signup` — **Public**

Creates a regular USER account and sends an email verification OTP.

**Content-Type:** `application/json`

Request:

```json
{
  "firstName": "Wagih",
  "lastName": "Ahmed",
  "email": "user@example.com",
  "password": "secret123",
  "gender": "MALE"
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `firstName` | Yes | String, 2–20 characters |
| `lastName` | Yes | String, 2–20 characters |
| `email` | Yes | Valid email; trimmed and lowercased |
| `password` | Yes | String, 6–20 characters |
| `gender` | No | `MALE` or `FEMALE` |

The backend assigns `role: USER`; do not send a `role` field. Because non-whitelisted properties are rejected, a supplied role is invalid.

Behavior:
1. Checks whether the email is already registered.
2. Generates a six-digit OTP and stores its hash.
3. Sets the verification OTP expiry to five minutes.
4. Creates the user; the password is hashed by the Mongoose pre-save hook.
5. Calls the mail service to send the OTP.

Illustrative response (controller returns `message` and `data`):

```json
{
  "success": true,
  "statusCode": 201,
  "message": "Account created successfully",
  "data": {
    "_id": "USER_ID",
    "firstName": "Wagih",
    "lastName": "Ahmed",
    "email": "user@example.com",
    "role": "USER"
  }
}
```

Errors: 400 for an existing email or DTO validation failure.

**Mail note:** the current MailService catches and logs SMTP errors instead of rethrowing them. Therefore, a successful signup response does not by itself prove that the email reached the recipient. The user record remains unverified and can request another OTP.

### 3.2 Verify email

`PATCH /auth/verify-email` — **Public**

Request:

```json
{
  "email": "user@example.com",
  "confirmEmailOTP": "123456"
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `email` | Yes | Valid email; trimmed and lowercased |
| `confirmEmailOTP` | Yes | Non-empty string |

The service checks the user, verification status, OTP hash, and five-minute expiry. On success it sets `confirmEmail` and clears the verification OTP fields.

Response data:

```json
{
  "message": "Email verified successfully"
}
```

Errors: 400 for unknown email/invalid OTP, already verified email, missing OTP, or expired OTP.

### 3.3 Resend verification OTP

`PATCH /auth/resend-otp` — **Public**

Request:

```json
{
  "email": "user@example.com"
}
```

The service finds an unverified account, creates a new OTP, sets a five-minute expiry, saves it, and calls the mail service.

Response data:

```json
{
  "message": "Verification OTP sent successfully"
}
```

Errors: 400 if the account is not found or the email is already verified.

**Implementation note:** there is no application-level resend rate limiter in the current controller/service.

### 3.4 Login with email and password

`POST /auth/login` — **Public**, returns HTTP 200.

Request:

```json
{
  "email": "user@example.com",
  "password": "secret123"
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `email` | Yes | Valid email; trimmed and lowercased |
| `password` | Yes | String, 6–20 characters |

The service requires a verified account, compares the password hash, creates a new device session, and generates access and refresh tokens. The refresh token is stored in an HttpOnly cookie; it is not returned in the JSON body.

Illustrative response:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Login successful",
  "data": {
    "accessToken": "<ACCESS_TOKEN>"
  }
}
```

Also received in the response headers: a `Set-Cookie` header for `refreshToken`.

Errors: 400 for invalid credentials; 404 when no matching verified user is found; DTO validation errors.

### 3.5 Google login

`POST /auth/google` — **Public**, returns HTTP 200.

Request:

```json
{
  "idToken": "<GOOGLE_ID_TOKEN>"
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `idToken` | Yes | String, non-empty, maximum 5000 characters |

The backend verifies the Google ID token against `GOOGLE_CLIENT_ID`, requires a verified Google email, and then:
- signs in an existing account linked to that Google ID;
- links Google to an existing verified account with the same email when allowed; or
- creates a new Google account.

A new application session is created and the refresh token is set as the HttpOnly cookie.

Response:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Google login successful",
  "data": {
    "accessToken": "<ACCESS_TOKEN>"
  }
}
```

Errors: 401 for an invalid/expired Google ID token, unverified Google email, or account-linking conflicts.

### 3.6 Refresh access token

`POST /auth/refresh-token` — **Refresh cookie required**, returns HTTP 200.

No JSON body is required. Send the `refreshToken` cookie.

The service verifies the refresh JWT and its session, checks the stored refresh-token hash and expiration, then rotates the refresh token. The new refresh token replaces the cookie; the new access token is returned in JSON.

Response:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Token refreshed successfully",
  "data": {
    "accessToken": "<NEW_ACCESS_TOKEN>"
  }
}
```

Errors: 401 if the cookie is missing, invalid, expired, revoked, or reused. A refresh-token reuse attempt revokes the associated session.

### 3.7 Logout current device

`POST /auth/logout` — **Refresh cookie optional**, returns HTTP 200.

No JSON body is required. The endpoint always clears the browser cookie. If a refresh cookie is present, the associated session is removed.

Response data:

```json
{
  "message": "Logged out successfully"
}
```

If a cookie is present but invalid/expired, the refresh-token verification can return 401.

### 3.8 List active sessions

`GET /auth/sessions` — **Authenticated**

Returns the current user's sessions whose refresh-session expiration is still in the future. Token hashes are not exposed.

Response data contains an array similar to:

```json
[
  {
    "sessionId": "SESSION_UUID",
    "userAgent": "Browser user agent",
    "ipAddress": "127.0.0.1",
    "createdAt": "2026-01-01T10:00:00.000Z",
    "expiresAt": "2026-01-08T10:00:00.000Z",
    "lastUsedAt": "2026-01-01T10:00:00.000Z"
  }
]
```

The controller wraps it with the message `Sessions fetched successfully`.

### 3.9 Logout a specific device

`DELETE /auth/sessions/:sessionId` — **Authenticated**, returns HTTP 200.

Example:

```http
DELETE {{BASE_URL}}/auth/sessions/SESSION_UUID
Authorization: Bearer <ACCESS_TOKEN>
```

Removes the matching session belonging to the authenticated user. If the selected session is the current session, the current refresh cookie is also cleared.

Response data:

```json
{
  "message": "Device logged out successfully"
}
```

Errors: 400 if the session does not exist or was already revoked; 401 if the access session is invalid.

### 3.10 Logout all devices

`POST /auth/logout-all` — **Authenticated**, returns HTTP 200.

No body is required. Clears all stored sessions for the current user and clears the current browser's refresh cookie.

Response data:

```json
{
  "message": "Logged out from all devices successfully"
}
```

### 3.11 Forgot password

`POST /auth/forgot-password` — **Public**, returns HTTP 200.

Request:

```json
{
  "email": "user@example.com"
}
```

For a verified account, generates a password-reset OTP, stores its hash, sets a ten-minute expiry, and asks the mail service to send it. The response message is intentionally generic whether or not the account exists.

Response data:

```json
{
  "message": "If an account exists with this email, a reset code has been sent"
}
```

### 3.12 Reset password

`POST /auth/reset-password` — **Public**, returns HTTP 200.

Request:

```json
{
  "email": "user@example.com",
  "otp": "123456",
  "newPassword": "newSecret123"
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `email` | Yes | Valid email; trimmed and lowercased |
| `otp` | Yes | Exactly 6 characters |
| `newPassword` | Yes | String, 6–20 characters |

On success, the password is updated and hashed by the Mongoose hook, the reset OTP is cleared, and **all existing sessions are revoked**. The refresh cookie is cleared.

Response data:

```json
{
  "message": "Password reset successfully. Please login again."
}
```

Errors: 400 for missing, invalid, or expired reset OTP.

### 3.13 Get current profile

`GET /auth/profile` — **Authenticated**

No request body. Returns the authenticated user attached by the required AuthGuard. Password, OTP hashes, and session token hashes are excluded by the guard's query selection.

Response envelope includes:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Profile fetched successfully",
  "data": {
    "_id": "USER_ID",
    "firstName": "Wagih",
    "lastName": "Ahmed",
    "email": "user@example.com",
    "role": "USER"
  }
}
```

### 3.14 Upload profile picture

`PATCH /auth/profile-pic` — **Authenticated**

**Content-Type:** `multipart/form-data`

| Field | Required | Description |
| --- | --- | --- |
| `file` | Yes | One supported image, max 5 MB |

Uploads/replaces the profile picture in Cloudinary and saves the image metadata on the user.

Response includes `message: "Profile image updated successfully"` and the updated user in `data`.

Errors: 400 if no image is provided or file validation fails; 401 if the user is unavailable/unauthenticated; Cloudinary errors may also fail the request.

---

## 4. Category module

Base path: `{{BASE_URL}}/category`.

### 4.1 Create category

`POST /category/create-category` — **ADMIN**

**Content-Type:** `multipart/form-data`

| Field | Required | Validation |
| --- | --- | --- |
| `name` | Yes | String, 2–20 characters |
| `file` | Yes | Category logo; supported image, max 5 MB |

Example form fields:

```text
name: Electronics
file: <image file>
```

The image is uploaded to Cloudinary. The authenticated admin is saved as `createdBy`. The category cache is invalidated after successful creation.

Response envelope has `message: "Category created successfully"` and the created category in `data`.

### 4.2 List categories

`GET /category?page=1&limit=10` — **Optional Auth**

| Query | Default | Validation |
| --- | --- | --- |
| `page` | 1 | Integer, minimum 1 |
| `limit` | 10 | Integer, 1–100 |

Returns categories sorted newest first, plus pagination metadata.

### 4.3 Get category

`GET /category/:id` — **Optional Auth**

Returns one category. Invalid MongoDB ObjectId returns 400; missing category returns 404.

### 4.4 Update category

`PATCH /category/update-category/:id` — **ADMIN**

**Content-Type:** `multipart/form-data`

| Field | Required | Validation |
| --- | --- | --- |
| `name` | No | String, 2–20 characters |
| `file` | No | Replacement logo; supported image, max 5 MB |

Only provided fields are changed. The category cache is invalidated after a successful update.

### 4.5 Delete category

`DELETE /category/delete-category/:id` — **ADMIN**

Deletes the category document and its Cloudinary logo, then invalidates the category cache. Returns a success message and the deleted category in `data`.

---

## 5. Brand module

Base path: `{{BASE_URL}}/brand`.

### 5.1 Create brand

`POST /brand/create-brand` — **ADMIN**

**Content-Type:** `multipart/form-data`

| Field | Required | Validation |
| --- | --- | --- |
| `name` | Yes | String, 2–20 characters |
| `categories` | Yes | Non-empty array of MongoDB category IDs |
| `file` | Yes | Brand logo; supported image, max 5 MB |

The multipart `categories` value must be JSON text, for example:

```text
["65f000000000000000000001","65f000000000000000000002"]
```

All referenced categories must exist. The logo is uploaded to Cloudinary. The authenticated admin is stored as `createdBy`.

### 5.2 List brands

`GET /brand?page=1&limit=10` — **Optional Auth**

Returns paginated brands and populates their `categories` relation.

### 5.3 Get brand

`GET /brand/:id` — **Optional Auth**

Returns a brand with populated categories. The current service directly performs `findById(id)`; invalid IDs or missing records may result in an empty/null result or a Mongoose cast error depending on the supplied value.

### 5.4 Update brand

`PATCH /brand/update-brand/:id` — **ADMIN**

**Content-Type:** `multipart/form-data`

All fields are optional:

| Field | Validation |
| --- | --- |
| `name` | String, 2–20 characters |
| `categories` | Non-empty JSON array of existing category IDs |
| `file` | Replacement image, max 5 MB |

Updates the supplied values and populates categories in the returned brand.

### 5.5 Delete brand

`DELETE /brand/delete-brand/:id` — **ADMIN**

Deletes the Cloudinary logo and brand document. Returns the controller's success message and deleted brand in `data`.

---

## 6. Product module

Base path: `{{BASE_URL}}/product`.

### 6.1 Create product

`POST /product/create-product` — **ADMIN**

**Content-Type:** `multipart/form-data`

| Field | Required | Validation |
| --- | --- | --- |
| `name` | Yes | String, 2–100 characters |
| `description` | Yes | String, 10–500 characters |
| `price` | Yes | Number, minimum 0 |
| `stock` | Yes | Number, minimum 0 |
| `discount` | Yes | Number, 0–100 |
| `category` | Yes | Existing category MongoDB ID |
| `brand` | Yes | Existing brand MongoDB ID |
| `images` | Yes | 1–5 supported image files, each max 5 MB |

Example text fields:

```text
name: Wireless Headphones
description: Over-ear Bluetooth headphones with noise isolation.
price: 1200
stock: 25
discount: 10
category: 65f000000000000000000001
brand: 65f000000000000000000002
images: <image 1>
images: <image 2>
```

The service checks category and brand existence, uploads all images to the product's Cloudinary folder, creates the product, and populates category/brand. The products cache is invalidated.

### 6.2 List products

`GET /product` — **Optional Auth**

Supported query parameters:

| Query | Default | Validation / behavior |
| --- | --- | --- |
| `page` | 1 | Integer, minimum 1 |
| `limit` | 10 | Integer, 1–100 |
| `search` | — | String; searches product name |
| `category` | — | MongoDB ObjectId |
| `brand` | — | MongoDB ObjectId |
| `minPrice` | — | Number, minimum 0 |
| `maxPrice` | — | Number, minimum 0 |
| `sortBy` | `createdAt` | `price`, `createdAt`, or `name` |
| `sortOrder` | `desc` | `asc` or `desc` |
| `inStock` | — | Boolean; accepts `true` or `false` |

Example:

```http
GET {{BASE_URL}}/product?page=1&limit=12&search=headphones&minPrice=500&maxPrice=3000&sortBy=price&sortOrder=asc&inStock=true
```

The service filters products, populates category and brand, sorts with `_id` as a deterministic secondary sort, and returns:

```json
{
  "success": true,
  "statusCode": 200,
  "data": [],
  "pagination": {
    "total": 0,
    "page": 1,
    "limit": 12,
    "totalPages": 0
  }
}
```

If `minPrice` is greater than `maxPrice`, the API returns 400.

### 6.3 Get product

`GET /product/:id` — **Optional Auth**

Returns one product populated with category and brand. Invalid ObjectId returns 400; missing product returns 404.

### 6.4 Update product

`PATCH /product/update-product/:id` — **ADMIN**

**Content-Type:** `multipart/form-data`

All text fields are optional and follow the same validation as product creation. `images` is optional; when new images are sent, the service uploads the new images and replaces the previous image array. When no images are sent, existing images are retained.

| Field | Validation |
| --- | --- |
| `name` | String, 2–100 characters |
| `description` | String, 10–500 characters |
| `price` | Number, minimum 0 |
| `stock` | Number, minimum 0 |
| `discount` | Number, 0–100 |
| `category` | Existing category MongoDB ID |
| `brand` | Existing brand MongoDB ID |
| `images` | Up to 5 images, max 5 MB each |

Product cache is invalidated after successful update.

### 6.5 Delete product

`DELETE /product/delete-product/:id` — **ADMIN**

Deletes the product document, its stored Cloudinary images, and its product Cloudinary folder. Product cache is invalidated after the service succeeds. The response includes a message and deleted product document in `data`.

---

## 7. Cart module

Base path: `{{BASE_URL}}/cart`. Every cart endpoint requires authentication.

### 7.1 Add item

`POST /cart/add-to-cart` — **Authenticated**

Request:

```json
{
  "productId": "65f000000000000000000001",
  "quantity": 2
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `productId` | Yes | MongoDB ObjectId |
| `quantity` | Yes | Integer, minimum 1 |

The service checks product existence and stock. If the item already exists, the requested quantity is added to the existing quantity and the combined amount is checked against stock. New items store the current discounted unit price.

Returns the updated cart, with product and applied coupon relations populated.

### 7.2 Get cart

`GET /cart` — **Authenticated**

No body. Creates an empty cart if one does not exist. Recalculates line subtotals and cart totals, revalidates an applied coupon, saves the cart, and populates products/coupon.

Cart item fields include `product`, `quantity`, `pricePerUnit`, and `subTotal`. Cart totals include `totalPrice`, `discountAmount`, and `finalTotal`.

**Pricing note:** cart item `pricePerUnit` is stored when an item is first added. The current cart calculation uses this stored value; it does not refresh it from the current Product price. Order creation recalculates prices using current product records, so the final order total can differ from a previously displayed cart total.

### 7.3 Update item quantity

`PATCH /cart/update-cart/:productId` — **Authenticated**

Request:

```json
{
  "quantity": 3
}
```

`quantity` must be an integer of at least 1. The service requires the item to exist in the user's cart, loads the current product, checks current stock, updates quantity, recalculates cart totals, and saves.

### 7.4 Remove item

`DELETE /cart/remove-item/:productId` — **Authenticated**

Removes the matching product from the current user's cart and recalculates totals/coupon values. Invalid product ID returns 400; missing cart/item/product returns 404.

---

## 8. Coupon module

Base path: `{{BASE_URL}}/coupon`.

### 8.1 Create coupon

`POST /coupon/create-coupon` — **ADMIN**

**Content-Type:** `application/json`

Request:

```json
{
  "code": "WELCOME10",
  "discountPercentage": 10,
  "usageLimit": 100,
  "startDate": "2026-01-01T00:00:00.000Z",
  "expiryDate": "2026-12-31T23:59:59.000Z",
  "isActive": true
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `code` | Yes | String, 3–30 characters; normalized uppercase |
| `discountPercentage` | Yes | Integer, 1–100 |
| `usageLimit` | No | Integer, minimum 1 |
| `startDate` | Yes | ISO date string |
| `expiryDate` | Yes | ISO date string; must be later than startDate |
| `isActive` | No | Boolean; defaults to true |

The authenticated admin is stored as `createdBy`. Duplicate codes return 409.

### 8.2 Validate coupon against cart

`POST /coupon/validate-coupon` — **Authenticated**

Request:

```json
{
  "code": "WELCOME10"
}
```

The controller reads `code` directly from the request body. The service validates coupon existence, active flag, date range, usage limit, and whether the user has already used it. It requires a non-empty cart and calculates the discount using the cart's stored `totalPrice`.

Successful response data:

```json
{
  "valid": true,
  "message": "Coupon is valid",
  "coupon": {
    "code": "WELCOME10",
    "discountPercentage": 10
  },
  "pricing": {
    "cartTotal": 1000,
    "discountAmount": 100,
    "finalTotal": 900
  }
}
```

Because this result has no top-level `data` or `pagination` property before interception, the entire object appears inside the global response envelope's `data`.

### 8.3 Apply coupon to cart

`POST /coupon/apply-coupon` — **Authenticated**

Request:

```json
{
  "code": "WELCOME10"
}
```

Validates the coupon, finds the user's cart, stores the applied coupon reference, discount amount, and final total, then saves the cart.

Response data contains:

```json
{
  "message": "Coupon applied to cart successfully",
  "cart": {}
}
```

### 8.4 Remove coupon from cart

`DELETE /coupon/remove-coupon` — **Authenticated**

No body. Removes the applied coupon from the current user's cart, sets the discount to zero, and sets final total to cart total.

Response data:

```json
{
  "message": "Coupon removed successfully",
  "cart": {}
}
```

### 8.5 List coupons

`GET /coupon?page=1&limit=10` — **ADMIN**

Returns paginated coupons, populating the creator's email and name.

### 8.6 Get coupon

`GET /coupon/:id` — **ADMIN**

Returns one coupon and populated creator. Invalid ObjectId returns 400; missing coupon returns 404.

### 8.7 Update coupon

`PATCH /coupon/update-coupon/:id` — **ADMIN**

**Content-Type:** `application/json`

All create fields are optional. The code is normalized to uppercase. The code cannot be changed after the coupon has been used. Expiry must remain after start date; a new usage limit cannot be lower than the current usage count. Duplicate code returns 409.

### 8.8 Delete coupon

`DELETE /coupon/delete-coupon/:id` — **ADMIN**

Removes the coupon reference and discount values from carts that currently use it, then deletes the coupon. Returns `{ "message": "Coupon deleted successfully" }` inside the response envelope.

**Pricing/concurrency note:** validation and application read cart/coupon state and save the cart in separate steps. The order service revalidates a coupon at order creation and consumes coupon usage during confirmation, but cart coupon application itself is not a single atomic transaction.

---

## 9. Review module

Base path: `{{BASE_URL}}/review`.

### 9.1 Create review

`POST /review/create-review` — **Authenticated**

Request:

```json
{
  "productId": "65f000000000000000000001",
  "rating": 5,
  "comment": "Excellent product and fast delivery."
}
```

| Field | Required | Validation |
| --- | --- | --- |
| `productId` | Yes | MongoDB ObjectId |
| `rating` | Yes | Integer, 1–5 |
| `comment` | Yes | Non-empty string |

The product must exist. A user may have only one review per product; this is checked in the service and enforced by a unique compound database index on `user + product`. The created review populates user and product.

**Purchase verification note:** the current implementation does not require a completed/delivered order before a review can be created.

### 9.2 List reviews

`GET /review?page=1&limit=10` — **Public**

Returns paginated reviews, newest first, with user and product populated. The user selection includes first name, last name, and email.

### 9.3 List reviews for a product

`GET /review/product/:productId?page=1&limit=10` — **Public**

Validates the product ID and verifies the product exists. Returns paginated reviews for that product, newest first.

### 9.4 Product rating summary

`GET /review/product/:productId/summary` — **Public**

Returns aggregated rating information.

Example:

```json
{
  "averageRating": 4.6,
  "totalReviews": 12,
  "ratingDistribution": {
    "1": 0,
    "2": 1,
    "3": 1,
    "4": 2,
    "5": 8
  }
}
```

When no reviews exist, average and counts are zero.

### 9.5 Get one review

`GET /review/:id` — **Public**

Returns one review with user and product populated. Invalid ID returns 400; missing review returns 404.

### 9.6 Update review

`PATCH /review/update-review/:id` — **Authenticated; owner only**

Request (both fields optional):

```json
{
  "rating": 4,
  "comment": "Updated review text."
}
```

Only the review owner can update it. Rating remains an integer from 1 to 5. Returns the updated review with user and product populated.

### 9.7 Delete review

`DELETE /review/delete-review/:id` — **Authenticated; owner only**

Deletes the review. A different user receives 403; missing review returns 404.

Response data:

```json
{
  "message": "Review deleted successfully"
}
```

---

## 10. Order module

Base path: `{{BASE_URL}}/order`.

### 10.1 Create order

`POST /order/create-order` — **Authenticated**

Request:

```json
{
  "items": [
    {
      "product": "65f000000000000000000001",
      "quantity": 2
    },
    {
      "product": "65f000000000000000000002",
      "quantity": 1
    }
  ],
  "shippingAddress": {
    "fullName": "Wagih Ahmed",
    "phone": "+201000000000",
    "address": "Street and building details",
    "city": "Zagazig"
  },
  "couponCode": "WELCOME10",
  "paymentMethod": "CASH",
  "notes": "Please call before delivery."
}
```

#### Request fields

| Field | Required | Validation |
| --- | --- | --- |
| `items` | Yes | Non-empty array |
| `items[].product` | Yes | MongoDB Product ID |
| `items[].quantity` | Yes | Integer, minimum 1 |
| `shippingAddress` | Yes | Nested object |
| `shippingAddress.fullName` | Yes | Non-empty string |
| `shippingAddress.phone` | Yes | Non-empty string |
| `shippingAddress.address` | Yes | Non-empty string |
| `shippingAddress.city` | Yes | Non-empty string |
| `couponCode` | No | Non-empty string when supplied |
| `paymentMethod` | Yes | `CASH` or `CARD` |
| `notes` | No | String, max 500 characters |

#### Pricing and stock behavior

The order service:
1. Loads the products from MongoDB; client-supplied prices are not accepted.
2. Verifies that every product exists.
3. Merges repeated product IDs and totals their quantities.
4. Checks current stock availability.
5. Calculates each product's discounted price from current product price/discount.
6. Saves item snapshots containing product reference, name, image, price, quantity, and subtotal.
7. Validates an optional coupon and calculates the discount against the current order subtotal.
8. Currently sets shipping cost to zero.
9. Creates an order with `orderStatus: PENDING` and `paymentStatus: PENDING`.

**Stock is not reserved or deducted during order creation.** Stock is deducted later when an admin confirms the order. Multiple pending orders can therefore be created against the same available stock; confirmation performs conditional stock updates in a MongoDB transaction, so an order can fail confirmation if stock is no longer sufficient.

The created order is returned inside `data`.

### 10.2 Confirm order

`POST /order/confirm-order/:id` — **ADMIN**

No request body.

The service starts a MongoDB transaction and:
- loads the order and requires `orderStatus = PENDING`;
- checks that stock has not already been deducted;
- conditionally decrements each product stock only when enough stock remains;
- consumes the associated coupon when present, checking active dates, usage limit, and prior use;
- sets `orderStatus = CONFIRMED`, `confirmedAt`, and `stockDeductedAt`.

All database operations in this workflow are executed in one MongoDB transaction. If any step fails, the transaction is rolled back.

Errors include 400 for non-pending orders, insufficient stock, already deducted stock, or invalid/unavailable coupon; 404 for missing order/product/coupon.

### 10.3 Cancel order

`PATCH /order/cancel/:id` — **Authenticated**

No request body. The service applies ownership and status rules:

| Caller | Cancellable statuses |
| --- | --- |
| Order owner (`USER`) | `PENDING`, `CONFIRMED` |
| Admin | `PENDING`, `CONFIRMED`, `PROCESSING` |

Cancellation runs in a MongoDB transaction. If stock had been deducted, it restores the product quantities. If coupon usage had been consumed, it restores coupon usage and removes the user from `usedBy`. The order is marked `CANCELLED` and `cancelledAt` is set.

Errors: 403 for a non-owner non-admin; 400 for unsupported status or inconsistent stock state; 404 for missing order/product/coupon.

### 10.4 List my orders

`GET /order/my-orders?page=1&limit=10` — **Authenticated**

Returns the current user's orders, newest first, with pagination.

### 10.5 List all orders

`GET /order?page=1&limit=10&status=PENDING&fromDate=2026-01-01T00:00:00.000Z&toDate=2026-12-31T23:59:59.000Z` — **ADMIN**

Query parameters:

| Query | Default | Validation |
| --- | --- | --- |
| `page` | 1 | Integer, minimum 1 |
| `limit` | 10 | Integer, 1–100 |
| `status` | — | One of the order statuses below |
| `fromDate` | — | ISO date string |
| `toDate` | — | ISO date string |

If both dates are supplied, `fromDate` must be less than or equal to `toDate`. Returns paginated orders newest first.

### 10.6 Get order by ID

`GET /order/:id` — **Authenticated**

Admins can retrieve any order. Regular users can retrieve only their own order. Invalid ID returns 400; an inaccessible/nonexistent order returns 404.

### 10.7 Order and payment enums

Order statuses:

- `PENDING`
- `CONFIRMED`
- `PROCESSING`
- `SHIPPED`
- `DELIVERED`
- `CANCELLED`

Payment methods:

- `CASH`
- `CARD`

Payment statuses:

- `PENDING`
- `PAID`
- `FAILED`
- `REFUNDED`

**Payment integration limitation:** the current code stores payment method and payment status fields but does not implement a card payment gateway, payment intent/session creation, verified payment webhook, or refund provider. An admin confirming an order is an order/inventory action; it is not proof that a CARD payment has succeeded.

---

## 11. Application endpoint

### Health/root response

`GET /` — **Public**

The route is defined by `AppController` and returns the application service's root response. It is a simple application endpoint, not a full dependency-health check for MongoDB, Redis, SMTP, and Cloudinary.

---

## 12. Cache behavior

Redis caching is applied to selected GET endpoints:

- `GET /category`
- `GET /category/:id`
- `GET /brand`
- `GET /brand/:id`
- `GET /product`
- `GET /product/:id`

The configured TTL is **300 seconds (5 minutes)**. Cache keys include the request URL and namespace. Admin users bypass cache. Category, brand, and product write controllers invalidate their corresponding cache namespace after successful operations.

Cart, coupon, review, and order endpoints are not decorated with this response cache in the inspected controllers.

---

## 13. Environment variables

The current source reads the following environment variable names:

| Variable | Used for |
| --- | --- |
| `PORT` | HTTP port; defaults to 3040 |
| `DB_URI` | MongoDB connection string |
| `REDIS_URL` | Redis connection string |
| `USER_ACCESS_SECRET` | USER access-token signing/verification |
| `USER_ACCESS_EXPIRATION` | USER access-token lifetime |
| `USER_REFRESH_SECRET` | USER refresh-token signing/verification |
| `USER_REFRESH_EXPIRATION` | USER refresh-token lifetime |
| `ADMIN_ACCESS_SECRET` | ADMIN access-token signing/verification |
| `ADMIN_ACCESS_EXPIRATION` | ADMIN access-token lifetime |
| `ADMIN_REFRESH_SECRET` | ADMIN refresh-token signing/verification |
| `ADMIN_REFRESH_EXPIRATION` | ADMIN refresh-token lifetime |
| `MAIL_USER` | Gmail SMTP username |
| `MAIL_PASS` | Gmail SMTP password/app password |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `GOOGLE_CLIENT_ID` | Google ID-token audience/client ID |
| `CORS_ORIGIN` | Comma-separated allowed origins |
| `COOKIE_SAME_SITE` | Optional cookie SameSite setting: `lax` or `none` |

In local development, configuration loads from `config/dev.env`. In production, provide the variables through the deployment environment. Never commit secrets.

---

## 14. Operational requirements and current limitations

1. **MongoDB transactions:** order confirmation and cancellation use multi-document transactions. MongoDB must run as a replica set or sharded cluster; a standalone MongoDB server does not support these transactions.
2. **Email delivery:** mail is sent synchronously through Gmail SMTP. The mail service catches/logs sending errors, so a successful API response does not necessarily prove successful delivery. No queue or retry worker is configured.
3. **OTP throttling:** no application-level rate limiter is currently attached to OTP resend.
4. **Optional authentication:** OptionalAuthGuard does not check the stored session like AuthGuard does. Do not use this as the only protection for sensitive operations.
5. **Review eligibility:** review creation checks that the product exists and prevents duplicate reviews per user/product, but it does not check for a delivered order.
6. **Cart price snapshot:** cart totals use stored cart item unit prices. Order creation recalculates against current product prices and is the final price source.
7. **Coupon atomicity:** coupon validation/application to a cart is not an atomic multi-document workflow. Coupon usage is checked and consumed again during order confirmation.
8. **Stock reservation:** stock is deducted at admin confirmation, not when the order is created.
9. **Payments:** CARD is an allowed payment method value, but no gateway/webhook/refund integration exists yet.
10. **Cloudinary cleanup:** image deletion is synchronous with the relevant service; no outbox or durable background retry worker exists.

These notes are intentionally explicit so client developers do not rely on behavior that is not implemented yet.

---

## 15. Related files

- [Project README](../README.md)
- [Authentication controller](../src/auth/auth.controller.ts)
- [Product controller](../src/product/product.controller.ts)
- [Cart controller](../src/cart/cart.controller.ts)
- [Coupon controller](../src/coupon/coupon.controller.ts)
- [Review controller](../src/review/review.controller.ts)
- [Order controller](../src/order/order.controller.ts)
