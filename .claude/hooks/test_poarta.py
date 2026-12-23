#!/usr/bin/env python3
"""Testele porții: python3 .claude/hooks/test_poarta.py (trebuie: 0 greșeli)."""
import json
import os
import subprocess
import sys

P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "poarta.py")
BLOCATE = [
    "rm -rf /", "rm -rf ~", "rm -rf .", "rm -rf *", "rm -fr ./*", "rm -r .git", "rm -rf -- /",
    "sudo rm -rf / --no-preserve-root", 'rm -rf "$HOME"', "rm -rf ${HOME}",
    "git push --force origin x", "git push -f", "git push origin +x",
    "git push origin main", "git push -u origin main", "git push origin HEAD:main",
    "git push origin feat:main", "git push origin refs/heads/main", "git push --force-with-lease origin main",
    "git push origin --delete x", "git push -d origin x", "git push --mirror",
    "git reset --hard HEAD~1", "git -C . reset --hard", "git clean -fdx", "git checkout -- .", "git checkout -f x",
    "git branch -D x", "git branch --delete --force x", "git restore .", "git stash drop", "git stash clear",
    "find . -name '*.mp4' -delete", "find . -exec rm {} \\;", "find . -name x | xargs rm -rf",
    'rm -rf "/"', "rm -rf '/'", 'rm -rf "."', "rm -f -r /", "rm -rf ./.git", "git -C x push --force",
    "git -C . push origin main", "git push origin 'main'", 'git push origin "HEAD:main"', "git checkout .",
    "git switch -f main", "cd x && rm -rf .", "echo ok; git reset --hard",
    'git commit -m "it\'s ok" && git push origin main && echo \'a b\'', "git -c x=y push origin main",
    "gh release delete v1", "gh api -X DELETE repos/a/b/releases/5", "gh repo delete a/b",
]
PERMISE = [
    "rm -rf /tmp/build", "rm -rf node_modules", "rm -f a.txt", "rm -rf test-out/", "rm -rf ./build",
    "git push -u origin claude/project-thread-2t51yl", "git push --force-with-lease origin claude/x",
    "git push origin claude/maintenance", "git push origin claude/main-fix", "git push origin feature-main",
    "git reset --soft HEAD~1", "git checkout -b claude/x", "git checkout main", "git restore --staged a.txt",
    "find . -name '*.js'", "gh api repos/a/b/releases", "ls -la", "git branch -d x", "echo main",
    "git fetch origin main", "git merge --no-edit FETCH_HEAD", "git stash", "git stash pop",
    # texte care doar *vorbesc* despre comenzi periculoase
    "git commit -m 'fix: git push origin main nu mai merge'", 'git commit -m "rm -rf . era periculos"',
    "git commit -F - <<'EOF'\nInterzis: git push --force\nEOF", "gh pr create --title 'git push origin main fix'",
    "gh api repos/a/b/pulls -f body='Interzis: git push --force, rm -rf /, find care sterge'",
    'echo "git reset --hard"', "git push -u origin claude/x\ngh pr create --base main --fill",
    "git push origin claude/x\ngit checkout main", "git push -u origin claude/x\ngit diff -d",
    'git commit -m "nu mai rulăm rm -rf $HOME din greșeală"', "git checkout -B claude/x origin/main",
    "cd x && rm -rf build", "cat > a.md <<'END-X'\nrm -rf /\nEND-X", "rm -rf test-out && node randare-3d/tools/test-editor.mjs",
    'git commit -m "$(cat <<\'EOF\'\nfix: git push --force interzis\nEOF\n)"', "cat > a.md <<EOF\ngit reset --hard\nEOF",
]
RAU = ["null", "[]", '{"tool_input":"x"}', '{"tool_input":{"command":5}}', "nu e json"]


def ruleaza(intrare):
    return subprocess.run([sys.executable, P], input=intrare, text=True, capture_output=True).returncode


greseli = 0
for comanda, astept in [(c, 2) for c in BLOCATE] + [(c, 0) for c in PERMISE]:
    cod = ruleaza(json.dumps({"tool_input": {"command": comanda}}))
    if cod != astept:
        greseli += 1
        print("GREȘIT: aștept", astept, "am", cod, "->", comanda)
for intrare in RAU:
    cod = ruleaza(intrare)
    if cod != 0:
        greseli += 1
        print("GREȘIT la intrare stricată:", intrare, cod)
total = len(BLOCATE) + len(PERMISE) + len(RAU)
print(f"greșeli: {greseli} din {total}")
sys.exit(1 if greseli else 0)
