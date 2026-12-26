"""Run once with sudo python3 on the Ubuntu origin. No third-party dependencies."""
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

SITE = Path("/etc/nginx/sites-available/default")
MARK = "# myweb request guard v1"
HTTP = r"""
# Only POSTs to authentication routes consume this per-client budget.
map "$request_method:$uri" $myweb_auth_ip {
    default "";
    ~^POST:/api/(login|register)/?$ $binary_remote_addr;
}
limit_req_zone $myweb_auth_ip zone=myweb_auth:5m rate=12r/m;

# Match normalized paths, never query strings or uploaded filenames.
map $uri $myweb_probe {
    default 0;
    ~*^/\.well-known/acme-challenge/ 0;
    ~*(^|/)\.(git|svn|hg|ssh|aws|env|htaccess|htpasswd)([./~-]|$) 1;
    ~*^/(wp-admin|wp-content|wp-includes|phpmyadmin|cgi-bin|vendor/phpunit)(/|$) 1;
    ~*\.(php[0-9]?|phtml|aspx?|jsp|cgi|sql|sqlite3?|bak)(/|$) 1;
    ~*^/(backend|wall-uploads|\.photo-backup-v1|node_modules)(/|$) 1;
}
"""
SERVER = r"""
    if ($myweb_probe) { return 404; }
    if ($request_method !~ ^(GET|HEAD|POST|OPTIONS|DELETE)$) { return 405; }
    limit_req zone=myweb_auth burst=8 nodelay;
    limit_req_status 429;
"""

def render(text):
    if MARK in text:
        return text
    # Ubuntu includes sites-enabled files in the http context. Only patch the
    # domain's API-serving block, leaving Certbot's redirect block untouched.
    blocks = list(re.finditer(r"(?m)^[ \t]*server\s*\{", text))
    matches = []
    for i, block in enumerate(blocks):
        end = blocks[i+1].start() if i+1 < len(blocks) else len(text)
        body = text[block.end():end]
        if (re.search(r"(?m)^\s*server_name\s+siniandryan\.top\s*;", body)
                and re.search(r"(?m)^\s*location\s+/api/\s*\{", body)):
            if re.search(r"(?m)^\s*limit_req\s", body):
                raise SystemExit("Existing limit_req found. Review before merging.")
            matches.append(block.end())
    if len(matches) != 1:
        raise SystemExit("Expected one siniandryan.top API server block. No changes.")
    pos = matches[0]
    return MARK + "\n" + HTTP + "\n" + text[:pos] + SERVER + text[pos:]


def run(*args):
    subprocess.run(args, check=True)


def install():
    if os.geteuid() or Path("/etc/nginx/sites-enabled/default").resolve() != SITE:
        raise SystemExit("Expected sudo and enabled default site")
    run("nginx", "-t")
    old = SITE.read_text()
    new = render(old)
    if new == old:
        print("Already configured")
        return
    backup = SITE.parent.parent / ("myweb-before-guard-" + str(time.time_ns()))
    shutil.copy2(SITE, backup)
    print("Backup:", backup, flush=True)
    with tempfile.TemporaryDirectory(dir=SITE.parent) as folder:
        temp = Path(folder) / "site"
        shutil.copy2(SITE, temp)
        temp.write_text(new)
        temp.replace(SITE)
        try:
            run("nginx", "-t")
            run("systemctl", "reload", "nginx")
            for attempt in range(6):
                time.sleep(1)
                code = subprocess.check_output([
                    "curl", "--noproxy", "*", "--resolve", "siniandryan.top:443:127.0.0.1",
                    "-sS", "--max-time", "5", "-o", "/dev/null", "-w", "%{http_code}",
                    "https://siniandryan.top/guard-check.php"
                ])
                if code == b"404":
                    break
            else:
                raise RuntimeError("Guard check failed")
            for path in ("/guide", "/api/gallery", "/robots.txt"):
                run("curl", "--noproxy", "*", "--resolve", "siniandryan.top:443:127.0.0.1",
                    "-fsS", "--max-time", "10", "-o", "/dev/null", "https://siniandryan.top"+path)
        except BaseException:
            shutil.copy2(backup, temp)
            temp.replace(SITE)
            run("nginx", "-t")
            run("systemctl", "reload", "nginx")
            print("Restored previous configuration")
            raise
    print("Nginx guard active. Site checks passed.")


if __name__ == "__main__":
    install()
