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
    "/35mm": ("obiectiv", "shot on 35mm lens, natural documentary perspective", "35 mm natural"),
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
    "/godrays": ("lumina", "volumetric god rays streaming through the trees, crystal clear air", "raze de soare ★"),
    "/volumetriclight": ("lumina", "volumetric light beams cutting through haze", "fascicule în ceață ★"),
    "/lightburst": ("lumina", "sun starburst with crisp rays and subtle lens ghosts", "stea de lumină ★"),
    "/lightleak": ("lumina", "warm analog light leak on the frame edge, orange and red film glow",
                   "scurgere de lumină ★"),
    "/prismflare": ("lumina", "prism flare, soft rainbow refraction band across the frame", "curcubeu de prismă ★"),
    "/rainbowrefraction": ("lumina", "rainbow light refraction falling on a surface", "curcubeu pe perete ★"),
    "/goldenhour": ("lumina", "golden hour, low warm sun, long soft shadows", "ora de aur ★"),
    "/bluehour": ("lumina", "blue hour twilight, deep blue sky and warm city lights", "ora albastră"),
    "/sunrise": ("lumina", "first light of sunrise, pink and gold sky, crystal clear air", "răsărit limpede"),
    "/clearday": ("lumina", "bright clear daylight, deep blue sky, crisp clean air", "zi senină"),
    "/moonlight": ("lumina", "soft silver moonlight on the landscape, clear night", "lumina lunii"),
    "/starrysky": ("lumina", "clear night sky full of sharp stars and the Milky Way", "cer înstelat"),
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
    # stiluri „tablou viu” din clipurile Pinterest (31 dec 2026); pe video le face tools/efecte_vii.py (--efect, --aspect)
    "/aurora": ("stil", "vivid green and violet aurora borealis curtains glowing above the horizon, starry night sky",
                "aurora boreală (efecte_vii: aurora) ★"),
    "/starfield": ("stil", "crystal clear starry night sky, Milky Way band, tiny twinkling stars", "cer înstelat (efecte_vii: stele) ★"),
    "/bioluminescent": ("stil", "bioluminescent electric-blue glowing surf foam rolling onto the dark shore",
                        "valuri luminoase (efecte_vii: apa_luminoasa) ★"),
    "/dreamglow": ("stil", "dreamy fantasy look, hyper-saturated teal and gold complementary palette, soft bloom glow on "
                   "every light, lifted shadows, ultra sharp detail", "aspect de vis (efecte_vii --aspect 1) ★"),
    "/livingwallpaper": ("stil", "living wallpaper cinemagraph, static camera, only water, light and small birds move",
                         "tablou viu: doar apa și lumina se mișcă"),
    "/moonlitgarden": ("stil", "enchanted moonlit garden, huge full moon, glowing lanterns, swans on a still pond, "
                       "peacock, blooming wisteria", "grădină de basm sub lună"),
    "/floatingislands": ("stil", "floating sky islands with waterfalls pouring into clouds, pagodas, cosmic nebula sky",
                         "insule plutitoare cu cascade"),
    "/fireglow": ("stil", "warm crackling campfire and glowing cabin windows reflected in calm water at blue hour",
                  "foc și ferestre calde (efecte_vii: lumini_calde) ★"),
    "/tinyhumans": ("stil", "tiny people on giant everyday objects", "oameni mici"),
    "/miniatureworld": ("stil", "detailed miniature diorama world", "lume în miniatură ★"),
    "/iceversion": ("stil", "everything frozen into crystal ice", "totul de gheață"),
    "/underwater": ("stil", "scene submerged underwater with light caustics", "sub apă"),
    "/papercraft": ("stil", "layered paper-cut art", "din hârtie"),
    "/lowpoly": ("stil", "low-poly geometric 3D", "low poly"),
    "/clay": ("stil", "soft clay sculpture look", "din lut"),
    "/sketch": ("stil", "hand-drawn pencil sketch", "schiță"),
    "/isometric": ("stil", "clean isometric 3D diorama", "izometric"),
    # --- planuri de casă 3D (pinurile cu planuri, 31 dec 2026; tools/arhitect.py)
    "/floorplan3d": ("stil", "3D floor plan of a furnished house seen from above, roof removed, walls cut at mid height, every room furnished, soft daylight, clean white walls, wooden floors", "plan 3D de casă"),
    "/cutaway": ("stil", "architectural cutaway section revealing the interior rooms behind the facade", "secțiune tăiată"),
    "/explodedfloors": ("stil", "exploded axonometric view, floors of the house lifted apart and stacked with gaps, roof floating on top", "etaje desfăcute"),
    "/dollhouse": ("stil", "dollhouse view of a house interior from a 45 degree high angle, front wall open", "casă de păpuși"),
    "/glassart": ("stil", "transparent glass sculpture", "din sticlă"),
    "/holographic": ("stil", "iridescent holographic material", "holografic"),
    "/dreamcore": ("stil", "surreal dreamlike pastel atmosphere, floating islands", "vis ★"),
    "/weatherchange": ("stil", "same scene across four seasons", "anotimpuri"),
    "/timetravel": ("stil", "same place in another era", "altă epocă"),
    "/glitch": ("stil", "digital glitch, RGB split, scanlines", "glitch ★"),
    "/chromaticshift": ("stil", "chromatic aberration fringes", "aberație ★"),
    # restul celor „30 secret codes” (captura 14), ca robotul să le aibă pe toate
    "/giantmode": ("stil", "one ordinary object made enormous in the landscape", "obiect uriaș"),
    # lumi fantastice de noapte (învățate din capturile Pinterest trimise de Igor pe 26 dec; doar stilul, descris cu
    # cuvintele noastre). Fiecare are muzica și sunetul de natură potrivit în LUMI_FANTASTICE, mai jos.
    "/cosmicnight": ("stil", "dreamlike fantasy night, enormous glowing full moon and the Milky Way, deep sapphire blue "
                     "palette, mirror-calm water reflecting warm golden cabin lights", "noapte cosmică ★"),
    "/floatingworlds": ("stil", "fantasy floating cliff islands with silver waterfalls pouring into a sea of clouds, "
                        "giant planets and a starry galaxy above, tiny glowing castle lights", "lumi plutitoare ★"),
    "/spacevista": ("stil", "cosmic panorama, colorful spiral galaxy, ringed planets and drifting asteroids above "
                    "luminous golden clouds, glowing stars", "priveliște cosmică ★"),
    "/lavaocean": ("stil", "glowing orange lava rivers meeting bioluminescent electric-blue waves on a black shore, "
                   "Milky Way overhead, vivid fire and ice contrast", "lavă și valuri ★"),
    "/lanternforest": ("stil", "enchanted forest of glowing pink and orange blossom trees, thousands of floating "
                       "lanterns, turquoise glowing waterfalls, magical vivid colors", "pădurea cu lampioane ★"),
    "/worldinside": ("stil", "a giant pearl seashell on a moonlit beach holding a tiny lush world with a glowing "
                     "waterfall spilling into the sea", "lume în scoică ★"),
    "/sacredglow": ("stil", "abstract glowing crystal geometry floating among soft sculpted petals and clouds, "
                    "golden light particles, ethereal and calm", "geometrie luminoasă ★"),
    "/povride": ("stil", "first-person view from the handlebars gliding forward on an empty road toward the "
                 "vanishing point, gentle motion blur at the edges", "drum la persoana întâi ★"),
    "/postapocalypse": ("stil", "abandoned overgrown world reclaimed by nature", "lume părăsită"),
    "/candyversion": ("stil", "everything rebuilt from colorful candy and sweets", "din bomboane"),
    "/futureversion": ("stil", "the same place in a clean green future", "în viitor"),
    "/legoify": ("stil", "rebuilt from colorful plastic toy bricks", "din cărămizi de jucărie"),
    "/pixelart": ("stil", "retro 16-bit pixel art", "pixel art"),
    "/blueprint": ("stil", "technical blueprint drawing, white lines on blue", "plan tehnic"),
    "/wireframe": ("stil", "glowing 3D wireframe model", "wireframe 3D"),
    "/neon": ("stil", "glowing neon light aesthetic", "neon"),
    "/cyberpunk": ("stil", "cyberpunk city mood, neon reflections", "cyberpunk"),
    "/toyversion": ("stil", "turned into a cute collectible toy", "jucărie"),
    "/actionfigure": ("stil", "realistic boxed action figure", "figurină"),
    "/dollhouse": ("stil", "miniature dollhouse cutaway", "casă de păpuși"),
    "/cutaway": ("stil", "cutaway view revealing the inside", "secțiune"),
    "/explodedview": ("stil", "exploded view with parts separated", "piese desfăcute"),
    "/glass": ("stil", "rebuilt entirely from clear glass", "din sticlă clară"),
    "/gold": ("stil", "luxury polished gold version", "din aur"),
    "/crystal": ("stil", "translucent crystal version", "din cristal"),
    "/aging": ("stil", "the same subject shown across decades", "trecerea anilor"),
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

