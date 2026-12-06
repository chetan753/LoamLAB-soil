@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 24, then run this file again.
  pause
  exit /b 1
)
node -e "require('node:sqlite')" >nul 2>nul
if errorlevel 1 (
  echo This Node.js version does not include SQLite. Install Node.js 24, then run this file again.
  pause
  exit /b 1
)
set SERVER=server.js
if not exist server.js if exist local-server.js set SERVER=local-server.js
start "LoamLab database server" cmd /k "cd /d ""%~dp0"" && node %SERVER%"
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:5501/
echo LoamLab is running. Keep the database server window open while using it.
pause
