#!/usr/bin/env python3
"""Biblioteca de coduri (ca pe Pinterest: /godrays, /lowangle, /dronepullaway…) pentru robotul foto.

Scrii scurt, cu coduri, iar robotul face promptul complet în engleză pentru generatoarele de imagini
(FLUX, Gemini, ChatGPT) sau de video (Veo / Google Flow, Kling). Codurile vin din cele 20 de capturi
trimise de Igor pe 25 dec 2026, adunate pe categorii: unghi, obiectiv, mișcare de cameră, lumină,
reflexii, compoziție, acțiune, tranziții, stiluri, culoare.

  python3 tools/coduri_prompt.py "/godrays /lowangle /85mm misty pine forest at sunrise"
  python3 tools/coduri_prompt.py "/dronepullaway /goldenhour turquoise lagoon" --video
  python3 tools/coduri_prompt.py --lista                 # toate codurile, pe categorii
  python3 tools/coduri_prompt.py --lista lumina          # doar o categorie
  python3 tools/coduri_prompt.py --test

Codurile care au și efect local pe poze reale (tools/lumini.py) sunt marcate cu ★ în listă:
pentru video relaxante cu poze reale folosește Iluminatorul, nu generatorul AI.
"""
import argparse
import re
import sys

# cod: (categorie, text în engleză adăugat la prompt, explicație în română)
CODURI = {
    # --- unghiuri de cameră (capturile 6, 7, 10)
    "/topangle": ("unghi", "high top-down angle looking straight down at the subject", "de sus, drept în jos"),
    "/overhead": ("unghi", "overhead shot, camera directly above the subject", "deasupra subiectului"),
    "/birdseye": ("unghi", "bird's-eye view from very high above, subject small in a wide scene", "din zbor de pasăre"),
    "/lowangle": ("unghi", "low-angle shot from below looking up, subject looks tall and powerful", "de jos în sus"),
    "/wormsview": ("unghi", "extreme worm's-eye view from ground level, dramatic upward perspective", "de la firul ierbii"),
    "/eyelevel": ("unghi", "natural eye-level shot", "la nivelul ochilor"),
    "/dutchangle": ("unghi", "dutch tilted angle, horizon rotated about 20 degrees for tension", "cadru înclinat"),
    "/wideangle": ("unghi", "wide establishing shot showing the whole environment", "plan larg"),
    "/closeup": ("unghi", "intimate close-up filling the frame, fine texture detail", "prim-plan"),
    "/threequarter": ("unghi", "three-quarter shot from knees up", "plan trei-sferturi"),
    "/forcedperspective": ("unghi", "forced perspective, near object huge in foreground and far subject tiny",
                           "perspectivă forțată"),
    "/fisheyepov": ("unghi", "fisheye POV lens, strong barrel distortion, 180 degree view", "ochi de pește"),
    "/cinematicpov": ("unghi", "cinematic first-person point of view", "privirea personajului"),
    # --- obiective și adâncime (captura 7 „Lens & depth codes”, 18-19)
    "/14mm": ("obiectiv", "shot on 14mm ultra-wide lens, vast sense of space", "ultra-larg 14 mm"),
    "/24mm": ("obiectiv", "shot on 24mm wide lens, environmental view", "larg 24 mm"),
    "/35mm": ("obiectiv", "shot on 35mm lens, natural street-photo perspective", "35 mm natural"),
    "/50mm": ("obiectiv", "shot on 50mm lens, true-to-eye perspective", "50 mm ca ochiul"),
    "/85mm": ("obiectiv", "shot on 85mm portrait lens, creamy background compression", "portret 85 mm"),
    "/200mm": ("obiectiv", "shot on 200mm telephoto, compressed layered distance, far mountains look close",
               "teleobiectiv 200 mm"),
    "/macro": ("obiectiv", "macro lens, extreme close-up of tiny details, dew drops in focus", "macro"),
    "/shallowdof": ("obiectiv", "shallow depth of field f/1.4, soft bokeh background", "fundal neclar"),
    "/deepfocus": ("obiectiv", "deep focus f/11, sharp from foreground to horizon", "totul clar"),
    "/anamorphic": ("obiectiv", "anamorphic lens look, oval bokeh, horizontal blue lens flares, 2.39:1 feel",
                    "anamorfic, de cinema"),
    "/tiltshift": ("obiectiv", "tilt-shift lens, thin plane of focus, miniature model look", "machetă ★"),
    # --- lumină (captura 2 „light codes”, 11, 14)
    "/godrays": ("lumina", "volumetric god rays streaming through trees and mist", "raze de soare ★"),
    "/volumetriclight": ("lumina", "volumetric light beams cutting through haze", "fascicule în ceață ★"),
    "/lightburst": ("lumina", "sun starburst with crisp rays and subtle lens ghosts", "stea de lumină ★"),
    "/lightleak": ("lumina", "warm analog light leak on the frame edge, orange and red film glow",
                   "scurgere de lumină ★"),
    "/prismflare": ("lumina", "prism flare, soft rainbow refraction band across the frame", "curcubeu de prismă ★"),
    "/rainbowrefraction": ("lumina", "rainbow light refraction falling on a surface", "curcubeu pe perete ★"),
    "/goldenhour": ("lumina", "golden hour, low warm sun, long soft shadows", "ora de aur ★"),
    "/bluehour": ("lumina", "blue hour twilight, deep blue sky and warm city lights", "ora albastră"),
    "/softlight": ("lumina", "soft diffused overcast light, no harsh shadows", "lumină moale"),
    "/backlit": ("lumina", "backlit rim light outlining the subject", "contra-lumină"),
    "/silhouette": ("lumina", "dark silhouette against a bright sky", "siluetă"),
    "/gobo": ("lumina", "gobo light pattern, shadows of blinds or leaves across the scene", "umbre de jaluzele"),
    "/bokeh": ("lumina", "dreamy bokeh circles of light in the background", "cercuri de lumină ★"),
    "/lighttunnel": ("lumina", "tunnel of glowing light rings leading to the vanishing point", "tunel de lumină"),
    "/lasergrid": ("lumina", "crossing thin blue laser lines with glow", "grilă laser ★"),
    "/neonglow": ("lumina", "neon glow, magenta and cyan reflections", "neon"),
    "/misty": ("lumina", "soft morning mist and low fog", "ceață de dimineață ★"),
    # --- reflexii (capturile 3 și 16)
    "/waterreflection": ("reflexie", "perfect mirror reflection in calm water", "oglindire în apă ★"),
    "/puddleframe": ("reflexie", "scene seen reflected in a rain puddle on the ground", "în baltă ★"),
    "/glassreflection": ("reflexie", "reflection in a dark glass window beside the subject", "în geam"),
    "/chromeview": ("reflexie", "reflection on a curved chrome surface", "în crom"),
    "/reflectionsplit": ("reflexie", "half subject, half reflection split by a glass edge", "jumătate-jumătate"),
    "/mirrorclone": ("reflexie", "infinite mirror corridor with repeated copies", "coridor de oglinzi"),
    "/symmetrymirror": ("reflexie", "perfectly symmetrical mirrored composition", "simetrie ★"),
    "/distortedreflection": ("reflexie", "liquid distorted reflection on wavy metal", "reflexie topită"),
    # --- compoziție și adâncime (captura 4)
    "/leadinglines": ("compozitie", "strong leading lines guiding the eye to the subject", "linii care conduc"),
    "/vanishingpoint": ("compozitie", "one-point perspective to a central vanishing point", "punct de fugă"),
    "/framewithinframe": ("compozitie", "framed through an arch, window or doorway", "ramă în ramă"),
    "/foregroundframe": ("compozitie", "out-of-focus leaves in the foreground framing the scene", "ramă din frunze"),
    "/depthshot": ("compozitie", "layered foreground, middle ground and background", "adâncime în straturi"),
    "/spiralperspective": ("compozitie", "spiral staircase or shell spiral composition", "spirală"),
    "/negativespace": ("compozitie", "minimal composition with large negative space", "mult spațiu gol"),
    "/ruleofthirds": ("compozitie", "subject on the rule-of-thirds line, balanced horizon", "regula treimilor"),
    # --- acțiune și efecte de mișcare (capturile 1, 2, 4)
    "/motionblur": ("actiune", "motion blur streaks, sense of speed", "dâre de mișcare ★"),
    "/speedtrail": ("actiune", "speed trails behind the moving subject", "urme de viteză ★"),
    "/freezeaction": ("actiune", "frozen moment, droplets and particles suspended in mid-air", "clipă înghețată"),
    "/bulletfreeze": ("actiune", "bullet-time freeze, debris suspended around the subject", "bullet time"),
    "/multifreeze": ("actiune", "multiple exposures of the same subject in a sequence", "secvență de poze"),
    "/ghostmotion": ("actiune", "ghosted long-exposure motion trails", "fantomă de mișcare"),
    "/longexposure": ("actiune", "long exposure, silky smooth water and streaking clouds", "expunere lungă"),
    "/doubleexposure": ("actiune", "double exposure blending a portrait with a landscape", "dublă expunere ★"),
    # --- mișcări de cameră pentru video (capturile 8, 9, 11, 15)
    "/dollyin": ("miscare", "slow dolly-in pushing towards the subject", "camera se apropie lin"),
    "/dollyout": ("miscare", "slow dolly-out revealing the surroundings", "camera se depărtează lin"),
    "/dollyzoom": ("miscare", "dolly zoom (vertigo effect), background stretches", "efect vertigo"),
    "/truckleft": ("miscare", "lateral truck move to the left", "alunecare spre stânga"),
    "/panright": ("miscare", "smooth pan to the right", "panoramare spre dreapta"),
    "/tiltup": ("miscare", "slow tilt up from ground to sky", "înclinare în sus"),
    "/pedestalup": ("miscare", "pedestal up, camera rises vertically", "camera urcă vertical"),
    "/cranedown": ("miscare", "crane shot descending from high above", "macara în jos"),
    "/arcshot": ("miscare", "arc shot circling half around the subject", "arc în jurul subiectului"),
    "/orbit360": ("miscare", "full 360 degree orbit around the subject", "orbită 360"),
    "/aerialorbit": ("miscare", "aerial drone orbit high above the landscape", "orbită din dronă"),
    "/dronepullaway": ("miscare", "drone pull-away rising backwards to reveal the vast landscape",
                       "drona se ridică și se depărtează"),
    "/fpvdrone": ("miscare", "single continuous FPV drone flight along a path, smooth and fast",
                  "zbor FPV continuu"),
    "/overheadrotation": ("miscare", "top-down camera slowly rotating", "de sus, rotindu-se"),
    "/lateralreveal": ("miscare", "lateral move revealing the scene from behind an object", "dezvăluire laterală"),
    "/tracking": ("miscare", "tracking shot following the subject", "urmărire"),
    "/handheld": ("miscare", "subtle handheld movement, organic feel", "din mână"),
    "/steadicam": ("miscare", "stable smooth steadicam glide", "steadicam lin"),
    "/slowmo": ("miscare", "slow motion 120fps", "încetinit"),
    "/timelapse": ("miscare", "timelapse, clouds racing, light changing", "timelapse"),
    "/hyperlapse": ("miscare", "hyperlapse moving forward through the scene", "hyperlapse"),
    "/seamlessloop": ("miscare", "seamless loop, first and last frame match perfectly", "buclă perfectă"),
    # --- tranziții (captura 15)
    "/whiptransition": ("tranzitie", "whip pan transition with motion blur into the next scene", "tranziție bici"),
    "/matchcut": ("tranzitie", "match cut on matching shape or movement", "potrivire de forme"),
    "/zoomtransition": ("tranzitie", "crash zoom into a detail that opens into a new world", "zoom în detaliu"),
    "/morph": ("tranzitie", "seamless morph from one subject into another", "transformare"),
    "/flashtransition": ("tranzitie", "bright optical flash wipe into the next shot", "fulger alb"),
    "/smoketransition": ("tranzitie", "fog rolls across the lens revealing the next scene", "trecere prin ceață"),
    "/blurtransition": ("tranzitie", "defocus blur bridging two scenes", "trecere prin neclar"),
    "/objecttransition": ("tranzitie", "foreground object wipes the frame into a new place", "trecere după obiect"),
    # --- stiluri (capturile 14 și 15: „30 secret codes”, „Effects & reality bends”)
    "/tinyhumans": ("stil", "tiny people on giant everyday objects", "oameni mici"),
    "/miniatureworld": ("stil", "detailed miniature diorama world", "lume în miniatură ★"),
    "/iceversion": ("stil", "everything frozen into crystal ice", "totul de gheață"),
    "/underwater": ("stil", "scene submerged underwater with light caustics", "sub apă"),
    "/papercraft": ("stil", "layered paper-cut art", "din hârtie"),
    "/lowpoly": ("stil", "low-poly geometric 3D", "low poly"),
    "/clay": ("stil", "soft clay sculpture look", "din lut"),
    "/sketch": ("stil", "hand-drawn pencil sketch", "schiță"),
    "/isometric": ("stil", "clean isometric 3D diorama", "izometric"),
    "/glassart": ("stil", "transparent glass sculpture", "din sticlă"),
    "/holographic": ("stil", "iridescent holographic material", "holografic"),
    "/dreamcore": ("stil", "surreal dreamlike pastel atmosphere, floating islands", "vis ★"),
    "/weatherchange": ("stil", "same scene across four seasons", "anotimpuri"),
    "/timetravel": ("stil", "same place in another era", "altă epocă"),
    "/glitch": ("stil", "digital glitch, RGB split, scanlines", "glitch ★"),
    "/chromaticshift": ("stil", "chromatic aberration fringes", "aberație ★"),
    # --- culoare (captura 10: „Smart video commands”, color grading)
    "/vibrant": ("culoare", "vivid saturated colors, turquoise water, lush greens", "culori vii"),
    "/moody": ("culoare", "moody desaturated teal and orange grade", "întunecat, cinematic"),
    "/warmtone": ("culoare", "warm amber color grade", "cald ★"),
    "/pastel": ("culoare", "soft pastel palette", "pastel"),
    "/filmlook": ("culoare", "35mm film grain, slight fade, Kodak colors", "film vechi"),
}

