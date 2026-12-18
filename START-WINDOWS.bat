@echo off
cd /d "%~dp0"
echo TechFest P16 - local demo launcher
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or not in PATH. Install Node.js LTS, then reopen this file.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing project dependencies. Please wait...
  call npm.cmd ci
  if errorlevel 1 (
    echo Installation failed. Check your internet connection and Node.js version.
    pause
    exit /b 1
  )
)
echo When Vite is ready, open http://localhost:5173 in your browser.
echo On first launch, the generated local demo password is saved in data\LOCAL-DEMO-PASSWORD.txt.
echo Press Ctrl+C to stop the servers.
call npm.cmd run dev
pause
