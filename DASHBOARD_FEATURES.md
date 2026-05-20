# Rafftar — Dashboard Feature Requirements & SDK Implementation Guide

This document covers what to build in all six dashboards, which service owns each
feature, and exactly how the `rafttar-auth-sdk` is used in each service.

> **v2.0.0 Breaking Change:** Platform `seller` is retired. Replaced by `supplier`,
> `factory`, `onboarding`, and `warehouse`. All `has_seller_access` references are gone.
> Use `has_supplier_access` / `has_factory_access` instead.

---

## SDK Integration Pattern (applies to all services)

Every microservice (Catalog, RFQ, Warehouse, Supplier, Finance, etc.) follows this
identical pattern. The auth server is only called for login/register/OTP. After that,
JWTs are verified locally.

```typescript
// In every microservice — install once, use everywhere
import { RafttaarAuth } from 'rafttar-auth-sdk';

const auth = new RafttaarAuth({
  baseURL:   process.env.AUTH_SERVER_URL,    // auth server base URL
  platform:  'supplier',                     // this service's platform
  jwtSecret: process.env.JWT_SECRET,
  jwtIssuer: 'rafttar-auth',                 // optional, default: 'rafttar-auth'
  permissionCache: { ttlMs: 60_000, maxSize: 1_000 },
});

// On every protected route — strict platform enforcement:
router.get('/rfqs', auth.requireAuth('supplier'), handler);
// req.user is now set: { sub, email, orgId, sessionId, aud,
//                        hasSupplierAccess, hasBuyerAccess, hasFactoryAccess,
//                        hasAdminAccess, hasWarehouseAccess, hasOnboardingAccess }

// Simple permission check via middleware (uses LRU cache, 60s TTL):
router.post('/products',
  auth.requireAuth('supplier'),
  auth.requirePermission('catalog', 'write'),
  handler,
);

// Manual permission check — when you need dept-scoped or dynamic checks (Gate 4–5):
const result = await auth.permission.check({
  moduleKey:            'rfq',
  actionKey:            'approve',
  resourceDepartmentId: rfq.departmentId,   // Gate 4: hierarchical dept scope
  targetUserId:         rfq.createdByUserId, // Gate 5: manage-up prevention
});
if (!result.allowed) return res.status(403).json({ error: 'Forbidden' });
```

### JWT verification is local (zero latency)
`auth.requireAuth()` never calls the auth server. It verifies the JWT signature, `iss`,
`aud`, and `exp` using the shared `jwtSecret`. No network call = zero extra latency per request.

### Permission check is remote (only when needed)
`auth.permission.check()` calls `POST /permissions/check` on the auth server.
This runs all 5 gates. `auth.requirePermission()` middleware wraps this with a local
LRU cache (configurable TTL/size) to avoid repeat calls for the same user + action.

### Admin access check
`req.user.hasAdminAccess === true` in the JWT short-circuits all gates. Check this flag
locally before calling `permission.check`. No network call needed for admin bypass.

### Invalidating the permission cache
```typescript
// After role change — invalidate that user's cached permissions
auth.permissionCache?.invalidateUser(userId);

// After bulk permission update — wipe entire cache
auth.permissionCache?.clear();
```

---

## Admin Dashboard (Internal)

Audience: `rafftar-admin`
Users: Platform superadmins, internal Rafftar staff
Auth Server endpoint: `POST /auth/login` with `platform: admin`

### Authentication
- Login with email + password
- OTP-based 2FA (optional, enforced by org policy)
- `req.user.hasAdminAccess === true` required on all admin routes
- Session management: view all active sessions, revoke individual sessions

### Organization Management
Service: **Auth Server** (`/admin/organizations`)

| Feature | Endpoint | RBAC |
|---|---|---|
| List all organizations | `GET /admin/organizations` | `hasAdminAccess` |
| View org details | `GET /admin/organizations/:id` | `hasAdminAccess` |
| Update org status | `PUT /admin/organizations/:id` | `hasAdminAccess` |
| Suspend org | `PATCH /admin/organizations/:id/suspend` | `hasAdminAccess` |
| Close org | `PATCH /admin/organizations/:id/close` | `hasAdminAccess` |
| View org modules | `GET /organizations/:id/modules` | `hasAdminAccess` |
| Enable module for org | `POST /organizations/:id/modules` | `hasAdminAccess` |
| Disable module for org | `DELETE /organizations/:id/modules/:moduleId` | `hasAdminAccess` |

