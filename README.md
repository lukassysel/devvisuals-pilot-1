# Pilot 1: META Lofts Modřany, interaktivní prodejní web

Ukázka interaktivního webu pro developerský projekt, postavená **bez Higgsfieldu**, jen z veřejných podkladů developera.

Projekt: **Bydlení META Modřany, Etapa 1 „META Lofts“** (COOPERA Development, Praha 4).
Bývalá továrna Chirana přestavěná na 133 loftů se stropem 4,3 m a 50 standardních bytů.

## Jak to spustit

Web používá ES moduly, takže nepůjde otevřít dvojklikem. Spusť v této složce:

```bash
python3 -m http.server 8765
```

a otevři http://127.0.0.1:8765. Na konkrétní scénu skočíš přes `#site`, `#building` nebo `#loft`.

## Co web umí (v3, podle referenčního videa „Alta Selva“)

| Krok | Co tam je |
|---|---|
| Úvod | Dům se vynoří z večerní mlhy (mlha podle hloubky, blízké věci dřív), pak přijede rozhraní |
| Rezidence | Fasáda přes celou obrazovku, vpravo skleněný panel „Vyberte patro“ se skupinami (Byty pod střechou / Lofty), náhledová karta při najetí, obrys patra na fasádě, kamera se k patru přiblíží, karta „Klikněte pro vstup“ |
| Průlet | Kamera vletí do patra (dolly + radiální rozmazání), patro v řezu přiletí shora |
| Patro v řezu | 3D řez: dubové podlahy u volných bytů, šedé prodané, bílé stěny řezané v kolenou, kresba nábytku developera, večerní světlo, rozmazaný dům v pozadí, kulatá čísla volných bytů, náhled při najetí |
| 360° místnosti | Okno s rozhlížením tažením, kompas se stupni, přeskok do další místnosti, náhledy místností, půdorys, „Domluvit prohlídku“, u typického loftu „Projít ve 3D“ |
| Příjezd | Večerní pohled na vstup, čísla v obraze a karty dole, každé místo se otevře ve 360° okně |
| Loft ve 3D | Model i procházka loftu F402 (PBR, nábytek Poly Haven, den / večer) |

Přímé odkazy: `#tower`, `#floor-4`, `#arrival`, `#loft`. Předchozí verze (v2) je ve složce `_v2/`.

**Poctivě:** „360°“ je zatím širokoúhlý render s dopočítanou hloubkou a čočkou, ne skutečné panorama. Průlety jsou 2.5D. Obojí nahradí Higgsfield.

**Demo režim:** první etapa je vyprodaná, proto se ukazuje ilustrativní dostupnost a ceny. Přepínač „Skutečný stav prodeje“ ukáže realitu.

## Technické poznámky

- Hloubkové mapy (`assets/depth/`) jsou předpočítané offline modelem Depth Anything V2 (base) přes `@huggingface/transformers`.
- 3D nábytek a textury: Poly Haven, licence CC0.
- Three.js 0.170 z CDN (import map). Na desktopu je zapnutá ambientní okluze (GTAO).
- Pro ukázky: `window.metaPilot.go('arrival')`, `metaPilot.pickFloor('4')`, `metaPilot.openUnit('F402')`.

## Co přidá Higgsfield (další krok)

1. Skutečné průlety kamerou mezi scénami místo 2.5D zoomu.
2. Video smyčka v úvodu (mraky, světla v oknech, auta).
3. 360° panoramata místností generovaná z renderů.
4. Varianty vizualizací: den / noc / zima, jiné styly interiéru.

## Právní poznámka

Vizualizace, půdorysy a data patří developerovi. Pilot je jen interní ukázka nebo podklad pro nabídku. **Veřejně ho bez souhlasu developera nepublikovat.**