# ce se adaugă mereu, ca pozele să iasă cum le vrea Igor (clare, 4K, fără text, naturale)
CALITATE_POZA = ("ultra-detailed, sharp focus, high dynamic range, natural realistic colors, 4K, "
                 "no text, no watermark, no people unless asked")
CALITATE_VIDEO = ("single continuous shot, smooth stable camera, no shaking, photorealistic, 4K, "
                  "no text, no graphics, no people unless asked")

LUMINI_LOCALE = {"/godrays", "/volumetriclight", "/lightburst", "/lightleak", "/prismflare",
                 "/rainbowrefraction", "/goldenhour", "/bokeh", "/lasergrid", "/misty", "/waterreflection",
                 "/puddleframe", "/symmetrymirror", "/motionblur", "/speedtrail", "/doubleexposure",
                 "/miniatureworld", "/tiltshift", "/dreamcore", "/glitch", "/chromaticshift", "/warmtone",
                 "/zoomtransition"}


def construieste(text, video=False):
    """Înlocuiește codurile cu textul lor și pune la final regulile de calitate."""
    coduri = re.findall(r"(?<![\w/])/[a-z][a-z0-9]*|(?<![\w/])/\d+mm", text.lower())
    necunoscute = [c for c in coduri if c not in CODURI]
    subiect = re.sub(r"(?<![\w/])/(?:[a-zA-Z][a-zA-Z0-9]*|\d+mm)", "", text).strip(" ,")
    subiect = re.sub(r"\s{2,}", " ", subiect)
    bucati = [subiect] if subiect else []
    bucati += [CODURI[c][1] for c in coduri if c in CODURI]
    bucati.append(CALITATE_VIDEO if video else CALITATE_POZA)
    return ", ".join(bucati), necunoscute