### User Management
Service: **Auth Server** (`/admin/users`)

| Feature | Endpoint | RBAC |
|---|---|---|
| List all users | `GET /admin/users` | `hasAdminAccess` |
| View user profile | `GET /admin/users/:id` | `hasAdminAccess` |
| Activate/deactivate user | `PATCH /admin/users/:id/status` | `hasAdminAccess` |
| View user sessions | `GET /admin/users/:id/sessions` | `hasAdminAccess` |
| Revoke user sessions | `DELETE /admin/users/:id/sessions` | `hasAdminAccess` |
| View user's effective permissions | `GET /admin/permissions/effective/:userId` | `hasAdminAccess` |
| View user's role assignments | `GET /users/:id/roles` | `hasAdminAccess` |

### RBAC Management
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| List/create/edit global roles | `/roles` CRUD | System roles are read-only |
| Assign permissions to role | `POST /roles/:id/permissions` | Bulk upsert |
| List all modules | `GET /modules` | |
| Toggle module active status | `PUT /modules/:id` | Global kill switch |
| List all actions | `GET /actions` | |

### Department & Team Management (per org)
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| View org department tree | `GET /organizations/:id/departments/tree` | |
| Create/update/reparent dept | Departments CRUD | |
| View org teams | `GET /organizations/:id/teams` | |
| Create/archive teams | Teams CRUD | |
| Add/remove team members | `POST /organizations/:id/teams/:id/members` | |

### Onboarding & KYC Review
Service: **Supplier Service**
SDK usage: `auth.requireAuth('admin')` on all routes

| Feature | SDK call | RBAC |
|---|---|---|
| List pending onboarding | `GET /admin/onboarding/pending` | `hasAdminAccess` |
| View onboarding details | `GET /admin/onboarding/:id` | `hasAdminAccess` |
| Approve as supplier | `PUT /admin/onboarding/:id/approve` | `hasAdminAccess` |
| Approve as factory | `PUT /admin/onboarding/:id/approve` | `hasAdminAccess` |
| Reject with reason | `PUT /admin/onboarding/:id/reject` | `hasAdminAccess` |
| Request more info | `POST /admin/onboarding/:id/request-info` | `hasAdminAccess` |

```typescript
// In Supplier Service — approve onboarding
// After approval: hasSupplierAccess=true (or hasFactoryAccess=true),
//                 status='active', hasOnboardingAccess=false, isActive=true
router.put('/admin/onboarding/:id/approve',
  auth.requireAuth('admin'),
  (req, res, next) => {
    if (!req.user!.hasAdminAccess) return res.status(403).json({ error: 'Forbidden' });
    next();
  },
  approveHandler,
);
```

SDK shortcut (admin dashboard calling auth server directly):
```typescript
import { RafttaarAuth } from 'rafttar-auth-sdk';

const adminSdk = new RafttaarAuth({ baseURL: process.env.AUTH_SERVER_URL });

// Approve — grants supplier access
await adminSdk.user.approveOnboarding(userId, {
  grantSupplierAccess: true,
  grantFactoryAccess:  false,
});

// Reject
await adminSdk.user.rejectOnboarding(userId, { reason: 'Incomplete documents' });

// Invalidate permission cache after access change
adminSdk.permissionCache?.invalidateUser(userId);
```

### Factory Verification
Service: **Supplier Service**
SDK: same as above

| Feature | Notes |
|---|---|
| List factories | Filter by verified/unverified |
| View factory details | Documents, capacity, audit history |
| Verify factory | Sets verified status |

### Catalog Administration
Service: **Catalog Service**
SDK: `auth.requireAuth('admin')`

| Feature | RBAC |
|---|---|
| Browse all catalogs | `hasAdminAccess` bypass |
| Create catalog template | `hasAdminAccess` bypass |
| Edit/delete catalog | `hasAdminAccess` bypass |

### Audit Logs
Service: **Auth Server**

