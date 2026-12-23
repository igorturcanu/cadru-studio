#!/usr/bin/env python3
"""Poarta: oprește comenzile care șterg ireversibil, înainte să ruleze (idee din ECC GateGuard).

Claude Code o rulează înaintea fiecărei comenzi Bash (vezi .claude/settings.json).
Ieșire 2 = comanda e blocată, iar mesajul de mai jos ajunge la agent.
Agentul trebuie atunci să ceară acordul lui Igor sau să aleagă o cale sigură.
Testele: python3 .claude/hooks/test_poarta.py
"""
import json
import re
import sys

GIT = r"\bgit\s+((-C|-c)\s+\S+\s+)*"
RM_R = r"\brm\s+(-\S+\s+)*(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)\s+(-\S+\s+)*"

# (tipar, motiv, larg): larg=True → „cere acordul lui Igor”; altfel → „folosește o țintă precisă”.
REGULI = [
    (RM_R + r"(--\s+)?(/\*?|~/?\*?|\$\{?HOME\}?/?\*?|\./?|\.\./?\*?|\*|\./\*|(\./)?\.git/?)(\s|$)",
     "rm -r pe o țintă largă (/, ~, $HOME, ., .., *, .git)", True),
    (GIT + r"push\b.*(\s--force(?!-with-lease)\b|\s-f\b|\s\+\S)",
     "git push forțat (rescrie istoria pe GitHub); --force-with-lease e permis", True),
    (GIT + r"push\b.*[\s:/+](main|master)(?![\w/.-])",
     "git push direct pe main (regula: doar prin pull request)", True),
    (GIT + r"push\b.*\s(--delete|-d|--mirror)\b|" + GIT + r"push\s+\S+\s+:\S",
     "ștergerea unei ramuri de pe GitHub sau push --mirror", True),
    (GIT + r"reset\s+--hard\b", "git reset --hard (pierde schimbările nesalvate)", False),
    (GIT + r"clean\s+-[a-zA-Z]*f", "git clean -f (șterge fișierele nesalvate)", False),
    (GIT + r"checkout\s+(-f\b|--force\b|(--\s+)?\.(\s|$))", "git checkout forțat / pe tot dosarul (pierde schimbările)", False),
    (GIT + r"switch\s+.*(-f\b|--force\b|--discard-changes\b)", "git switch forțat (pierde schimbările)", False),
    (GIT + r"branch\s+(-D\b|--delete\s+--force\b|--force\s+--delete\b)", "git branch -D (șterge o ramură nesalvată)", False),
    (GIT + r"restore\s+(?!.*--staged)", "git restore (pierde schimbările nesalvate)", False),
    (GIT + r"stash\s+(drop|clear)\b", "git stash drop/clear (pierde schimbări puse deoparte)", False),
    (r"\bfind\b.*\s(-delete\b|-exec(dir)?\s+rm\b)", "find care șterge fișiere", False),
    (r"\bxargs\s+(-\S+\s+)*rm\b", "xargs rm (șterge multe fișiere deodată)", False),
    (r"\bgh\s+release\s+delete\b|\bgh\s+api\b.*(-X|--method)\s*DELETE\b.*releases",
     "ștergerea unui Release de pe GitHub (Releases nu se ating)", True),
    (r"\bgh\s+repo\s+delete\b|\bgh\s+api\b.*(-X|--method)\s*DELETE\s+/?repos/[^/\s]+/[^/\s]+/?(\s|$)",
     "ștergerea unui depozit", True),
]


def curata(comanda: str) -> str:
    """1) scoate ghilimelele din jurul unui singur cuvânt („/” → /, 'main' → main);
    2) scoate corpul heredoc-urilor și textele lungi dintre ghilimele (mesaje de commit, texte de PR),
    ca să nu blocăm o comandă doar pentru că *vorbește* despre git push sau rm -rf."""
    c = re.sub(r"(['\"])([^\s'\"]*)\1", r"\2", comanda)
    c = re.sub(r"<<-?\s*(['\"]?)([\w-]+)\1[^\n]*\n.*?\n\s*\2\s*(\n|$)", "\n", c, flags=re.S)
    c = re.sub(r"'[^']*'|\"(?:\\.|[^\"\\])*\"", lambda m: m.group(0)[0] * 2, c)
    return c


def bucati(comanda: str):
    """Împarte comanda în bucăți separate (; && || | rând nou) și le verifică pe fiecare."""
    return [b.strip() for b in re.split(r"\n|;|&&|\|\||\||&", comanda) if b.strip()]


def verifica(comanda: str):
    for bucata in bucati(curata(comanda)):
        for tipar, motiv, larg in REGULI:
            if re.search(tipar, bucata):
                return motiv, larg
    return None


def main():
    try:
        date = json.load(sys.stdin)
        comanda = date["tool_input"]["command"]
        if not isinstance(comanda, str):
            return 0
    except Exception:
        return 0  # fără date citibile nu blocăm nimic
    gasit = verifica(comanda)
    if gasit:
        motiv, larg = gasit
        sfat = ("Asta nu se mai poate anula: cere întâi acordul lui Igor sau alege o cale sigură "
                "(o ramură nouă, --force-with-lease)." if larg else
                "Folosește o comandă cu țintă precisă (un fișier sau un dosar anume), fără să-l întrebi pe Igor pentru asta.")
        print(f"Poarta a oprit comanda: {motiv}.\n{sfat}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
