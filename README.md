# Server (Node.js/Express)

## Setup
1. npm install
2. Copy `.env.example` to `.env` and set values
3. npm run dev

## API Prefix
- All endpoints are prefixed with `/api`

## Endpoints
- POST /api/auth/login
- GET /api/files
- GET /api/files/:id
- Admin:
  - GET /api/admin/users
  - POST /api/admin/users
  - DELETE /api/admin/users/:id
  - POST /api/admin/import-users
  - POST /api/admin/upload
  - GET /api/admin/files
  - PUT /api/admin/files/:id
  - DELETE /api/admin/files/:id
