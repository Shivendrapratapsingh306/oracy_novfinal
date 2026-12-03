@echo off
title Oracy backend (keep this window open)
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat
echo Starting Oracy backend on http://127.0.0.1:8000  (close this window to stop)
python dev.py
pause