| Feature | Endpoint |
|---|---|
| Browse audit trail | `GET /admin/audit?action=&from=&to=&orgId=` |
| View single audit entry | `GET /admin/audit/:id` |
| Export audit log | `GET /admin/audit/export` (CSV/JSON) |

### Dashboard Stats
Service: **Admin BFF (API Gateway)**
This service aggregates across multiple services and is NOT the auth server.

| Feature | Aggregates from |
|---|---|
| Platform stats | Auth server + RFQ service + Order service |
| Recent activity feed | Audit logs + RFQ events + Order events |
| Organization health scores | Multiple services |

---

## Buyer Dashboard

Audience: `rafftar-buyer`
Users: Procurement managers, buyers, analysts
Auth Server endpoint: `POST /auth/login` with `platform: buyer`
`has_buyer_access: true` required on the user row

### Authentication & Profile
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| Register | `POST /auth/register` | Buyer-specific onboarding flow |
| Login with email+password | `POST /auth/login` | Returns `rafftar-buyer` JWT |
| OTP-based login | `POST /auth/send-otp` + `/auth/verify-otp` | Phone-based |
| Refresh token | `POST /auth/refresh` | Per-platform rotation |
| Logout | `POST /auth/logout` | Revokes current session |
| View profile | `GET /auth/me` | |
| Update profile | `PUT /auth/me` | Name, phone, avatar |
| Change password | `PUT /auth/change-password` | |
| Forgot/reset password | `POST /auth/forgot-password` + `/auth/reset-password` | |
| Setup password (invited) | `POST /auth/setup-password` | For invited staff |
| View active sessions | `GET /sessions` | Shows buyer sessions only |
| Revoke a session | `DELETE /sessions/:id` | |

### Organization Profile
Service: **Auth Server** (if org_owner)

| Feature | Notes |
|---|---|
| View org details | Buyer's own organization |
| Update org profile | name, logo, address — org_owner only |
| Invite staff members | `POST /auth/invite` with `platform_access: buyer` |
| View/manage departments | Own org's department tree |
| View/manage teams | Own org's teams |

### My Role & Permissions
Service: **Auth Server**

| Feature | Notes |
|---|---|
| View my roles | What roles am I assigned? |
| View my effective permissions | What can I actually do? |
| View my department | Which dept am I in? |
| View my teams | Which teams am I part of? |

### RFQ (Request for Quotation)
Service: **RFQ Service**
SDK: `auth.requireAuth('buyer')`

| Feature | SDK permission check | Minimum role |
|---|---|---|
| Create RFQ | `moduleKey: 'rfq', actionKey: 'write'` | Staff |
| List my RFQs | `moduleKey: 'rfq', actionKey: 'read'` | Read Only |
| View RFQ details | `moduleKey: 'rfq', actionKey: 'read'` | Read Only |
| Edit RFQ (draft only) | `moduleKey: 'rfq', actionKey: 'write'` | Staff |
| Cancel RFQ | `moduleKey: 'rfq', actionKey: 'write'` | Staff |
| Approve RFQ (dept mgr) | `moduleKey: 'rfq', actionKey: 'approve'` + `resourceDepartmentId` | Dept Manager |
| View RFQ responses | `moduleKey: 'rfq', actionKey: 'read'` | Staff |
| Award an RFQ | `moduleKey: 'rfq', actionKey: 'award'` | Org Admin |
| Export RFQ data | `moduleKey: 'rfq', actionKey: 'export'` | Org Admin |

```typescript
// In RFQ Service — approve requires dept scope check (Gate 4)
router.put('/rfqs/:id/approve',
  auth.requireAuth('buyer'),
  async (req, res) => {
    const rfq = await rfqRepo.findById(req.params.id);
    const result = await auth.permission.check({
      moduleKey:            'rfq',
      actionKey:            'approve',
      resourceDepartmentId: rfq.departmentId, // Gate 4: must have role covering this dept
    });
    if (!result.allowed) return res.status(403).json({ error: 'Forbidden' });
    // proceed with approval
  },
);
```

### Product Catalog (Browse)
Service: **Catalog Service**
SDK: `auth.requireAuth('buyer')`

