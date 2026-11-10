# Prestige Planner Mobile

React Native, Expo and TypeScript foundation for the Prestige Planner mobile application. The current repository validates the application shell, Expo configuration, build export and backend-boundary policy; business flows are planned but not implemented yet.

## Architecture boundary

- The API Gateway is the only backend entry point.
- Mobile must not call an individual microservice directly.
- Mobile does not access PostgreSQL, Redis, Kafka or object storage.
- Official API contracts live in `../prestige-planner-backend/contracts/openapi`.
- `src/config/gateway.ts` validates and normalizes the configured Gateway URL.

## Environment

`EXPO_PUBLIC_GATEWAY_URL` is the only backend URL exposed to the application:

```dotenv
EXPO_PUBLIC_GATEWAY_URL=http://localhost:8080
```

Android Emulator can use `http://10.0.2.2:8080`. A physical device needs a Gateway address reachable from the local network. Staging and production must use HTTPS.

Values prefixed with `EXPO_PUBLIC_` are public. Never place JWT signing keys, payment secrets, database credentials, SMTP credentials, internal tokens or other secrets in them.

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

For a local bundle check:

```powershell
$env:EXPO_PUBLIC_GATEWAY_URL = 'http://localhost:8080'
npm run export
Remove-Item Env:EXPO_PUBLIC_GATEWAY_URL
```

Generated `.expo/`, `dist/`, native build output and dependencies are ignored by Git.

## Current scope

The repository currently contains the Expo Router shell and Gateway boundary configuration. Authentication, profile, event discovery, checkout, payment, ticket wallet, QR, push notification, Chat, AI, Marketplace, offline persistence and native release pipelines remain future implementation work.

EAS Build is not configured. Creating Android/iOS native projects, signing credentials and store release profiles requires a separate deployment decision.
