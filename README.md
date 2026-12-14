# MY DASH — Backend

The MY DASH backend provides the API and server-side services used by the MY DASH personal productivity and life-management application.

The application brings together task planning, notes, learning goals, job tracking, projects, bookmarks, personal finance records, and routine-tracking tools. The backend is responsible for handling requests, validating input, enforcing access rules, and saving or retrieving the user's data.

This repository contains the Node.js, Express, and TypeScript backend. It is maintained separately from the React frontend.

## What the backend supports

The backend provides server-side functionality for the application's main areas, including:

- User authentication and account-related operations.
- User profile updates, including profile image handling.
- Todo and planning records.
- Notes, drawing-note data, and saved ideas.
- Skills and learning goals.
- Job applications and project records.
- Categorized bookmarks.
- Income, expenses, savings, business records, and period summaries.
- Focus and wellness preferences, including reminder and Salah-tracking data where enabled.
- User settings and feature preferences.

The exact API routes and data models are defined by the source code and should be documented in the project's API reference. This README describes the backend's role without assuming endpoint names or database schemas.

## Tech stack

- Node.js
- Express.js
- TypeScript
- The database and data-access library configured by this project
- Cloudinary for profile image storage, when configured

Check `package.json`, TypeScript configuration, and the database connection module for the exact installed versions and implementation details.

## Getting started

### Requirements

- Node.js (use a currently supported LTS release)
- npm
- Access to the database configured for this project
- Cloudinary credentials if profile image uploads are enabled

### Install dependencies

```bash
npm install
```

### Configure environment variables

Create the backend environment file required by the project. Use `.env.example` if one exists, or inspect the server configuration to identify the exact required variable names.

Typical configuration areas include:

| Configuration | Purpose |
| --- | --- |
| Database connection | Connect the API to its configured database |
| Authentication secrets | Sign or validate sessions/tokens, depending on the existing auth implementation |
| Frontend origin | Restrict cross-origin requests to trusted frontend domains |
| Cloudinary configuration | Enable secure profile image uploads |
| Server port | Configure the local API port |

If the project uses a single Cloudinary URL, configure it on the backend only:

```env
CLOUDINARY_URL=your_cloudinary_url
```

Do not commit real credentials. Do not expose private backend variables through frontend environment variables. If a credential has been shared publicly or committed accidentally, rotate it before deployment.

### Start the development server

Use the development script defined in `package.json`. In many TypeScript Express projects this is:

```bash
npm run dev
```

### Build the backend

```bash
npm run build
```

### Start the production server

Use the production start script configured in `package.json`. It is commonly:

```bash
npm start
```

Script names can differ between repositories, so check `package.json` before running these commands.

## API responsibilities

The backend is the trusted boundary for application data. It should:

- Authenticate requests using the authentication system implemented by this project.
- Enforce authorization and user ownership on private operations.
- Validate request bodies, query parameters, identifiers, and allowed update fields.
- Return only the information required by the frontend.
- Handle errors without exposing stack traces, secrets, or internal database details.
- Apply reasonable limits to queries and resource-intensive operations.

The frontend must not be trusted to enforce access control by itself. Every private read or write must be checked on the server.

## Profile image uploads

Profile image uploads are handled by the backend and stored through Cloudinary when configured. Cloudinary credentials must remain server-side. The API should validate uploaded file type and size, associate the resulting image with the authenticated user's profile, and prevent users from changing another user's profile.

## Security and data protection

MY DASH stores personal records, including financial and productivity information. Changes to backend code should preserve strict user-level data isolation.

Important practices:

- Derive the acting user's identity from a verified session or token, not from a client-supplied user ID.
- Apply ownership checks to read, update, and delete operations.
- Validate all incoming data and allowlist fields that may be updated.
- Protect authentication and account-management endpoints against abuse.
- Configure CORS for trusted frontend origins.
- Keep secrets in backend environment variables.
- Avoid logging passwords, tokens, database credentials, or other sensitive values.
- Use safe test data when testing destructive operations.

These are project requirements, not a claim that every control is automatically enabled. Refer to the current security audit and implementation before relying on a specific protection.

## Development notes

- Read `AGENTS.md` before making changes.
- Review `docs/API_REFERENCE.md` or the backend API reference maintained by this repository before changing endpoints.
- Keep API contracts and frontend TypeScript types compatible.
- Reuse the existing database connection and service patterns.
- Avoid introducing a second authentication system or duplicate routes.
- Do not make destructive schema changes without a migration or data-preservation plan.
- Update API and project documentation when routes, models, or behavior change.

## Repository scope

This repository contains the backend service only. The React and TypeScript frontend is maintained in a separate MY DASH repository.

## Status

MY DASH is under active development and is being prepared for regular personal use. Backend changes should prioritize data integrity, access control, predictable API behavior, and compatibility with the existing frontend.