| Feature | Permission check |
|---|---|
| Browse catalog | `moduleKey: 'catalog', actionKey: 'read'` |
| Search products | `moduleKey: 'catalog', actionKey: 'read'` |
| Save to favorites | No permission check (local state) |
| Request quote for product | Triggers RFQ creation |

### Orders
Service: **Order Service**
SDK: `auth.requireAuth('buyer')`

| Feature | Permission check |
|---|---|
| View purchase orders | `moduleKey: 'orders', actionKey: 'read'` |
| Create purchase order | `moduleKey: 'orders', actionKey: 'write'` |
| Approve purchase order | `moduleKey: 'orders', actionKey: 'approve'` + `resourceDepartmentId` |
| Track delivery status | `moduleKey: 'orders', actionKey: 'read'` |
| Raise dispute/issue | `moduleKey: 'orders', actionKey: 'write'` |

### Auctions
Service: **Auction Service**
SDK: `auth.requireAuth('buyer')`

| Feature | Permission check |
|---|---|
| View active auctions | `moduleKey: 'auction', actionKey: 'read'` |
| Place bid | `moduleKey: 'auction', actionKey: 'bid'` |
| View my bids | `moduleKey: 'auction', actionKey: 'read'` |

### Finance & Invoices
Service: **Finance Service**
SDK: `auth.requireAuth('buyer')`

| Feature | Permission check |
|---|---|
| View invoices | `moduleKey: 'finance', actionKey: 'read'` |
| Approve invoice | `moduleKey: 'finance', actionKey: 'approve'` |
| Download statement | `moduleKey: 'finance', actionKey: 'export'` |
| View payment history | `moduleKey: 'finance', actionKey: 'read'` |

### Reports & Analytics
Service: **Reports Service**
SDK: `auth.requireAuth('buyer')`

| Feature | Permission check |
|---|---|
| Spend analytics | `moduleKey: 'reports', actionKey: 'read'` |
| Supplier performance | `moduleKey: 'reports', actionKey: 'read'` |
| Export reports | `moduleKey: 'reports', actionKey: 'export'` |

---

## Onboarding Dashboard

Audience: `rafftar-onboarding`
Users: New applicants registering as supplier or factory
Auth Server endpoint: `POST /auth/login` with `platform: onboarding`
`has_onboarding_access: true` required — set automatically on register via this platform

**User lifecycle:**
1. Registers on Onboarding Dashboard → `hasOnboardingAccess=true`, `status='pending_approval'`, `isActive=false`
2. Admin reviews KYC documents
3. Admin approves → `hasSupplierAccess=true` (or `hasFactoryAccess=true`), `status='active'`, `hasOnboardingAccess=false`, `isActive=true`
4. User redirected to Supplier Dashboard or Factory Dashboard

### Authentication & Registration
Service: **Auth Server**

| Feature | Endpoint | Notes |
|---|---|---|
| Register | `POST /auth/register` | Sets `hasOnboardingAccess=true`, `status='pending_approval'` |
| Login | `POST /auth/login` | Returns `rafftar-onboarding` JWT |
| View profile | `GET /auth/me` | |
| Update profile | `PUT /auth/me` | |

### KYC & Onboarding Flow
Service: **Supplier Service / Onboarding Service**
SDK: `auth.requireAuth('onboarding')`

| Feature | Notes |
|---|---|
| Submit KYC documents | Upload business registration, tax cert, etc. |
| View KYC status | `pending_approval` / Under review / `active` / Rejected |
| Respond to info requests | Admin can request additional information |
| Get notified of approval | Email/SMS via auth server notification system |

### Post-Approval Redirect
```typescript
// In Onboarding Dashboard (React)
import { useAuth } from 'rafttar-auth-sdk/react';

function PendingPage() {
  const { user } = useAuth();

  // Poll or listen for status change after admin approval
  useEffect(() => {
    if (user?.hasSupplierAccess) {
      window.location.href = 'https://supplier.rafttar.com';
    } else if (user?.hasFactoryAccess) {
      window.location.href = 'https://factory.rafttar.com';
    }
  }, [user]);

  return <p>Application under review — status: {user?.status}</p>;
}
```

---

## Supplier Dashboard

Audience: `rafftar-supplier`
Users: Approved supplier owners, sales managers, vendor staff
Auth Server endpoint: `POST /auth/login` with `platform: supplier`
`has_supplier_access: true` required on the user row (set by admin after onboarding approval)

