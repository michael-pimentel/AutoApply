"""
LinkedIn Easy Apply Bot
Searches for jobs and applies via Easy Apply button.
"""

import time
import random
import logging
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import (
    NoSuchElementException, TimeoutException, ElementClickInterceptedException
)

log = logging.getLogger("linkedin")

# ── Helpers ──────────────────────────────────────────────────────────────────

def _sleep(lo=1.0, hi=2.5):
    time.sleep(random.uniform(lo, hi))


def _answer_question(driver, cfg_answers: dict) -> bool:
    """Try to answer a single visible form field using config answers. Returns True if answered."""
    answered = False
    # Text inputs / textareas
    for field in driver.find_elements(By.CSS_SELECTOR, "input[type='text'], input[type='number'], textarea"):
        label_text = ""
        try:
            fid = field.get_attribute("id")
            if fid:
                label = driver.find_element(By.CSS_SELECTOR, f"label[for='{fid}']")
                label_text = label.text.lower()
        except NoSuchElementException:
            pass
        if not label_text:
            label_text = (field.get_attribute("placeholder") or "").lower()

        for key, val in cfg_answers.items():
            if key.lower() in label_text:
                field.clear()
                field.send_keys(str(val))
                answered = True
                break

    # Select (dropdowns)
    for sel in driver.find_elements(By.TAG_NAME, "select"):
        label_text = ""
        try:
            fid = sel.get_attribute("id")
            if fid:
                label = driver.find_element(By.CSS_SELECTOR, f"label[for='{fid}']")
                label_text = label.text.lower()
        except NoSuchElementException:
            pass
        for key, val in cfg_answers.items():
            if key.lower() in label_text:
                try:
                    Select(sel).select_by_visible_text(str(val))
                    answered = True
                except Exception:
                    # fallback: pick first non-empty option
                    opts = [o for o in Select(sel).options if o.get_attribute("value")]
                    if opts:
                        Select(sel).select_by_visible_text(opts[0].text)
                        answered = True
                break

    # Radio buttons – pick "Yes" where possible
    for radio_group in driver.find_elements(By.CSS_SELECTOR, "fieldset"):
        try:
            legend = radio_group.find_element(By.TAG_NAME, "legend").text.lower()
            for key, val in cfg_answers.items():
                if key.lower() in legend:
                    target = str(val).lower()
                    for rb in radio_group.find_elements(By.CSS_SELECTOR, "input[type='radio']"):
                        rb_val = (rb.get_attribute("value") or "").lower()
                        if target in rb_val:
                            driver.execute_script("arguments[0].click();", rb)
                            answered = True
                            break
        except NoSuchElementException:
            pass

    return answered


# ── Main class ────────────────────────────────────────────────────────────────

