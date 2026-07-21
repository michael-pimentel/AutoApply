"""
Indeed Apply Bot
Searches for jobs and applies via Indeed's Apply button.
"""

import time
import random
import logging
from pathlib import Path
from urllib.parse import quote_plus

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import NoSuchElementException, TimeoutException

log = logging.getLogger("indeed")


def _sleep(lo=1.0, hi=2.5):
    time.sleep(random.uniform(lo, hi))


def _fill_field(field, value: str):
    field.clear()
    field.send_keys(str(value))


def _answer_fields(driver, cfg_answers: dict):
    """Attempt to fill all visible form fields using config answers."""
    for field in driver.find_elements(By.CSS_SELECTOR, "input[type='text'], input[type='number'], textarea"):
        label_text = ""
        try:
            fid = field.get_attribute("id")
            if fid:
                lbl = driver.find_element(By.CSS_SELECTOR, f"label[for='{fid}']")
                label_text = lbl.text.lower()
        except NoSuchElementException:
            label_text = (field.get_attribute("placeholder") or "").lower()
        for key, val in cfg_answers.items():
            if key.lower() in label_text:
                _fill_field(field, val)
                break

    for sel in driver.find_elements(By.TAG_NAME, "select"):
        label_text = ""
        try:
            fid = sel.get_attribute("id")
            if fid:
                lbl = driver.find_element(By.CSS_SELECTOR, f"label[for='{fid}']")
                label_text = lbl.text.lower()
        except NoSuchElementException:
            pass
        for key, val in cfg_answers.items():
            if key.lower() in label_text:
                try:
                    Select(sel).select_by_visible_text(str(val))
                except Exception:
                    opts = [o for o in Select(sel).options if o.get_attribute("value")]
                    if len(opts) > 1:
                        Select(sel).select_by_visible_text(opts[1].text)
                break