# ghidul tehnic din capturile 17-20 (senzori, distanțe focale, rezoluții), ca robotul să aleagă singur
UNGHI_VEDERE = {14: 114, 24: 84, 35: 63, 50: 46, 85: 28, 135: 18, 200: 12, 400: 6, 600: 4}   # mm → grade (full frame)
SENZORI = {"medium format": (43.8, 32.9), "full frame": (36, 24), "aps-c": (23.6, 15.6),
           "micro 4/3": (17.3, 13), "1 inch": (13.2, 8.8), "telefon": (6.17, 4.55)}
REZOLUTII = {"1080p": (1920, 1080), "4K": (3840, 2160), "6K": (6144, 3240), "8K": (7680, 4320)}


def unghi_vedere(mm):
    """Unghiul de vedere aproximativ al unui obiectiv (full frame), interpolat din tabelul capturii 18."""
    pts = sorted(UNGHI_VEDERE.items())
    if mm <= pts[0][0]:
        return pts[0][1]
    for (a, ua), (b, ub) in zip(pts, pts[1:]):
        if mm <= b:
            return round(ua + (ub - ua) * (mm - a) / (b - a))
    return pts[-1][1]


def rezolutie(w, h):
    """Numele rezoluției, megapixeli și verdictul pentru YouTube (regula lui Igor: 4K)."""
    lat = max(w, h)
    nume = next((n for n, (rw, _) in sorted(REZOLUTII.items(), key=lambda x: -x[1][0]) if lat >= rw * 0.98), "sub 1080p")
    mp = round(w * h / 1e6, 1)
    verdict = ("bună pentru 4K" if lat >= 3840 * 0.98 else
               "merge mărită la 4K (FLUX + mărire)" if lat >= 1900 else "prea mică, caută alta")
    return {"nume": nume, "megapixeli": mp, "verdict": verdict}


