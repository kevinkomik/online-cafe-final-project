@echo off
rem ---------------------------------------------------------------------------
rem  Dev-environment helper: this project is developed in an environment where
rem  Node.js is not on PATH. npm/pnpm script shims call `node`, and cmd.exe
rem  resolves commands from the current directory first, so this shim makes
rem  `pnpm build` / `pnpm dev` work without a global Node installation.
rem  On a machine with Node on PATH, the PATH lookup below is used.
rem ---------------------------------------------------------------------------
setlocal
set "DSH_NODE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if exist "%DSH_NODE%" (
  "%DSH_NODE%" %*
  exit /b %errorlevel%
)
for %%i in (node.exe) do set "PATH_NODE=%%~$PATH:i"
if defined PATH_NODE (
  "%PATH_NODE%" %*
  exit /b %errorlevel%
)
echo Node.js was not found. Install Node.js or set PATH to include node.exe. 1>&2
exit /b 1
