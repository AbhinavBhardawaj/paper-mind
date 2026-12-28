"""Reset a forgotten password from the server: python -m backend.reset_password EMAIL"""
import getpass
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

from backend.auth import MAX_PASSWORD, MIN_PASSWORD, hash_password, set_password
from backend.db import connect, init_db


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python -m backend.reset_password EMAIL")
    init_db()
    with connect() as conn:
        user = conn.execute("SELECT id FROM users WHERE email = ?", (sys.argv[1].strip().lower(),)).fetchone()
    if not user:
        sys.exit("No account uses that email.")
    password = getpass.getpass("New password: ")
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        sys.exit(f"Use between {MIN_PASSWORD} and {MAX_PASSWORD} characters.")
    if password != getpass.getpass("Repeat it: "):
        sys.exit("The passwords do not match.")
    with connect() as conn:
        set_password(conn, user["id"], hash_password(password))
    print("Password changed. The user must sign in again.")


if __name__ == "__main__":
    main()