def senzor_info(nume):
    """Mărimea senzorului și factorul de crop față de full frame (captura 17, „Sensor Size Comparison”)."""
    w, h = SENZORI[nume]
    return {"mm": (w, h), "crop": round((36 ** 2 + 24 ** 2) ** 0.5 / (w ** 2 + h ** 2) ** 0.5, 2)}


# pentru fiecare lume fantastică: sunetul de natură (tools/natura.py), modul robotului muzician, mișcarea camerei
# și micile detalii vii care se potrivesc scenei
LUMI_FANTASTICE = {
    "/cosmicnight": ("lac", "terapeutic", "/dollyin",
                     ["a shooting star", "a warm light in a far cabin window", "fireflies over the water"]),
    "/floatingworlds": ("cascada", "terapeutic", "/aerialorbit",
                        ["a shooting star", "birds gliding between the islands", "sparkling spray at the falls"]),
    "/spacevista": (None, "terapeutic", "/dollyin", ["a shooting star", "a distant comet with a glowing tail"]),
    "/lavaocean": ("valuri", "terapeutic", "/panright", ["glowing sparks rising in the air", "a shooting star"]),
    "/lanternforest": ("parau", "somn", "/dollyin", ["lanterns drifting slowly upward", "fireflies"]),
    "/worldinside": ("valuri", "terapeutic", "/dollyin", ["glowing plankton in the waves", "a shooting star"]),
    "/sacredglow": (None, "terapeutic", "/aerialorbit", ["floating golden light particles"]),
    "/povride": ("vant", "calm", "/dollyin", ["a shooting star", "distant warm lights on the horizon"]),
}