class IndeedBot:
    BASE = "https://www.indeed.com"

    def __init__(self, driver: webdriver.Chrome, config: dict, applied_set: set):
        self.driver = driver
        self.cfg = config
        self.applied = applied_set
        self.wait = WebDriverWait(driver, 10)

    # ── Auth ──────────────────────────────────────────────────────────────────

    def login(self):
        log.info("Indeed: logging in…")
        self.driver.get(f"{self.BASE}/account/login")
        _sleep(2, 3)
        try:
            email_field = self.wait.until(EC.presence_of_element_located((By.ID, "login-email-input")))
            email_field.send_keys(self.cfg["indeed"]["email"])
            self.driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
            _sleep(1.5, 2.5)
            pw_field = self.wait.until(EC.presence_of_element_located((By.ID, "login-password-input")))
            pw_field.send_keys(self.cfg["indeed"]["password"])
            self.driver.find_element(By.CSS_SELECTOR, "button[type='submit']").click()
            _sleep(3, 5)
        except TimeoutException:
            log.warning("Indeed: login page structure may have changed — check browser.")

        if "challenge" in self.driver.current_url or "security" in self.driver.current_url:
            log.warning("Indeed: verification required — solve it manually then press Enter.")
            input("Press Enter when done…")

    # ── Search ────────────────────────────────────────────────────────────────

    def _build_search_url(self, keyword: str, location: str) -> str:
        date_map = {"day": "1", "week": "7", "month": "30"}
        fromage = date_map.get(self.cfg["search"].get("date_posted", "week"), "7")
        kw = quote_plus(keyword)
        loc = quote_plus(location)
        radius = self.cfg["search"].get("distance_miles", 50)
        return (
            f"{self.BASE}/jobs?q={kw}&l={loc}&radius={radius}"
            f"&fromage={fromage}&iafilter=1"  # iafilter=1 = Indeed Apply only
        )

    def search_and_apply(self) -> int:
        total = 0
        max_apps = self.cfg["search"].get("max_applications_per_run", 50)
        blacklist_companies = [c.lower() for c in self.cfg["blacklist"].get("companies", []) if c]
        blacklist_titles = [t.lower() for t in self.cfg["blacklist"].get("title_keywords", []) if t]

        for keyword in self.cfg["search"]["keywords"]:
            for location in self.cfg["search"]["locations"]:
                if total >= max_apps:
                    return total
                log.info(f"Indeed: searching '{keyword}' in '{location}'")
                self.driver.get(self._build_search_url(keyword, location))
                _sleep(2, 4)
                total += self._process_pages(blacklist_companies, blacklist_titles, max_apps - total)
        return total

    def _process_pages(self, blacklist_companies, blacklist_titles, remaining) -> int:
        applied = 0
        while applied < remaining:
            _sleep(1, 2)
            try:
                cards = self.driver.find_elements(By.CSS_SELECTOR, "div.job_seen_beacon, div.tapItem")
            except Exception:
                break

            if not cards:
                break

            for card in cards:
                if applied >= remaining:
                    break
                try:
                    title_el = card.find_element(By.CSS_SELECTOR, "h2.jobTitle a, a.jcs-JobTitle")
                    title = title_el.text.strip()
                    try:
                        company = card.find_element(By.CSS_SELECTOR, "span.companyName, [data-testid='company-name']").text.strip()
                    except NoSuchElementException:
                        company = "Unknown"

                    job_id = title_el.get_attribute("id") or title_el.get_attribute("data-jk") or ""
                    if not job_id:
                        href = title_el.get_attribute("href") or ""
                        job_id = href.split("jk=")[-1].split("&")[0]

                    if job_id in self.applied:
                        continue
                    if any(b in company.lower() for b in blacklist_companies):
                        log.info(f"  Skipping blacklisted: {company}")
                        continue
                    if any(b in title.lower() for b in blacklist_titles):
                        log.info(f"  Skipping blacklisted title: {title}")
                        continue

                    log.info(f"  Applying: {title} @ {company}")
                    success = self._open_and_apply(title_el, title, company)
                    if success:
                        self.applied.add(job_id)
                        applied += 1
                        _sleep(2, 4)
                        self.driver.back()
                        _sleep(2, 3)

                except Exception as e:
                    log.debug(f"  Card error: {e}")
                    continue

            # Next page
            try:
                next_btn = self.driver.find_element(By.CSS_SELECTOR, "a[data-testid='pagination-page-next']")
                next_btn.click()
                _sleep(2, 4)
            except NoSuchElementException:
                break

        return applied

    def _open_and_apply(self, title_el, title: str, company: str) -> bool:
        driver = self.driver
        original_window = driver.current_window_handle
        try:
            href = title_el.get_attribute("href")
            if href:
                driver.get(href)
            else:
                title_el.click()
            _sleep(2, 3)

            # Check for "Apply now" or "Easily apply"
            try:
                apply_btn = self.wait.until(
                    EC.element_to_be_clickable(
                        (By.CSS_SELECTOR, "button#indeedApplyButton, a.indeed-apply-button, button[data-indeed-apply-jobid]")
                    )
                )
                apply_btn.click()
                _sleep(2, 3)
            except TimeoutException:
                log.info(f"    No Indeed Apply button for: {title}")
                return False

            # Handle new window/tab for application
            if len(driver.window_handles) > 1:
                driver.switch_to.window(driver.window_handles[-1])

            result = self._fill_application(title, company)

            # Close popup window if opened
            if driver.current_window_handle != original_window:
                driver.close()
                driver.switch_to.window(original_window)

            return result

        except Exception as e:
            log.warning(f"    Error applying to {title}: {e}")
            if driver.current_window_handle != original_window:
                try:
                    driver.close()
                    driver.switch_to.window(original_window)
                except Exception:
                    pass
            return False

    def _fill_application(self, title: str, company: str) -> bool:
        driver = self.driver
        cfg_answers = self.cfg.get("answers", {})
        resume_path = Path(self.cfg["personal"]["resume_path"]).resolve()

        for step in range(10):
            _sleep(1, 1.5)
            # Upload resume
            try:
                upload = driver.find_element(By.CSS_SELECTOR, "input[type='file']")
                if upload.is_displayed():
                    upload.send_keys(str(resume_path))
                    _sleep(1.5, 2.5)
            except NoSuchElementException:
                pass

            # Fill known fields
            _answer_fields(driver, cfg_answers)

            # Also fill name/email/phone from personal config
            personal = self.cfg["personal"]
            for fid, val in [
                ("input-applicant.name", f"{personal['first_name']} {personal['last_name']}"),
                ("input-applicant.email", personal["email"]),
                ("input-applicant.phoneNumber", personal["phone"]),
            ]:
                try:
                    f = driver.find_element(By.ID, fid)
                    if not f.get_attribute("value"):
                        _fill_field(f, val)
                except NoSuchElementException:
                    pass

            # Click Continue / Submit
            submitted = False
            for btn_text in ["Submit", "Continue", "Next", "Review your application"]:
                try:
                    btn = driver.find_element(
                        By.XPATH,
                        f"//button[contains(normalize-space(.), '{btn_text}')]"
                    )
                    if btn.is_displayed() and btn.is_enabled():
                        driver.execute_script("arguments[0].click();", btn)
                        _sleep(1.5, 2.5)
                        if "submit" in btn_text.lower():
                            log.info(f"    ✓ Applied: {title} @ {company}")
                            return True
                        submitted = True
                        break
                except NoSuchElementException:
                    continue

            if not submitted:
                break

        log.warning(f"    Could not complete application: {title}")
        return False
