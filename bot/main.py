#!/usr/bin/env python3
"""
Job Auto-Apply Bot
Runs LinkedIn Easy Apply and Indeed Apply bots sequentially.

Usage:
    python main.py [--linkedin-only] [--indeed-only] [--headless]
"""

import argparse
import csv
import logging
import sys
import time
from datetime import datetime
from pathlib import Path

import yaml
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service

try:
    from webdriver_manager.chrome import ChromeDriverManager
    USE_WDM = True
except ImportError:
    USE_WDM = False

from linkedin_bot import LinkedInBot
from indeed_bot import IndeedBot

# ── Logging ───────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s  %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("job_bot.log", encoding="utf-8"),
    ],
)
log = logging.getLogger("main")

# ── Paths ─────────────────────────────────────────────────────────────────────

APPLIED_CSV = Path("applied_jobs.csv")
CONFIG_FILE = Path("config.yaml")

# ── Applied-jobs tracker ──────────────────────────────────────────────────────

def load_applied() -> set:
    if not APPLIED_CSV.exists():
        return set()
    with APPLIED_CSV.open(newline="", encoding="utf-8") as f:
        return {row["job_id"] for row in csv.DictReader(f)}


def save_applied(job_id: str, platform: str, title: str, company: str):
    new_file = not APPLIED_CSV.exists()
    with APPLIED_CSV.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["job_id", "platform", "title", "company", "applied_at"])
        if new_file:
            writer.writeheader()
        writer.writerow({
            "job_id": job_id,
            "platform": platform,
            "title": title,
            "company": company,
            "applied_at": datetime.now().isoformat(),
        })


# ── Driver setup ──────────────────────────────────────────────────────────────

def build_driver(headless: bool = False) -> webdriver.Chrome:
    opts = Options()
    if headless:
        opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-blink-features=AutomationControlled")
    opts.add_experimental_option("excludeSwitches", ["enable-automation"])
    opts.add_experimental_option("useAutomationExtension", False)
    opts.add_argument(
        "user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    )
    # Keep profile to persist cookies across runs
    profile_dir = Path("chrome_profile").resolve()
    profile_dir.mkdir(exist_ok=True)
    opts.add_argument(f"--user-data-dir={profile_dir}")

    if USE_WDM:
        service = Service(ChromeDriverManager().install())
        driver = webdriver.Chrome(service=service, options=opts)
    else:
        driver = webdriver.Chrome(options=opts)

    driver.execute_cdp_cmd(
        "Page.addScriptToEvaluateOnNewDocument",
        {"source": "Object.defineProperty(navigator, 'webdriver', {get: () => undefined})"},
    )
    driver.maximize_window()
    return driver


# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Job Auto-Apply Bot")
    parser.add_argument("--linkedin-only", action="store_true")
    parser.add_argument("--indeed-only", action="store_true")
    parser.add_argument("--headless", action="store_true", help="Run Chrome in headless mode")
    args = parser.parse_args()

    # Load config
    if not CONFIG_FILE.exists():
        log.error("config.yaml not found. Fill it in and re-run.")
        sys.exit(1)
    with CONFIG_FILE.open(encoding="utf-8") as f:
        cfg = yaml.safe_load(f)

    # Validate credentials
    if not args.indeed_only and not cfg["linkedin"]["password"]:
        log.error("LinkedIn password not set in config.yaml")
        sys.exit(1)
    if not args.linkedin_only and not cfg["indeed"]["password"]:
        log.error("Indeed password not set in config.yaml")
        sys.exit(1)
    if not Path(cfg["personal"]["resume_path"]).exists():
        log.error(f"Resume not found: {cfg['personal']['resume_path']}")
        sys.exit(1)

    applied_set = load_applied()
    log.info(f"Loaded {len(applied_set)} previously applied job IDs.")

    driver = build_driver(headless=args.headless)
    total_applied = 0

    try:
        # ── LinkedIn ──────────────────────────────────────────────────────────
        if not args.indeed_only:
            li = LinkedInBot(driver, cfg, applied_set)
            li.login()
            n = li.search_and_apply()
            log.info(f"LinkedIn: applied to {n} jobs this run.")
            total_applied += n

        # ── Indeed ────────────────────────────────────────────────────────────
        if not args.linkedin_only:
            ind = IndeedBot(driver, cfg, applied_set)
            ind.login()
            n = ind.search_and_apply()
            log.info(f"Indeed: applied to {n} jobs this run.")
            total_applied += n

    except KeyboardInterrupt:
        log.info("Interrupted by user.")
    except Exception as e:
        log.exception(f"Unexpected error: {e}")
    finally:
        driver.quit()
        log.info(f"Done. Total applications this run: {total_applied}")
        log.info(f"All applied jobs logged to: {APPLIED_CSV.resolve()}")


if __name__ == "__main__":
    main()