# manualul robotului: ce a învățat din fiecare din cele 20 de capturi și cu ce unealtă lucrează
CAPTURI = [   # aceeași numerotare ca în darea de seamă trimisă lui Igor
    (1, "Coduri de acțiune (/bulletfreeze, /motiontrail, /speedtrail, /ghostmotion…)", "actiune",
     "lumini.py „miscare” și „zoom” pentru Shorts și miniaturi; restul în bibliotecă (canalul e fără oameni)"),
    (2, "Coduri de lumină (/lightburst, /prismflare, /godrays, /lightleak, /lasergrid…)", "lumina",
     "promptul AI primește lumina cadrului; pe poze reale lumini.py pune raze, stea, scurgere, curcubeu, laser"),
    (3, "Coduri de reflexie (/puddleframe, /waterreflection, /mirrorclone…)", "reflexie",
     "coduri de reflexie în bibliotecă; lumini.py „oglinda” doar pentru miniaturi"),
    (4, "Foi amestecate: adâncime, compoziție, low angle, comenzi Flow", "compozitie",
     "regizorul pune altă compoziție la fiecare cadru (/leadinglines, /framewithinframe, /depthshot…)"),
    (5, "Coduri ChatGPT pe personaj (/forcedperspective, /fisheyepov, /throughobject…)", "unghi,compozitie",
     "/forcedperspective, /fisheyepov, /framewithinframe în bibliotecă"),
    (6, "Unghiuri de cameră (/topangle… /dutchangle) + Lens & Depth (14 mm… anamorphic)", "unghi,obiectiv",
     "regizor_poze.py alege alt unghi și un obiectiv potrivit unghiului la fiecare cadru"),
    (7, "Gemini Video Codes (15 mișcări de cameră)", "miscare",
     "regizorul scrie pentru fiecare cadru și un prompt video cu o mișcare lină"),
    (8, "Google Flow: un singur drum FPV", "miscare",
     "/fpvdrone + „single continuous shot”: drumul camerei descris de la început la sfârșit"),
    (9, "Flow 50 Video Commands", "miscare", "22 de mișcări în bibliotecă; /seamlessloop pentru bucle de 3 ore"),
    (10, "7 Faceless YouTube Ideas", "-", "„Peaceful forest walk & calm narration” confirmă direcția canalului"),
    (11, "5 Faceless AI Video Ideas", "-",
     "natură relaxantă = ce face fabrica; prim-plan + peisaj în spate pentru adâncime (/foregroundframe)"),
    (12, "15 AI Visual Effects Prompt Pack", "lumina,stil",
     "rețetele gata făcute din lumini.py (apus_cinematic, munte_cu_soare…)"),
    (13, "Effects & Reality Bends (/glassart, /doubleexposure, /dreamcore, /glitch…)", "stil,actiune",
     "coduri de stil + efecte locale lumini.py: dubla, vis, glitch (ceața nu în fabrică)"),
    (14, "30 ChatGPT Secret Codes (/tinyhumans… /aging)", "stil",
     "toate 30 în bibliotecă; regizorul primește --stil pentru miniaturi și Shorts"),
    (15, "Google Flow Transitions (/whiptransition, /matchcut, /lightleak…)", "tranzitie",
     "coduri de tranziție pentru clipuri AI"),
    (16, "Reflection Codes (a doua foaie)", "reflexie", "aceleași coduri ca la captura 3"),
    (17, "Sensor Size Comparison", "-",
     "senzor_info(): senzor mare = poză curată în lumină slabă; robotul măsoară claritatea fiecărei poze"),
    (18, "Camera sensors, focal lengths, resolution", "obiectiv",
     "unghi_vedere(mm): 14 mm = 114°, 200 mm = 12°; de aici obiectivul potrivit fiecărui unghi"),
    (19, "Video Resolution 1080p / 4K / 6K / 8K", "-",
     "rezolutie(w, h): robotul generează la 1920 și mărește la 3840 (4K); avertizează sub 4K"),
    (20, "Video Resolution 2026 Guide", "-", "4K rămâne standardul, 8K e prea mare; pozele uriașe se micșorează"),
]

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
    assert unghi_vedere(14) == 114 and unghi_vedere(600) == 4 and 40 < unghi_vedere(60) < 46
    assert rezolutie(3840, 2160)["nume"] == "4K" and rezolutie(1080, 1920)["verdict"].startswith("merge")
    assert senzor_info("aps-c")["crop"] == 1.53, senzor_info("aps-c")
    for cod, (sunet, muzica, miscare, detalii) in LUMI_FANTASTICE.items():
        assert CODURI[cod][0] == "stil" and muzica in ("calm", "somn", "terapeutic") and miscare in CODURI, cod
        assert detalii and all(isinstance(d, str) for d in detalii), cod
    assert len(CAPTURI) == 20 and [c[0] for c in CAPTURI] == list(range(1, 21))
    for _, _, cat, _ in CAPTURI:
        assert cat == "-" or all(any(v[0] == k for v in CODURI.values()) for k in cat.split(",")), cat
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
