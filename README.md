# Prestige Planner Mobile

## Current status

- React Native + Expo + TypeScript skeleton.
- This repository is the Phase 12 Mobile Skeleton only; no business feature is implemented.
- The skeleton exists only to validate installation, lint, TypeScript, Expo configuration, bundle export and repository boundaries.
- This phase does not implement an application flow, API call or mock success response.

## Repository boundary

- Mobile is an independent repository at `D:\prestige-planner\prestige-planner-mobile`.
- The Gateway is the only future backend entry point.
- Mobile must never call a service directly or call the Legacy Monolith.
- Mobile does not access PostgreSQL, Redis, Kafka or object storage.
- No Axios, TanStack Query, Redux, Zustand or networking library is installed in Phase 12.

## Contract source

Official contract source:

`D:\prestige-planner\prestige-planner-backend\contracts\openapi`

Gateway contract:

`D:\prestige-planner\prestige-planner-backend\contracts\openapi\gateway-service.yaml`

Service OpenAPI files describe their service-owned contracts. Mobile still calls every endpoint through the Gateway. Contracts are not copied manually into this repository. Mobile must not invent endpoints. A generated client may be evaluated in a future Mobile development phase.

## Environment

- `EXPO_PUBLIC_GATEWAY_URL` is the only backend URL configuration.
- `/api/v1` is normalized exactly once by `src/config/gateway.ts`.
- `EXPO_PUBLIC_*` values are public and must never contain secrets.
- Local example: `http://localhost:8080`.
- Android emulator may use `http://10.0.2.2:8080` in a local environment.
- A physical device must use a Gateway address reachable from that device.
- Staging and production must use an HTTPS Gateway.

Phase 12 contains no authentication or token storage. Future token storage must use the operating system secure storage.

## Security

There are no backend, payment or QR secrets in this repository. Do not add JWT signing secrets, payment/Stripe secrets, webhook secrets, QR signing secrets, database credentials, Kafka credentials, AWS/S3 secrets, SMTP/SendGrid secrets, admin credentials or internal service tokens. Never put a secret in an `EXPO_PUBLIC_*` variable.

## Out of scope

The following are intentionally not implemented: login, registration, OTP, profile, event discovery, event detail, registration, checkout, payment, ticket wallet, QR display, QR scanner, push notification, Chat, AI, Marketplace, deep links, offline mode, business navigation, database/local persistence, API clients, API calls and native features.

## Commands

```powershell
npm ci
npm run lint
npm run typecheck
npm run check:boundary
npm run audit:policy
npx expo-doctor
npm run export
```

`audit:policy` permits only the two temporary upstream `image-size` advisories
`GHSA-w3rx-r6r6-pgpr` and `GHSA-5p2g-fcmc-qvqq`; any new advisory or any
critical finding fails the gate.

For a local bundle check in PowerShell:

```powershell
$env:EXPO_PUBLIC_GATEWAY_URL = 'http://localhost:8080'
npm run export
Remove-Item Env:EXPO_PUBLIC_GATEWAY_URL
```

Export output is ignored by Git. Do not run prebuild, create `android/` or `ios/`, run `eas build:configure`, create `eas.json`, log in to Expo/EAS or create signing credentials in Phase 12.

## EAS decision

EAS Build is not configured in Phase 12. No APK, AAB or IPA is created. EAS account, app identifier, signing, preview/production profiles and the store pipeline are deferred. Phase 12 only validates the Expo production bundle.
