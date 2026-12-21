@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0backend"

if not exist ".env" (
    if exist ".env.example" (
        echo [setup] Creating backend\.env from backend\.env.example...
        copy /Y ".env.example" ".env" >nul
    )
)

set "VENV_PY=.venv\Scripts\python.exe"
if not exist "%VENV_PY%" (
    echo [setup] Creating Python virtual environment in backend\.venv...
    where py >nul 2>nul
    if %errorlevel%==0 (
        py -3 -m venv .venv
    ) else (
        python -m venv .venv
    )
    if errorlevel 1 (
        echo [error] Failed to create Python virtual environment. Ensure Python 3.10+ is installed and on PATH.
        exit /b 1
    )
)

"%VENV_PY%" -c "import uvicorn, fastapi, sqlalchemy" >nul 2>nul
if errorlevel 1 (
    echo [setup] Installing backend dependencies from backend\requirements.txt...
    "%VENV_PY%" -m pip install --upgrade pip
    "%VENV_PY%" -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [error] Failed to install backend dependencies.
        exit /b 1
    )
)

echo [start] Starting HRMS FastAPI Backend on http://127.0.0.1:5006 ...
"%VENV_PY%" -m uvicorn app.main:app --host 127.0.0.1 --port 5006
