#!/bin/bash
# Written by the open-source factory: never part of a PR.
set -u
fc="$RUNNER_TEMP/fc"; in="$fc/proofs"; res="$fc/res"
cd "$GITHUB_WORKSPACE" || exit 1

clean() {
    for _ in 1 2 3 4 5; do
        git reset --hard --quiet "$FP_COMMIT" && git clean -fdq
        [ "$(git rev-parse HEAD)" = "$FP_COMMIT" ] && [ -z "$(git status --porcelain)" ] && return 0
    done
    echo "the checkout can't be brought back to $FP_COMMIT"
    return 1
}

# Run the script $1 with its output in $2: sets code, ended and seconds. Everything it started goes with it.
run() {
    local from; from=$(date +%s)
    setsid --wait bash -c 'echo $$ > "$1"; exec timeout -k 30 "$2" bash "$3"' _ "$fc/sid" "$FP_TIMEOUT" "$1" > "$2" 2>&1 < /dev/null
    code=$?
    seconds=$(( $(date +%s) - from ))
    ended=exited
    if [ "$seconds" -ge "$FP_TIMEOUT" ] && { [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; }; then ended=timeout; fi
    pkill -KILL -s "$(cat "$fc/sid")" 2>/dev/null
    tail -c 200000 "$2" > "$2.tail" && mv "$2.tail" "$2"
    cat "$2"
}

# One result: $1 its name. A program is missing when the command ended 127 and no PATH here has it.
save() {
    local online=true missing=
    getent hosts github.com > /dev/null || online=false
    if [ "$code" -eq 127 ]; then
        missing=$(LC_ALL=C sed -nE -e 's/^(.*[^A-Za-z0-9_.+-])?([A-Za-z0-9_.+-]+): (command )?not found$/\2/p' -e 's/^(.*\/)?env: [^A-Za-z0-9_.+-]*([A-Za-z0-9_.+-]+)[^A-Za-z0-9_.+-]*: No such file or directory$/\2/p' "$res/$1.out" | tail -1)
        [ -n "$missing" ] && command -v -- "$missing" > /dev/null && missing=
    fi
    printf '{"code":%d,"commit":"%s","ended":"%s","free":%d,"manifest":"%s","missing":"%s","online":%s,"seconds":%d,"version":"%s"}\n' \
        "$code" "$(git rev-parse HEAD)" "$ended" "$(( $(df -Pk . | awk 'NR==2{print $4}') * 1024 ))" "$FP_MANIFEST" "$missing" "$online" "$seconds" "$FP_VERSION" > "$res/$1.json"
}

refuse() { echo "$1: $2" > "$out"; cat "$out"; code=1; ended=refused; seconds=0; }

# Each proof file is new here, in real folders of this repo, and not ignored (placeProofFiles has the same rules).
check_paths() {
    local f d rest
    while IFS= read -r -d '' f; do
        d=; rest=$f
        while [[ $rest == */* ]]; do
            d=$d${rest%%/*}; rest=${rest#*/}
            if [ -L "$d" ] || { [ -e "$d" ] && [ ! -d "$d" ]; }; then refuse "$f" "$d is not a folder"; return 1; fi
            if [ -e "$d/.git" ]; then refuse "$f" "$d is another repository"; return 1; fi
            d=$d/
        done
        if [ -e "$f" ] || [ -L "$f" ]; then refuse "$f" "a file is there already"; return 1; fi
        if git check-ignore -q --no-index -- "$f"; then refuse "$f" "git ignores that path"; return 1; fi
    done < "$in/files.list"
}

place() {
    local f top
    : > "$fc/placed"
    while IFS= read -r -d '' f; do
        top=$f
        while [[ $top == */* ]] && [ ! -e "${top%/*}" ]; do top=${top%/*}; done
        printf '%s\0' "$top" >> "$fc/placed"
        mkdir -p "$(dirname -- "$f")" && cp -p "$in/files/$f" "$f" || return 1
    done < "$in/files.list"
}

if [ "$1" = install ]; then
    out="$res/install.out"
    if [ "$FP_INSTALL" != yes ]; then code=0; ended=skipped; seconds=0; echo "nothing to install" > "$out"; save install; exit 0; fi
    clean || exit 1
    run "$in/install.sh" "$out"
    if [ "$code" -ne 0 ]; then
        first=$seconds
        echo "::warning::the install failed (exit $code); running it once more"
        clean || exit 1
        run "$in/install.sh" "$out"
        seconds=$(( seconds + first ))
    fi
    save install
    exit "$code"
fi

out="$res/$1.out"
clean > "$out" || exit 1
if [ "$FP_VERSION" = base ] && [ -s "$in/keep-$1.list" ]; then
    GIT_LITERAL_PATHSPECS=1 git checkout --quiet "$FP_BRANCH" --pathspec-from-file="$in/keep-$1.list" --pathspec-file-nul || exit 1
fi
if check_paths; then
    place || exit 1
    run "$in/cmd-$1.sh" "$out"
fi
save "$1"
if [ -f "$fc/placed" ]; then xargs -0 rm -rf -- < "$fc/placed"; rm -f "$fc/placed"; fi
clean
exit "$code"
