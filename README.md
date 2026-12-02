# Estimation Game — Frontend + Backend Starter

This repository contains the current React/Vite frontend, Express/TypeScript authentication backend, and Supabase SQL migration.

**Deployment instructions:** see [`DEPLOYMENT_GUIDE.md`](./DEPLOYMENT_GUIDE.md) for the complete VS Code → GitHub → Vercel workflow.

**Scope note:** this is the complete source package currently available, but it is not yet a finished multiplayer game. Registration/login and authentication endpoints are implemented. Room creation/joining, real player membership, voting, scoring, and live Socket.IO multiplayer are still preview/not implemented.

## Local development
- Requirements: Node.js 20+, Supabase PostgreSQL.
- Apply `database/001_auth_tables.sql` to your database.
- Backend: `cd backend`, copy `.env.example` to `.env`, fill values, then `npm install` and `npm run dev`.
- Frontend: `cd frontend`, copy `.env.example` to `.env`, set `VITE_API_URL=http://localhost:5000/api`, then `npm install` and `npm run dev`.

Never commit real `.env` files, database credentials, or JWT secrets.