class LinkedInBot:
    BASE = "https://www.linkedin.com"

    def __init__(self, driver: webdriver.Chrome, config: dict, applied_set: set):
        self.driver = driver
        self.cfg = config
        self.applied = applied_set
        self.wait = WebDriverWait(driver, 10)

    # ── Auth ──────────────────────────────────────────────────────────────────

    def login(self):
        log.info("LinkedIn: logging in…")
        self.driver.get(f"{self.BASE}/login")
        _sleep(2, 3)
        self.wait.until(EC.presence_of_element_located((By.ID, "username"))).send_keys(
            self.cfg["linkedin"]["email"]
        )
        self.driver.find_element(By.ID, "password").send_keys(
            self.cfg["linkedin"]["password"]
        )
        self.driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
        _sleep(3, 5)
        if "checkpoint" in self.driver.current_url or "challenge" in self.driver.current_url:
            log.warning("LinkedIn: CAPTCHA / 2FA detected — solve it manually then press Enter.")
            input("Press Enter when you're past the verification…")

    # ── Search ────────────────────────────────────────────────────────────────

    def _build_search_url(self, keyword: str, location: str) -> str:
        from urllib.parse import quote_plus
        date_map = {"day": "r86400", "week": "r604800", "month": "r2592000"}
        f_tpr = date_map.get(self.cfg["search"].get("date_posted", "week"), "r604800")
        kw = quote_plus(keyword)
        loc = quote_plus(location)
        return (
            f"{self.BASE}/jobs/search/?keywords={kw}&location={loc}"
            f"&f_LF=f_AL"          # Easy Apply filter
            f"&f_TPR={f_tpr}"
            f"&sortBy=DD"
        )

    def search_and_apply(self) -> int:
        total = 0
        max_apps = self.cfg["search"].get("max_applications_per_run", 50)
        blacklist_companies = [c.lower() for c in self.cfg["blacklist"].get("companies", [])]
        blacklist_titles = [t.lower() for t in self.cfg["blacklist"].get("title_keywords", [])]

        for keyword in self.cfg["search"]["keywords"]:
            for location in self.cfg["search"]["locations"]:
                if total >= max_apps:
                    return total
                log.info(f"LinkedIn: searching '{keyword}' in '{location}'")
                self.driver.get(self._build_search_url(keyword, location))
                _sleep(2, 4)
                total += self._process_results_page(blacklist_companies, blacklist_titles, max_apps - total)
        return total

    def _process_results_page(self, blacklist_companies, blacklist_titles, remaining) -> int:
        applied = 0
        page = 1
        while applied < remaining:
            try:
                cards = self.wait.until(
                    EC.presence_of_all_elements_located(
                        (By.CSS_SELECTOR, "ul.jobs-search__results-list li, div.job-card-container")
                    )
                )
            except TimeoutException:
                log.warning("LinkedIn: no job cards found on page.")
                break

            for card in cards:
                if applied >= remaining:
                    break
                try:
                    title_el = card.find_element(By.CSS_SELECTOR, "a.job-card-list__title, h3")
                    company_el = card.find_element(By.CSS_SELECTOR, ".job-card-container__company-name, h4")
                    title = title_el.text.strip()
                    company = company_el.text.strip()
                    job_url = title_el.get_attribute("href") or ""
                    job_id = job_url.split("?")[0].rstrip("/").split("/")[-1]

                    if job_id in self.applied:
                        continue
                    if any(b in company.lower() for b in blacklist_companies if b):
                        log.info(f"  Skipping blacklisted company: {company}")
                        continue
                    if any(b in title.lower() for b in blacklist_titles if b):
                        log.info(f"  Skipping blacklisted title: {title}")
                        continue

                    log.info(f"  Applying: {title} @ {company}")
                    success = self._apply_to_job(card, title, company)
                    if success:
                        self.applied.add(job_id)
                        applied += 1
                        _sleep(2, 5)
                except Exception as e:
                    log.debug(f"  Card error: {e}")
                    continue

            # Next page
            try:
                next_btn = self.driver.find_element(
                    By.CSS_SELECTOR, "button[aria-label='Next']"
                )
                if not next_btn.is_enabled():
                    break
                self.driver.execute_script("arguments[0].click();", next_btn)
                page += 1
                _sleep(2, 4)
            except NoSuchElementException:
                break

        return applied

    # ── Application flow ──────────────────────────────────────────────────────

    def _apply_to_job(self, card, title: str, company: str) -> bool:
        driver = self.driver
        try:
            # Click the card to open the detail panel
            card.click()
            _sleep(1.5, 2.5)

            # Find and click Easy Apply button
            try:
                easy_btn = self.wait.until(
                    EC.element_to_be_clickable(
                        (By.CSS_SELECTOR, "button.jobs-apply-button, button[data-control-name='jobdetails_topcard_inapply']")
                    )
                )
                if "easy apply" not in easy_btn.text.lower():
                    log.info(f"    No Easy Apply for: {title}")
                    return False
                easy_btn.click()
            except TimeoutException:
                log.info(f"    Easy Apply button not found: {title}")
                return False

            _sleep(1, 2)
            return self._complete_application_modal(title, company)

        except Exception as e:
            log.warning(f"    Failed {title}: {e}")
            self._dismiss_modal()
            return False

    def _complete_application_modal(self, title: str, company: str) -> bool:
        driver = self.driver
        cfg_answers = self.cfg.get("answers", {})
        resume_path = Path(self.cfg["personal"]["resume_path"]).resolve()

        for step in range(10):  # max 10 steps
            _sleep(1, 1.5)

            # Upload resume if prompted
            try:
                upload = driver.find_element(By.CSS_SELECTOR, "input[type='file']")
                if upload.is_displayed() and str(resume_path).endswith(".pdf"):
                    upload.send_keys(str(resume_path))
                    _sleep(1, 2)
            except NoSuchElementException:
                pass

            # Answer questions
            _answer_question(driver, cfg_answers)

            # Try "Next", "Review", or "Submit"
            for btn_text in ["Submit application", "Review", "Next", "Continue"]:
                try:
                    btn = driver.find_element(
                        By.XPATH,
                        f"//button[contains(normalize-space(.), '{btn_text}')]"
                    )
                    if btn.is_displayed() and btn.is_enabled():
                        driver.execute_script("arguments[0].click();", btn)
                        _sleep(1, 2)
                        if btn_text == "Submit application":
                            log.info(f"    ✓ Applied: {title} @ {company}")
                            self._dismiss_modal()
                            return True
                        break
                except NoSuchElementException:
                    continue

        log.warning(f"    Could not complete application for: {title}")
        self._dismiss_modal()
        return False

    def _dismiss_modal(self):
        try:
            dismiss = self.driver.find_element(
                By.CSS_SELECTOR,
                "button[aria-label='Dismiss'], button[data-test-modal-close-btn]"
            )
            dismiss.click()
            _sleep(0.5, 1)
            # Confirm discard if prompted
            try:
                discard = self.driver.find_element(
                    By.XPATH, "//button[contains(text(),'Discard')]"
                )
                discard.click()
            except NoSuchElementException:
                pass
        except NoSuchElementException:
            pass
