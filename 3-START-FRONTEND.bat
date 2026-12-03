@echo off
title Oracy frontend (keep this window open)
cd /d "%~dp0frontend"
echo Starting Oracy website on http://localhost:3000  (close this window to stop)
start "" http://localhost:3000
call npm run dev
pause
