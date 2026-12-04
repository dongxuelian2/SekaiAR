#!/usr/bin/env bash
set -euo pipefail
umask 022

patch="$(cd -- "${1:?Pass the extracted, tested release patch directory}" && pwd)"
site=/etc/nginx/sites-available/sekaiar
releases=/srv/sekaiar/releases
public=47.242.72.94
exec 9>/srv/sekaiar/.release.lock
flock -x 9

previous="$(sed -nE 's@^    root (/srv/sekaiar/releases/[0-9a-f-]+);$@\1@p' "$site")"
[[ "$previous" =~ ^/srv/sekaiar/releases/[0-9a-f-]+$ && -s "$previous/index.html" ]]
[[ -s "$patch/index.html" && -s "$patch/sw.js" && -s "$patch/performance.sha256" && -s "$patch/app.sha256" ]]
(cd -- "$previous" && sha256sum --strict --check "$patch/performance.sha256")

stage="$(mktemp -d "$releases/.incoming-XXXXXXXX")"
candidate="$(mktemp "$site.candidate-XXXXXXXX")"
clean() {
    rm -f -- "$candidate"
    if [[ -d "$stage" ]]; then rm -rf -- "$stage"; fi
}
trap clean EXIT
cp -a --reflink=auto "$previous/." "$stage/"
install -m 0644 "$patch/index.html" "$stage/index.html"
install -m 0644 "$patch/sw.js" "$stage/sw.js"
install -m 0644 "$patch/assets/"* "$stage/assets/"
gzip -n -f -k "$stage/index.html" "$stage/sw.js"
(cd -- "$stage" && sha256sum --strict --check "$patch/app.sha256")
chmod 0755 "$stage"

release_id="$(date -u +%Y%m%d%H%M%S)-$(sha256sum "$stage/index.html" | cut -c1-12)"
next="$releases/$release_id"
[[ ! -e "$next" ]]
mv -T -- "$stage" "$next"
sed "s@^    root $previous;\$@    root $next;@" "$site" >"$candidate"
grep -Fxq "    root $next;" "$candidate"
chmod --reference="$site" "$candidate"
install -d -m 0700 /srv/sekaiar/rollback
backup="/srv/sekaiar/rollback/$release_id.nginx"
install -m 0600 "$site" "$backup"

smoke() {
    local token
    token="$(</etc/sekaiar/classroom-token)"
    [[ "$token" =~ ^[0-9a-f]{32}$ ]] || return 1
    local -a curl_args=(--noproxy '*' --connect-timeout 5 --max-time 30 -fsS --compressed
        --connect-to "$public:443:127.0.0.1:443" --cookie "sekaiar_classroom=$token")
    curl "${curl_args[@]}" "https://$public/" | cmp -s "$next/index.html" - || return 1
    curl "${curl_args[@]}" "https://$public/sw.js" | cmp -s "$next/sw.js" - || return 1
    local status
    status="$(curl "${curl_args[@]}" --range 8192-9215 --output /dev/null --write-out '%{http_code} %{size_download}' \
        "https://$public/concert-assets/samsa-r1/samsa-sekai.mp3")" || return 1
    [[ "$status" == '206 1024' ]]
}

wait_for_release() {
    local attempt
    for ((attempt = 1; attempt <= 20; attempt++)); do
        if smoke; then return 0; fi
        if ((attempt < 20)); then sleep 0.25; fi
    done
    return 1
}

mv -f -- "$candidate" "$site"
if ! nginx -t || ! systemctl reload nginx || ! wait_for_release; then
    install -m 0644 "$backup" "$candidate"
    mv -f -- "$candidate" "$site"
    nginx -t
    systemctl reload nginx
    echo "Candidate failed. Restored $previous" >&2
    exit 1
fi
printf 'Published %s\nPrevious release %s\nRollback configuration %s\n' "$next" "$previous" "$backup"
