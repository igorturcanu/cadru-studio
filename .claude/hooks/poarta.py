#!/usr/bin/env python3
"""Poarta: oprește comenzile care șterg ireversibil, înainte să ruleze (idee din ECC GateGuard).

Claude Code o rulează înaintea fiecărei comenzi Bash (vezi .claude/settings.json).
Ieșire 2 = comanda e blocată, iar mesajul de mai jos ajunge la agent.
Agentul trebuie atunci să ceară acordul lui Igor sau să aleagă o cale sigură.
"""
import json
import re
import sys

REGULI = [
    # rm -r / -rf pe ținte largi: /, ~, $HOME, ., .., *, .git
    (r"\brm\s+(-[a-zA-Z]*[rR][a-zA-Z]*\s+|--recursive\s+)(-\S+\s+)*"
     r"(/\*?|~/?\*?|\$HOME/?\*?|\./?|\.\./?|\*|\./\*|\.git/?)(\s|$|;|&|\|)",
     "rm -r pe o țintă largă (/, ~, ., *, .git)"),
    (r"\bgit\s+push\b[^;&|]*(\s--force(?!-with-lease)\b|\s-f\b|\s\+\S)",
     "git push forțat (rescrie istoria pe GitHub); --force-with-lease e permis"),
    (r"\bgit\s+push\b[^;&|]*[\s:/+](main|master)(?![\w/.-])",
     "git push direct pe main (regula: doar prin pull request)"),
    (r"\bgit\s+push\b[^;&|]*\s(--delete|-d|--mirror)\b|\bgit\s+push\s+\S+\s+:\S",
     "ștergerea unei ramuri de pe GitHub sau push --mirror"),
    (r"\bgit\s+(-C\s+\S+\s+)?reset\s+--hard\b", "git reset --hard (pierde schimbările nesalvate)"),
    (r"\bgit\s+(-C\s+\S+\s+)?clean\s+-[a-zA-Z]*f", "git clean -f (șterge fișierele nesalvate)"),
    (r"\bgit\s+checkout\s+(-f\b|--force\b|--\s+\.(\s|$))", "git checkout forțat (pierde schimbările)"),
    (r"\bgit\s+branch\s+(-D\b|--delete\s+--force\b|--force\s+--delete\b)", "git branch -D (șterge o ramură nesalvată)"),
    (r"\bgit\s+restore\s+(?![^;&|]*--staged)", "git restore (pierde schimbările nesalvate)"),
    (r"\bgit\s+stash\s+(drop|clear)\b", "git stash drop/clear (pierde schimbări puse deoparte)"),
    (r"\bxargs\s+(-\S+\s+)*rm\b", "xargs rm (șterge multe fișiere deodată)"),
    (r"\bfind\b[^;&|]*\s(-delete\b|-exec\s+rm\b)", "find care șterge fișiere"),
    (r"\bgh\s+release\s+delete\b|\bgh\s+api\b[^;&|]*(-X|--method)\s*DELETE\b[^;&|]*releases",
     "ștergerea unui Release de pe GitHub (Releases nu se ating)"),
    (r"\bgh\s+repo\s+delete\b|\bgh\s+api\b[^;&|]*(-X|--method)\s*DELETE\s+/?repos/[^/\s]+/[^/\s]+/?(\s|$)",
     "ștergerea unui depozit"),
]


def curata(comanda: str) -> str:
    """Scoate textul dintre ghilimele și corpul heredoc-urilor (mesaje de commit, texte de PR),
    ca să nu blocăm o comandă doar pentru că *vorbește* despre git push sau rm -rf."""
    c = re.sub(r"<<-?\s*(['\"]?)(\w+)\1[^\n]*\n.*?\n\s*\2\s*(\n|$)", " ", comanda, flags=re.S)
    c = re.sub(r"'[^']*'", "''", c)
    c = re.sub(r'"(?:\\.|[^"\\])*"', '""', c)
    return c


def verifica(comanda: str):
    if re.search(r"\brm\s+-[a-zA-Z]*[rR][^;&|]*[\"']?\$\{?HOME\}?/?\*?[\"']?(\s|$|;|&|\|)", comanda):
        return "rm -r pe tot dosarul personal ($HOME)"
    comanda = curata(comanda)
    for tipar, motiv in REGULI:
        if re.search(tipar, comanda):
            return motiv
    return None


def main():
    try:
        date = json.load(sys.stdin)
        comanda = date["tool_input"]["command"]
        if not isinstance(comanda, str):
            return 0
    except Exception:
        return 0  # fără date citibile nu blocăm nimic
    motiv = verifica(comanda)
    if motiv:
        print(
            f"Poarta a oprit comanda: {motiv}.\n"
            "Asta nu se mai poate anula. Cere întâi acordul lui Igor sau folosește o cale sigură "
            "(o țintă precisă, o ramură nouă, --force-with-lease).",
            file=sys.stderr,
        )
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
