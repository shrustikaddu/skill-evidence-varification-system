from datetime import datetime, timezone
import json
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import get_settings


GITHUB_API_BASE = "https://api.github.com"

DEPENDENCY_TO_SKILL = {
    "react": "React",
    "next": "Next.js",
    "@angular/core": "Angular",
    "vue": "Vue.js",
    "tailwindcss": "Tailwind CSS",
    "express": "Express.js",
    "pg": "PostgreSQL",
    "mongoose": "MongoDB",
    "redis": "Redis",
    "graphql": "GraphQL",
    "jest": "Unit Testing",
    "vitest": "Unit Testing",
    "fastapi": "FastAPI",
    "django": "Django",
    "flask": "Flask",
    "sqlalchemy": "SQLAlchemy",
    "alembic": "SQLAlchemy",
    "psycopg": "PostgreSQL",
    "psycopg2": "PostgreSQL",
    "torch": "PyTorch",
    "tensorflow": "TensorFlow",
    "scikit-learn": "Machine Learning",
    "pandas": "Pandas",
    "numpy": "NumPy",
    "pytest": "Unit Testing",
}


class GitHubUsernameError(ValueError):
    pass


class GitHubNotFoundError(ValueError):
    pass


class GitHubRateLimitError(RuntimeError):
    pass


_GITHUB_PROFILE_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 180.0


def _read_runtime_github_token() -> Optional[str]:
    env_val = os.environ.get("GITHUB_TOKEN")
    if env_val is not None and env_val.strip():
        return env_val
    return get_settings().GITHUB_TOKEN


def classify_github_token(raw_token: Optional[str]) -> Tuple[str, Optional[str], bool]:
    token = (raw_token or "").strip()
    if (token.startswith('"') and token.endswith('"')) or (token.startswith("'") and token.endswith("'")):
        token = token[1:-1].strip()
    if re.match(r"^GITHUB_TOKEN\s*=\s*", token, flags=re.IGNORECASE):
        token = re.sub(r"^GITHUB_TOKEN\s*=\s*", "", token, flags=re.IGNORECASE).strip()
        if (token.startswith('"') and token.endswith('"')) or (token.startswith("'") and token.endswith("'")):
            token = token[1:-1].strip()
    if re.match(r"^(Bearer|token)\s+", token, flags=re.IGNORECASE):
        token = re.sub(r"^(Bearer|token)\s+", "", token, flags=re.IGNORECASE).strip()
    if not token:
        return "missing", None, False
    upper = token.upper()
    lower = token.lower()
    if (
        upper.startswith("MY_")
        or upper.startswith("YOUR_")
        or "placeholder" in lower
        or "your_" in lower
        or "example" in lower
        or "changeme" in lower
        or lower == "ghp_xxx"
        or "<" in token
        or ">" in token
        or len(token) < 10
    ):
        return "placeholder", None, False
    matches_pat_format = bool(
        re.match(r"^(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|[a-f0-9]{40})$", token)
    )
    return "candidate", token, matches_pat_format


def _is_rate_limited(resp: httpx.Response) -> bool:
    if resp.status_code == 429:
        return True
    if resp.status_code == 403:
        remaining = resp.headers.get("x-ratelimit-remaining", "")
        if remaining == "0" or "rate limit" in resp.text.lower():
            return True
    return False