### Authentication & Profile
Same as Buyer — all auth endpoints are shared on the auth server.
`platform: supplier` in login request returns `rafftar-supplier` JWT.

### Organization Profile
Service: **Auth Server**

| Feature | Notes |
|---|---|
| View supplier org profile | Company details, verification status |
| Update org profile | org_owner only |
| Invite staff | `POST /auth/invite` with `platform_access: supplier` |
| Manage staff roles | Assign `Sales Manager`, `Catalog Manager`, etc. |
| Department management | Create Finance, Sales, Ops departments |
| Team management | "RFQ Response Team", "Catalog Team" |

### Staff Role Assignment
Service: **Auth Server**
A supplier org admin manages their own staff's roles and department scoping.

```typescript
// Supplier org admin assigns Sales Manager role scoped to Sales dept
POST /users/:userId/roles
{
  "roleId": "sales-manager-role-id",
  "departmentId": "sales-dept-id",   // Gate 4 scope
  "expiresAt": null                   // permanent
}
// This user can now only operate within the Sales dept
```

### RFQ Response (Bidding)
Service: **RFQ Service**
SDK: `auth.requireAuth('supplier')`

| Feature | Permission check |
|---|---|
| View open RFQs | `moduleKey: 'rfq', actionKey: 'read'` |
| Submit bid/quote | `moduleKey: 'rfq', actionKey: 'bid'` |
| Edit quote (before deadline) | `moduleKey: 'rfq', actionKey: 'write'` |
| View bid history | `moduleKey: 'rfq', actionKey: 'read'` |
| View awarded RFQs | `moduleKey: 'rfq', actionKey: 'read'` |
| Accept/decline award | `moduleKey: 'rfq', actionKey: 'write'` |

### Product Catalog Management
Service: **Catalog Service**
SDK: `auth.requireAuth('supplier')`

| Feature | Permission check |
|---|---|
| Create product listing | `moduleKey: 'catalog', actionKey: 'write'` |
| Edit product details | `moduleKey: 'catalog', actionKey: 'write'` |
| Set pricing | `moduleKey: 'catalog', actionKey: 'write'` |
| Upload product images | `moduleKey: 'catalog', actionKey: 'write'` |
| Publish/unpublish | `moduleKey: 'catalog', actionKey: 'write'` |
| View catalog analytics | `moduleKey: 'catalog', actionKey: 'read'` |

### Order Fulfillment
Service: **Order Service**
SDK: `auth.requireAuth('supplier')`

| Feature | Permission check | Notes |
|---|---|---|
| View incoming orders | `moduleKey: 'orders', actionKey: 'read'` | |
| Accept order | `moduleKey: 'orders', actionKey: 'write'` | |
| Update fulfillment status | `moduleKey: 'orders', actionKey: 'write'` | |
| Mark dispatched | `moduleKey: 'orders', actionKey: 'write'` | |
| Upload dispatch documents | `moduleKey: 'orders', actionKey: 'write'` | |
| View order disputes | `moduleKey: 'orders', actionKey: 'read'` | |
| Respond to disputes | `moduleKey: 'orders', actionKey: 'write'` | |

### Auction (as supplier)
Service: **Auction Service**
SDK: `auth.requireAuth('supplier')`

| Feature | Permission check |
|---|---|
| Create reverse auction | `moduleKey: 'auction', actionKey: 'write'` |
| Award bidder | `moduleKey: 'auction', actionKey: 'award'` |
| View auction results | `moduleKey: 'auction', actionKey: 'read'` |

### Finance (supplier side)
Service: **Finance Service**
SDK: `auth.requireAuth('supplier')`

| Feature | Permission check |
|---|---|
| View payment receipts | `moduleKey: 'finance', actionKey: 'read'` |
| View outstanding invoices | `moduleKey: 'finance', actionKey: 'read'` |
| Export financial reports | `moduleKey: 'finance', actionKey: 'export'` |

### Reports & Analytics
Service: **Reports Service**
SDK: `auth.requireAuth('supplier')`

