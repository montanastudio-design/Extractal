---
name: NestJS Import Quirks
description: Known TypeScript import issues in the Gravity Zero NestJS backend
---

# NestJS Import Quirks

## compression
Use default import: `import compression from 'compression'`
NOT: `import * as compression from 'compression'`
**Why:** TypeScript strict mode rejects namespace-style imports for modules with default exports.

## jsonwebtoken
Do NOT add jsonwebtoken as a dependency. Use `@nestjs/jwt`'s `JwtService` directly for both access and refresh tokens. Instantiate a new JwtService({ secret, signOptions }) inline for the refresh token.
**Why:** Avoids an extra dep, and `@nestjs/jwt` is already installed.

## How to apply
When adding new middleware/utility packages, prefer default imports. Check if @nestjs already provides a wrapper before adding the raw package.
