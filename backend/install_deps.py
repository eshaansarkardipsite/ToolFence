import subprocess
import sys

packages = [
    "sqlalchemy",
    "fastapi",
    "uvicorn",
    "pydantic",
    "pytest",
    "httpx",
]

venv_python = r"C:/Users/sarka/AppData/Local/hermes/hermes-agent/venv/Scripts/python.exe"

for pkg in packages:
    result = subprocess.run(
        [venv_python, "-m", "pip", "install", "--disable-pip-version-check", "-q", pkg],
        capture_output=True,
        text=True,
        timeout=120,
    )
    status = "OK" if result.returncode == 0 else "FAIL"
    print(f"[{status}] {pkg} (rc={result.returncode})")
    if result.stderr:
        print(result.stderr[-500:])
    if result.stdout:
        print(result.stdout[-500:])

# Verify imports
verification = """
import fastapi
import uvicorn
import sqlalchemy
import pydantic
import pytest
import httpx
print("ALL_PYTHON_DEPS_OK")
"""
result = subprocess.run(
    [venv_python, "-c", verification],
    capture_output=True,
    text=True,
    timeout=30,
)
print("VERIFY:", result.stdout.strip() or result.stderr.strip())