def test():
    p, nec = construieste("/godrays /lowangle misty pine forest /nimic")
    assert p.startswith("misty pine forest, volumetric god rays"), p
    assert nec == ["/nimic"], nec
    p2, _ = construieste("cafe open 24/7 /85mm")
    assert p2.startswith("cafe open 24/7, shot on 85mm"), p2
    v, _ = construieste("/dronepullaway lagoon", video=True)
    assert "single continuous shot" in v and "drone pull-away" in v
    sys.path.insert(0, __file__.rsplit("/", 1)[0])
    import lumini
    lipsa = [c for c in LUMINI_LOCALE if c not in lumini.COD_LA_EFECT]
    assert not lipsa, f"coduri marcate ★ fără efect local: {lipsa}"
    print(f"TEST OK: {len(CODURI)} coduri în {len(set(c[0] for c in CODURI.values()))} categorii")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("text", nargs="?", help="subiectul + coduri, ex. \"/godrays lac de munte\"")
    ap.add_argument("--video", action="store_true", help="prompt pentru video (Veo/Flow), nu pentru poză")
    ap.add_argument("--lista", nargs="?", const="toate", help="arată codurile (opțional o categorie)")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if a.lista or not a.text:
        cat = a.lista if a.lista and a.lista != "toate" else None
        ultima = None
        for cod, (c, _, ro) in CODURI.items():
            if cat and c != cat:
                continue
            if c != ultima:
                print(f"\n[{c.upper()}]")
                ultima = c
            print(f"  {cod:22} {ro}")
        return
    prompt, nec = construieste(a.text, a.video)
    print(prompt)
    if nec:
        print(f"\n(Coduri necunoscute, lăsate deoparte: {' '.join(nec)}. Vezi --lista.)", file=sys.stderr)


if __name__ == "__main__":
    main()
