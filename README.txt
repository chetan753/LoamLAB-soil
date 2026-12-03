LoamLab database version

Requirements: Node.js 24 (SQLite is built in).

To run:
1. Extract this folder.
2. Double-click start-loamlab.bat. It starts the database server and opens the site.
3. Keep the database server window open while using the site. Do not open index.html directly or run it with VS Code Live Server; that bypasses the database.

Local soil test requests and lab results are stored in loamlab.sqlite beside server.js.

Deploying to Vercel
1. Put this folder in a GitHub repository and import that repository in Vercel.
2. In the Vercel project, add a Neon Postgres database from the Vercel Marketplace.
3. Confirm DATABASE_URL is set for Production, Preview, and Development.
4. Deploy. Vercel serves the files in public/ and runs the API functions in api/.

The first API request creates the table automatically. If DATABASE_URL is missing, bookings cannot be saved. Connect Neon before using the deployed booking form. Local SQLite records are not automatically copied into Neon.

Stop the local server with Ctrl+C in its window.