def _build_rate_limit_message(resp: httpx.Response, token_state: str) -> str:
    limit_header = resp.headers.get("x-ratelimit-limit")
    reset_header = resp.headers.get("x-ratelimit-reset")
    limit = int(limit_header) if limit_header and limit_header.isdigit() else (5000 if token_state == "active" else 60)

    reset_part = "shortly"
    if reset_header and reset_header.isdigit():
        reset_ts = int(reset_header)
        diff_min = max(1, int((reset_ts - time.time() + 59) // 60))
        utc_str = datetime.fromtimestamp(reset_ts, tz=timezone.utc).strftime("%H:%M")
        reset_part = f"in ~{diff_min} min (at {utc_str} UTC)"

    if token_state == "active":
        hint = "Authenticated GitHub API hourly quota is exhausted."
    elif token_state == "invalid_or_expired":
        hint = "The configured GITHUB_TOKEN was rejected by GitHub (invalid or expired) and the unauthenticated fallback quota (60 req/hr) is exhausted. Replace GITHUB_TOKEN in backend/.env or server Secrets."
    elif token_state == "placeholder":
        hint = "GITHUB_TOKEN is set to a placeholder value and the unauthenticated fallback quota (60 req/hr) is exhausted. Set a real GITHUB_TOKEN in backend/.env or server Secrets."
    else:
        hint = "No server-side GITHUB_TOKEN is configured, so requests use the shared unauthenticated IP quota (60 req/hr). Set GITHUB_TOKEN in backend/.env or server Secrets for 5,000 req/hr."

    return f"GitHub REST API rate limit exceeded (0/{limit} remaining; resets {reset_part}). {hint}"


async def get_github_api_status() -> Dict[str, Any]:
    classified, candidate_token, matches_pat_format = classify_github_token(_read_runtime_github_token())
    base_headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "Skill-Evidence-Verification-System",
    }

    token_status = "active" if classified == "candidate" else classified
    authenticated = False
    github_auth_message: Optional[str] = None

    async with httpx.AsyncClient(timeout=10.0) as client:
        if candidate_token:
            resp = await client.get(
                f"{GITHUB_API_BASE}/rate_limit",
                headers={**base_headers, "Authorization": f"Bearer {candidate_token}"},
            )
            if resp.status_code == 401:
                resp = await client.get(
                    f"{GITHUB_API_BASE}/rate_limit",
                    headers={**base_headers, "Authorization": f"token {candidate_token}"},
                )
            if resp.status_code == 401:
                try:
                    github_auth_message = str(resp.json().get("message") or "Bad credentials")
                except Exception:
                    github_auth_message = "Bad credentials"
                token_status = "invalid_or_expired"
                resp = await client.get(f"{GITHUB_API_BASE}/rate_limit", headers=base_headers)
            elif resp.status_code == 200:
                authenticated = True
                token_status = "active"
        else:
            resp = await client.get(f"{GITHUB_API_BASE}/rate_limit", headers=base_headers)

    if resp.status_code != 200:
        return {
            "token_configured": classified == "candidate",
            "token_status": token_status,
            "authenticated": authenticated,
            "rate_limit": 5000 if authenticated else 60,
            "remaining": 0,
            "used": 5000 if authenticated else 60,
            "reset_at": None,
            "matches_pat_format": matches_pat_format,
            "github_auth_message": github_auth_message,
            "message": "Unable to query GitHub rate-limit status at this time.",
        }

    core = resp.json().get("resources", {}).get("core", {})
    limit = int(core.get("limit", 5000 if authenticated else 60))
    remaining = int(core.get("remaining", 0))
    used = int(core.get("used", max(0, limit - remaining)))
    reset_ts = core.get("reset")
    reset_at = datetime.fromtimestamp(int(reset_ts), tz=timezone.utc).isoformat() if reset_ts else None

    if token_status == "missing":
        msg = f"Using unauthenticated public GitHub API ({remaining}/{limit} remaining). Add GITHUB_TOKEN in backend/.env or server Secrets for 5,000 req/hr."
    elif token_status == "placeholder":
        msg = f"Placeholder GITHUB_TOKEN ignored; using unauthenticated public API ({remaining}/{limit} remaining)."
    elif token_status == "invalid_or_expired":
        format_note = (
            "Token matches GitHub PAT format but GitHub returned 401 (revoked/expired or stale runtime secret)."
            if matches_pat_format
            else "Configured value does not match standard GitHub PAT format (ghp_ or github_pat_)."
        )
        msg = f"Configured GITHUB_TOKEN is invalid or expired ({github_auth_message or '401'}); {format_note} Fell back to unauthenticated public API ({remaining}/{limit} remaining)."
    else:
        msg = f"Authenticated GitHub API active ({remaining}/{limit} requests remaining this hour)."

    return {
        "token_configured": classified == "candidate",
        "token_status": token_status,
        "authenticated": authenticated,
        "rate_limit": limit,
        "remaining": remaining,
        "used": used,
        "reset_at": reset_at,
        "matches_pat_format": matches_pat_format,
        "github_auth_message": github_auth_message,
        "message": msg,
    }


async def analyze_github_profile(username: str) -> Dict[str, Any]:
    clean_username = username.strip()
    if not re.match(r"^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$", clean_username):
        raise GitHubUsernameError("Invalid GitHub username format. Use 1-39 alphanumeric characters or single hyphens.")

    cache_key = clean_username.lower()
    cached = _GITHUB_PROFILE_CACHE.get(cache_key)
    if cached and cached[0] > time.time():
        return cached[1]

    classified, active_token, _ = classify_github_token(_read_runtime_github_token())
    token_state = "active" if classified == "candidate" else classified

    async def gh_get(client: httpx.AsyncClient, url: str, params: Optional[Dict[str, Any]] = None, accept: Optional[str] = None) -> httpx.Response:
        nonlocal active_token, token_state

        def build_headers(scheme: Optional[str]) -> Dict[str, str]:
            h = {
                "Accept": accept or "application/vnd.github+json",
                "User-Agent": "Skill-Evidence-Verification-System",
            }
            if scheme and active_token:
                h["Authorization"] = f"{scheme} {active_token}"
            return h

        resp = await client.get(url, params=params, headers=build_headers("Bearer" if active_token else None))
        if resp.status_code == 401 and active_token:
            resp = await client.get(url, params=params, headers=build_headers("token"))
        if resp.status_code == 401 and active_token:
            active_token = None
            token_state = "invalid_or_expired"
            resp = await client.get(url, params=params, headers=build_headers(None))
        if _is_rate_limited(resp):
            raise GitHubRateLimitError(_build_rate_limit_message(resp, token_state))
        return resp

    async with httpx.AsyncClient(timeout=15.0) as client:
        user_resp = await gh_get(client, f"{GITHUB_API_BASE}/users/{clean_username}")
        if user_resp.status_code == 404:
            raise GitHubNotFoundError(f"GitHub user '{clean_username}' was not found.")
        user_resp.raise_for_status()
        user_json = user_resp.json()

        repos_resp = await gh_get(
            client,
            f"{GITHUB_API_BASE}/users/{clean_username}/repos",
            params={"sort": "updated", "per_page": 10, "type": "owner"},
        )
        repos_resp.raise_for_status()

        rem_header = repos_resp.headers.get("x-ratelimit-remaining")
        rem_quota = int(rem_header) if rem_header and rem_header.isdigit() else 60
        max_deep_repos = 6 if (active_token or rem_quota >= 24) else (3 if rem_quota >= 12 else 2)

        repos_raw = [r for r in repos_resp.json() if not r.get("fork") and not r.get("private")]

        analyzed_repos: List[Dict[str, Any]] = []
        for repo in repos_raw[:max_deep_repos]:
            full_name = repo["full_name"]
            languages: Dict[str, int] = {}
            root_lower = set()
            commits_count = 0

            if repo.get("size", 0) > 0:
                lang_resp = await gh_get(client, f"{GITHUB_API_BASE}/repos/{full_name}/languages")
                languages = lang_resp.json() if lang_resp.status_code == 200 else {}

                contents_resp = await gh_get(client, f"{GITHUB_API_BASE}/repos/{full_name}/contents")
                root_files = (
                    [item.get("name", "") for item in contents_resp.json() if isinstance(item, dict)]
                    if contents_resp.status_code == 200
                    else []
                )
                root_lower = {name.lower() for name in root_files}

                commits_resp = await gh_get(
                    client,
                    f"{GITHUB_API_BASE}/repos/{full_name}/commits",
                    params={"per_page": 30},
                )
                commits_count = (
                    len(commits_resp.json())
                    if commits_resp.status_code == 200 and isinstance(commits_resp.json(), list)
                    else 0
                )

            has_readme = any(name.startswith("readme") for name in root_lower)
            has_tests = any(name in root_lower for name in ("tests", "test", "__tests__", "spec"))
            detected_frameworks: List[str] = []

            if "dockerfile" in root_lower:
                detected_frameworks.append("Docker")
            if ".github" in root_lower:
                detected_frameworks.append("CI/CD")
            if "go.mod" in root_lower and "Go" not in detected_frameworks:
                detected_frameworks.append("Go")

            if "package.json" in root_lower:
                pkg_resp = await gh_get(
                    client,
                    f"{GITHUB_API_BASE}/repos/{full_name}/contents/package.json",
                    accept="application/vnd.github.raw+json",
                )
                if pkg_resp.status_code == 200:
                    try:
                        pkg_json = json.loads(pkg_resp.text)
                        deps = {**pkg_json.get("dependencies", {}), **pkg_json.get("devDependencies", {})}
                        detected_frameworks.append("Node.js")
                        for dep, skill in DEPENDENCY_TO_SKILL.items():
                            if dep in deps and skill not in detected_frameworks:
                                detected_frameworks.append(skill)
                    except json.JSONDecodeError:
                        pass

            for py_manifest in ("requirements.txt", "pyproject.toml"):
                if py_manifest in root_lower:
                    req_resp = await gh_get(
                        client,
                        f"{GITHUB_API_BASE}/repos/{full_name}/contents/{py_manifest}",
                        accept="application/vnd.github.raw+json",
                    )
                    if req_resp.status_code == 200:
                        req_text = req_resp.text.lower()
                        for dep, skill in DEPENDENCY_TO_SKILL.items():
                            if re.search(rf"\b{re.escape(dep)}\b", req_text):
                                if skill not in detected_frameworks:
                                    detected_frameworks.append(skill)

            analyzed_repos.append(
                {
                    "github_username": str(user_json.get("login", clean_username)),
                    "repo_name": repo["name"],
                    "repo_full_name": full_name,
                    "repo_url": repo["html_url"],
                    "description": repo.get("description"),
                    "primary_language": repo.get("language"),
                    "languages_breakdown": languages,
                    "detected_frameworks": detected_frameworks,
                    "stars_count": repo.get("stargazers_count", 0),
                    "forks_count": repo.get("forks_count", 0),
                    "commits_count": commits_count,
                    "has_readme": has_readme,
                    "has_tests": has_tests,
                    "last_pushed_at": repo.get("pushed_at"),
                }
            )

        profile = {
            "login": user_json.get("login", clean_username),
            "name": user_json.get("name"),
            "avatar_url": user_json.get("avatar_url"),
            "bio": user_json.get("bio"),
            "company": user_json.get("company"),
            "location": user_json.get("location"),
            "html_url": user_json.get("html_url", f"https://github.com/{clean_username}"),
            "public_repos": user_json.get("public_repos", len(analyzed_repos)),
            "followers": user_json.get("followers", 0),
            "following": user_json.get("following", 0),
        }

        result = {
            "username": profile["login"],
            "profile": profile,
            "repositories": analyzed_repos,
            "scope_note": "Analyzed public non-forked repositories only via GitHub REST API. Private repositories are excluded.",
        }
        _GITHUB_PROFILE_CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, result)
        return result
