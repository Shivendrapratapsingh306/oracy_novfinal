@echo off
echo === Oracy setup (run this only the first time) ===
cd /d "%~dp0backend"
if not exist .venv (
  echo Creating Python virtual environment...
  python -m venv .venv
)
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
if errorlevel 1 (
  echo.
  echo Python packages failed to install. See the error above.
  pause
  exit /b 1
)
if not exist .env copy ..\.env.example .env
python -c "import secrets,pathlib; p=pathlib.Path('.env'); p.write_text(p.read_text().replace('paste-a-long-random-secret-here', secrets.token_urlsafe(48)))"

cd /d "%~dp0frontend"
call npm install
if errorlevel 1 (
  echo.
  echo npm install failed. Is Node.js installed?
  pause
  exit /b 1
)
echo.
echo === Setup complete. Now double-click 2-START-BACKEND.bat and 3-START-FRONTEND.bat ===
pause