| Feature | Permission check |
|---|---|
| Revenue analytics | `moduleKey: 'reports', actionKey: 'read'` |
| Order fulfillment rates | `moduleKey: 'reports', actionKey: 'read'` |
| Buyer activity report | `moduleKey: 'reports', actionKey: 'read'` |
| Export reports | `moduleKey: 'reports', actionKey: 'export'` |

---

## Factory Dashboard

Audience: `rafftar-factory`
Users: Factory owners, production managers, factory staff
Auth Server endpoint: `POST /auth/login` with `platform: factory`
`has_factory_access: true` required on the user row (set by admin after onboarding approval)

### Authentication & Profile
Same as Buyer — all auth endpoints shared on auth server.
`platform: factory` in login request returns `rafftar-factory` JWT.

### Organization Profile
Service: **Auth Server**

| Feature | Notes |
|---|---|
| View factory org profile | Company details, factory verification status |
| Update org profile | org_owner only |
| Invite staff | `POST /auth/invite` with `platform_access: factory` |
| Manage staff roles | Assign `Production Manager`, `QA Lead`, etc. |
| Department management | Create Production, QA, Logistics departments |
| Team management | "Line 1 Team", "QA Team" |

### Factory Management
Service: **Supplier Service**
SDK: `auth.requireAuth('factory')`

| Feature | Permission check |
|---|---|
| View factory details | `moduleKey: 'onboarding', actionKey: 'read'` |
| Update factory capacity | `moduleKey: 'onboarding', actionKey: 'write'` |
| Upload certifications | `moduleKey: 'onboarding', actionKey: 'write'` |
| View factory verification status | `moduleKey: 'onboarding', actionKey: 'read'` |

### Production Orders
Service: **Order Service**
SDK: `auth.requireAuth('factory')`

| Feature | Permission check | Notes |
|---|---|---|
| View incoming production orders | `moduleKey: 'orders', actionKey: 'read'` | |
| Accept production order | `moduleKey: 'orders', actionKey: 'write'` | |
| Update production status | `moduleKey: 'orders', actionKey: 'write'` | |
| Approve production order (manager) | `moduleKey: 'orders', actionKey: 'approve'` + `resourceDepartmentId` | Dept Manager |
| Upload QC / dispatch documents | `moduleKey: 'orders', actionKey: 'write'` | |
| View disputes | `moduleKey: 'orders', actionKey: 'read'` | |

```typescript
// In Order Service — production approve with dept scope
router.put('/production/:id/approve',
  auth.requireAuth('factory'),
  async (req, res) => {
    const order = await orderRepo.findById(req.params.id);
    const result = await auth.permission.check({
      moduleKey:            'orders',
      actionKey:            'approve',
      resourceDepartmentId: order.departmentId, // Gate 4
    });
    if (!result.allowed) return res.status(403).json({ error: 'Forbidden' });
  },
);
```

### Finance (factory side)
Service: **Finance Service**
SDK: `auth.requireAuth('factory')`

| Feature | Permission check |
|---|---|
| View payment receipts | `moduleKey: 'finance', actionKey: 'read'` |
| View outstanding invoices | `moduleKey: 'finance', actionKey: 'read'` |
| Export financial reports | `moduleKey: 'finance', actionKey: 'export'` |

### Reports & Analytics
Service: **Reports Service**
SDK: `auth.requireAuth('factory')`

| Feature | Permission check |
|---|---|
| Production capacity reports | `moduleKey: 'reports', actionKey: 'read'` |
| Order fulfillment rates | `moduleKey: 'reports', actionKey: 'read'` |
| Export reports | `moduleKey: 'reports', actionKey: 'export'` |

---

## Warehouse Dashboard

Audience: `rafftar-warehouse`
Users: Warehouse staff — created by admin via `createWarehouseUser` (no self-registration)
Auth Server endpoint: `POST /auth/login` with `platform: warehouse`
`has_warehouse_access: true` required on the user row

### User Creation (Admin only)
```typescript
// Admin creates warehouse users — no self-registration on this platform
await adminSdk.user.createWarehouseUser({
  email:       'staff@warehouse.com',
  firstName:   'John',
  lastName:    'Doe',
  warehouseId: 'wh-uuid',
});
```

### Warehouse Management
Service: **Warehouse Service**
SDK: `auth.requireAuth('warehouse')`, `resourceDepartmentId` = warehouse dept

