---
name: Gravity Zero Architecture
description: Phase 1 foundation architecture decisions for the Gravity Zero enterprise platform
---

# Gravity Zero — Phase 1 Architecture

## Stack
- **Backend**: NestJS v10 + TypeScript + Prisma v5 + PostgreSQL
- **Frontend**: React + Vite + TailwindCSS v4 + shadcn/ui + Wouter router
- **Auth**: JWT (15m access, 30d refresh via @nestjs/jwt — NOT jsonwebtoken package)

## Key Decisions

**API routing**: `setGlobalPrefix('api')` + URI versioning → routes at `/api/v1/...`

**JWT**: Both access and refresh tokens generated via `@nestjs/jwt` (JwtService). Do NOT add `jsonwebtoken` as a dep — instantiate a second JwtService with the refresh secret for refresh tokens.

**compression import**: Must use `import compression from 'compression'` (default), NOT `import * as compression`.

**Prisma schema location**: `artifacts/api-server/prisma/schema.prisma` (not project root). All prisma scripts use `--schema prisma/schema.prisma`.

**JWT secrets**: Written to `artifacts/api-server/.env` (local file, not global env secrets). ConfigModule.forRoot() loads it automatically.

**Seed credentials**: email `admin@gravityzero.io`, password `GravityZero@2024!`

**RBAC model**: User → UserUnit (userId, unitId, roleId) → Role → RolePermission → Permission. `unitId` is a string (Phase 2 will have a Unit model).

## Ports
- API server: 8080 (reads PORT env)
- Frontend (gravity-zero): 25263

## Module Stubs
All 17 Phase 2 modules scaffolded at `artifacts/api-server/src/{module-name}/`. Each has module/controller/service/repository/dto files. Services have Phase 2 placeholder implementations.

**Why:** So the app.module.ts can import them all and they're ready for Phase 2 without restructuring.
