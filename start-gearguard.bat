@echo off
echo.
echo ========================================
echo    Starting GearGuard ERP System
echo ========================================
echo.

REM Check if Node.js is installed
node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js is not installed or not in PATH
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

REM Check if dependencies are installed
if not exist "node_modules" (
    echo Installing dependencies...
    npm install
    if errorlevel 1 (
        echo ERROR: Failed to install dependencies
        pause
        exit /b 1
    )
)

echo Starting GearGuard server...
echo.
echo Server will be available at:
echo   http://localhost:3000
echo.
echo Test connection at:
echo   http://localhost:3000/test
echo.
echo Press Ctrl+C to stop the server
echo.

REM Start the server
node server.js

pause