```typescript
// Warehouse staff can only access their scoped warehouse dept (Gate 4)
router.post('/warehouses/:id/stock',
  auth.requireAuth('warehouse'),
  async (req, res) => {
    const warehouse = await warehouseRepo.findById(req.params.id);
    const result = await auth.permission.check({
      moduleKey:            'warehouse',
      actionKey:            'write',
      resourceDepartmentId: warehouse.departmentId, // Gate 4: warehouse staff only
    });
    if (!result.allowed) return res.status(403).json({ error: 'Forbidden' });
    // proceed
  },
);
```

| Feature | Permission check | Notes |
|---|---|---|
| Manage stock levels | `moduleKey: 'warehouse', actionKey: 'write'` | Dept scoped |
| Stock in/out tracking | `moduleKey: 'warehouse', actionKey: 'write'` | |
| View inventory reports | `moduleKey: 'warehouse', actionKey: 'read'` | |
| Manage warehouse locations | `moduleKey: 'warehouse', actionKey: 'write'` | |
| Mark order dispatched | `moduleKey: 'warehouse', actionKey: 'write'` | |
| Upload dispatch documents | `moduleKey: 'warehouse', actionKey: 'write'` | |

---

## Role → Dashboard Feature Mapping

| Role | Admin | Buyer | Supplier | Factory | Warehouse |
|---|---|---|---|---|---|
| Super Admin | Full access | N/A | N/A | N/A | N/A |
| Org Owner | Manage their org | All buyer features | All supplier features | All factory features | N/A |
| Org Admin | Manage org users/RBAC | Manage staff, invite, assign roles | Manage staff, invite, assign roles | Manage staff, invite, assign roles | N/A |
| Dept Manager | View their dept | Approve RFQs/orders for their dept | Manage catalog/RFQ for their dept | Approve production orders for their dept | Manage stock for their warehouse |
| Staff | N/A | Create/edit RFQs, place orders | Submit quotes, update catalog | Update production status | Stock in/out |
| Read Only | N/A | View only | View only | View only | View only |

---

## Module → Service Mapping

| Module Key | Service | Platforms |
|---|---|---|
| `rfq` | RFQ Service | buyer (create), supplier (respond) |
| `orders` | Order Service | buyer (create), supplier (fulfill), factory (production) |
| `catalog` | Catalog Service | buyer (browse), supplier (manage) |
| `auction` | Auction Service | buyer and supplier |
| `warehouse` | Warehouse Service | warehouse, supplier (dispatch) |
| `kyc` | Supplier/Onboarding Service | onboarding + admin review |
| `onboarding` | Supplier/Onboarding Service | factory registration + management |
| `finance` | Finance Service | buyer, supplier, factory |
| `reports` | Reports Service | buyer, supplier, factory |
| `rbac` | Auth Server | admin only — managing roles/permissions |

---

## Key SDK Patterns Summary

```typescript
// 1. Local JWT verification (zero latency — no auth server call)
auth.requireAuth('buyer')         // strict: 403 if audience mismatch
auth.verifyAuth                   // lax: sets req.user, no platform enforcement

// 2. Admin access check (local — no network call)
if (!req.user!.hasAdminAccess) return res.status(403).json({ error: 'Forbidden' });

// 3. Module + action permission check via middleware (uses LRU cache)
auth.requirePermission('rfq', 'write')

// 4. Dept-scoped permission check (Gate 4 — hierarchical, calls auth server)
await auth.permission.check({ moduleKey, actionKey, resourceDepartmentId })

// 5. Manage-up prevention (Gate 5)
await auth.permission.check({ moduleKey, actionKey, targetUserId })

// 6. Module enabled for org (Gate 3 — included automatically in permission.check)
// No separate call needed — Gate 3 runs inside permission.check on the auth server

// 7. Org module enablement check without permission (e.g. feature toggle)
const { enabled } = await auth.modules.checkForOrg(orgId, moduleKey);
// → calls GET /organizations/:orgId/modules/:moduleKey/check on auth server

// 8. Invalidate permission cache after role/access changes
auth.permissionCache?.invalidateUser(userId);  // after single user role change
auth.permissionCache?.clear();                  // after bulk permission update
```
