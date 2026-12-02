# Deploy the Estimation Game with VS Code, GitHub and Vercel

## What is included
- `frontend/`: React + Vite application. Deploy this folder to Vercel.
- `backend/`: Node.js + Express + TypeScript authentication API. Deploy this separately (for example, on Render).
- `database/001_auth_tables.sql`: SQL migration for the authentication tables.
- `.gitignore`: excludes dependencies, build output, and real `.env` files from Git.

## Important current functionality status
This is the complete source package currently available in this project, but it is a starter/prototype, not a finished multiplayer game. Registration/login and the authentication API are implemented. Room creation/joining, real player membership, voting, scoring, and live Socket.IO multiplayer are not implemented; those screens currently show preview behavior. Do not advertise it as a fully working multiplayer game yet.

## 1. Install the required programs
1. Install **Visual Studio Code**: https://code.visualstudio.com/
2. Install **Node.js 20 LTS** (includes npm): https://nodejs.org/
3. Install **Git**: https://git-scm.com/downloads
4. Create/sign in to a GitHub account: https://github.com/

After installing, restart VS Code. Open Terminal → New Terminal and check:

```bash
node -v
npm -v
git --version
```

Node should report version 20 or newer.

## 2. Extract and open the project
1. Extract `estimation-game-vscode-github-vercel.zip` to a normal folder (not inside the ZIP).
2. In VS Code choose **File → Open Folder**.
3. Select the extracted `estimation-game-project` folder.
4. In the VS Code terminal, confirm that you can see `frontend`, `backend`, and `database` when you run `dir` on Windows or `ls` on macOS/Linux.

## 3. Test the frontend locally
In the VS Code terminal:

```bash
cd frontend
npm install
npm run build
```

A successful build creates `frontend/dist`. To run the development server:

```bash
npm run dev
```

Open the local URL printed in the terminal (usually http://localhost:5173). Stop it with Ctrl+C.

## 4. Push the entire project to GitHub
Create a **new empty repository** on https://github.com/new. Give it a name such as `estimation-game`. Do not add a README, .gitignore, or license on GitHub because this project already contains files.

In VS Code, make sure the terminal is at the project root (`estimation-game-project`), not inside `frontend` or `backend`, then run:

```bash
git init
git add .
git commit -m "Initial estimation game project"
git branch -M main
git remote add origin https://github.com/YOUR-GITHUB-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Replace the final URL with the HTTPS URL shown on your own GitHub repository page. Sign in through the browser if Git asks you to authenticate. Never paste a GitHub password or personal access token into chat.

To push later changes:

```bash
git add .
git commit -m "Describe your changes"
git push
```

## 5. Deploy the frontend from GitHub to Vercel
1. Go to https://vercel.com/ and sign in with GitHub.
2. Choose **Add New → Project**.
3. Import the repository you just pushed.
4. Set **Root Directory** to `frontend` (click Edit if needed).
5. Framework preset: **Vite**.
6. Build command: `npm run build`.
7. Output directory: `dist`.
8. Click **Deploy**.

If Vercel asks for a frontend environment variable, add:
- Name: `VITE_API_URL`
- Value: your deployed backend URL followed by `/api` (example format: `https://your-backend.example.com/api`).

Do not use `localhost` as the production API URL. If the backend is not deployed yet, the frontend can build and publish, but login/register requests will not work from the live website. After changing environment variables, redeploy.

## 6. Backend and database are separate deployment steps
The backend is in `backend/` and is not deployed by the Vercel frontend project. Deploy it as a separate Node service (for example, Render) with:
- Root directory: `backend`
- Build command: `npm install && npm run build`
- Start command: `npm start`

Configure its environment variables using `backend/.env.example`. Create a Supabase PostgreSQL project, run `database/001_auth_tables.sql` in its SQL editor, and set the backend `DATABASE_URL`, `JWT_SECRET`, and `FRONTEND_URL` values. Use the exact Vercel production URL for `FRONTEND_URL`. Never commit real `.env` files or database credentials.

Cookie-based authentication across separate Vercel/Render domains may need additional production cookie/CSRF configuration and browser testing.

## Troubleshooting
- **Vercel cannot find the app:** verify Root Directory is `frontend`, not the repository root.
- **Build fails:** run `npm install` and `npm run build` inside `frontend` locally and read the first error in the Vercel build log.
- **Page is blank:** inspect the browser console and Vercel deployment logs.
- **Login fails on the deployed site:** check `VITE_API_URL`, backend status, backend CORS `FRONTEND_URL`, database migration, and cookie behavior.
